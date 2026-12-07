import { Injectable, Optional } from "@nestjs/common";
import { PublicationIntegrationsService } from "../integrations/publication-integrations.service";
import { InjectQueue } from "@nestjs/bullmq";
import { Queue } from "bullmq";
import { PrismaService } from "../../prisma/prisma.service";
import { StorageService } from "../../storage/storage.service";

export async function bounded<T>(
  operation: Promise<T>,
  timeoutMs = 2000,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  try {
    return await Promise.race([
      operation,
      new Promise<never>((_resolve, reject) => {
        timer = setTimeout(
          () => reject(new Error("Check timed out")),
          timeoutMs,
        );
      }),
    ]);
  } finally {
    clearTimeout(timer!);
  }
}

@Injectable()
export class PlatformHealthService {
  readonly queues: Queue[];
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    @InjectQueue("email") email: Queue,
    @InjectQueue("reminders") reminders: Queue,
    @InjectQueue("review-deadline-reminders") deadlines: Queue,
    @InjectQueue("issue-publication") publication: Queue,
    @Optional() private readonly integrations?: PublicationIntegrationsService,
  ) {
    this.queues = [email, reminders, deadlines, publication];
  }

  async collect() {
    const check = async (operation: () => Promise<unknown>) => {
      try {
        await bounded(operation());
        return { status: "healthy" as const };
      } catch {
        return {
          status: "unavailable" as const,
          error: "Service unavailable or check timed out",
        };
      }
    };
    const [postgres, redis, minio, queues, integrationTasks] =
      await Promise.all([
        check(() => this.prisma.$queryRaw`SELECT 1`),
        check(async () => {
          const reply = await (await this.queues[0].client).info();
          if (!reply.includes("redis_version:")) throw new Error();
        }),
        check(async () => {
          if ((await this.storage.checkBucketAccess()) !== "ok")
            throw new Error();
        }),
        Promise.all(
          this.queues.map(async (queue) => {
            try {
              const [counts, workers] = await bounded(
                Promise.all([
                  queue.getJobCounts(
                    "waiting",
                    "active",
                    "failed",
                    "delayed",
                    "paused",
                  ),
                  queue.getWorkers(),
                ]),
              );
              return {
                name: queue.name,
                status: workers.length ? "connected" : "no_workers",
                counts,
                connectedWorkers: workers.length,
              };
            } catch {
              return {
                name: queue.name,
                status: "unavailable",
                error: "Queue unavailable or check timed out",
              };
            }
          }),
        ),
        bounded(
          Promise.resolve().then(() =>
            this.prisma.integrationTask.groupBy({
              by: ["status"],
              _count: { _all: true },
            }),
          ),
        )
          .then((counts) => ({
            status: "available",
            counts: Object.fromEntries(
              counts.map((entry) => [entry.status, entry._count._all]),
            ),
          }))
          .catch(() => ({ status: "unavailable", counts: {} })),
      ]);
    return {
      checkedAt: new Date().toISOString(),
      api: { status: "healthy" },
      postgres,
      redis,
      minio,
      queues,
      integrationTasks,
      integrationWorker: this.integrations?.workerStatus() ?? {
        status: "unobserved",
        busy: false,
        lastCycleCompletedAt: null,
      },
      workerNote:
        "Connected BullMQ clients are observed, not a guarantee that every job will succeed. Scheduled jobs and pending queues continue during maintenance; maintenance restricts interactive requests only.",
      backup: {
        status: "unverified",
        message:
          "No trusted backup verification registry is configured. See docs/BACKUP_RESTORE.md.",
      },
    };
  }
}
