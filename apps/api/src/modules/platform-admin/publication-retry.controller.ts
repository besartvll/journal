import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Param,
  Post,
  UseGuards,
} from "@nestjs/common";
import { InjectQueue } from "@nestjs/bullmq";
import { Queue } from "bullmq";
import { CurrentUser, RequestUser } from "../../common/current-user.decorator";
import { PrismaService } from "../../prisma/prisma.service";
import { SystemAdministratorGuard } from "./platform-admin.guards";
import { ConfirmActionDto } from "./security.controller";
import { bounded } from "./platform-health.service";

@Controller("settings/system/maintenance/publication-jobs")
@UseGuards(SystemAdministratorGuard)
export class PublicationRetryController {
  constructor(
    @InjectQueue("issue-publication") private readonly queue: Queue,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  async failed() {
    try {
      const jobs = await bounded(this.queue.getJobs(["failed"], 0, 19));
      return {
        records: jobs.map((job) => ({
          id: job.id,
          name: job.name,
          attemptsMade: job.attemptsMade,
          timestamp: job.timestamp,
        })),
        limit: 20,
      };
    } catch {
      throw new BadRequestException(
        "Publication queue unavailable or check timed out",
      );
    }
  }

  @Post(":id/retry")
  async retry(
    @Param("id") id: string,
    @Body() _dto: ConfirmActionDto,
    @CurrentUser() user: RequestUser,
  ) {
    if (!/^issue-publication-[a-f\d-]{36}$/.test(id))
      throw new BadRequestException("Invalid publication job ID");
    const job = await bounded(this.queue.getJob(id));
    if (
      !job ||
      job.name !== "publish-issue" ||
      (await bounded(job.getState())) !== "failed"
    )
      throw new BadRequestException(
        "Only failed issue publication jobs can be retried",
      );
    // Persist intent first: a database outage must never permit an unaudited retry.
    await this.prisma.auditLog.create({
      data: {
        userId: user.sub,
        action: "maintenance.publication_retry_requested",
        entityType: "QueueJob",
        entityId: id,
      },
    });
    try {
      await bounded(job.retry("failed"));
    } catch {
      throw new BadRequestException(
        "Job state changed or queue unavailable. Refresh the monitor before retrying.",
      );
    }
    return { ok: true };
  }
}
