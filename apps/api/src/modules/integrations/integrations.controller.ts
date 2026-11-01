import { buildDeposit, PublicationMetadata } from "./integration-metadata";
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import {
  IsBoolean,
  IsEmail,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from "class-validator";
import { PERMISSIONS } from "@jms/shared";
import { CurrentUser, RequestUser } from "../../common/current-user.decorator";
import { Permissions } from "../../common/permissions.decorator";
import { PrismaService } from "../../prisma/prisma.service";
import { assertSystemSettingsAccess } from "../operations/settings-access";
import { IntegrationSettingsService } from "./integration-settings.service";
import { PublicationIntegrationsService } from "./publication-integrations.service";
import { ConfirmActionDto } from "../../common/confirm-action.dto";
class IntegrationConfigDto {
  @IsBoolean() autoDeposit!: boolean;
  @IsIn(["test", "production"]) environment!: "test" | "production";
  @IsString() @MaxLength(255) registrant!: string;
  @IsString() @MaxLength(255) depositorName!: string;
  @IsEmail() @MaxLength(254) email!: string;
  @IsBoolean() orcidWrite!: boolean;
}
class JournalDoiDto {
  @IsBoolean() enabled!: boolean;
  @IsString() @MaxLength(40) prefix!: string;
  @IsString() @MaxLength(250) suffixPattern!: string;
}
class ReconcileDto {
  @IsOptional() @IsUUID() volumeId?: string;
}
@ApiBearerAuth()
@ApiTags("integrations")
@Controller("integrations")
export class IntegrationsController {
  constructor(
    private readonly settings: IntegrationSettingsService,
    private readonly publications: PublicationIntegrationsService,
    private readonly prisma: PrismaService,
  ) {}
  @Get("system")
  @Permissions(PERMISSIONS.settingsManage)
  dashboard(@CurrentUser() u: RequestUser) {
    assertSystemSettingsAccess(u);
    return this.settings.dashboard();
  }
  @Put("system")
  @Permissions(PERMISSIONS.settingsManage)
  save(@Body() dto: IntegrationConfigDto, @CurrentUser() u: RequestUser) {
    assertSystemSettingsAccess(u);
    return this.settings.save(dto, u.sub);
  }
  @Post("system/check")
  @Permissions(PERMISSIONS.settingsManage)
  check(@CurrentUser() u: RequestUser) {
    assertSystemSettingsAccess(u);
    return this.settings.checkConnections();
  }
  @Put("journals/:id/doi")
  @Permissions(PERMISSIONS.settingsManage)
  journal(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: JournalDoiDto,
    @CurrentUser() u: RequestUser,
  ) {
    assertSystemSettingsAccess(u);
    return this.settings.saveJournal(id, dto, u.sub);
  }
  @Post("journals/:id/reconcile")
  @Permissions(PERMISSIONS.settingsManage)
  reconcile(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: ReconcileDto,
    @CurrentUser() u: RequestUser,
  ) {
    assertSystemSettingsAccess(u);
    return this.publications.requeuePublished(id, u.sub, dto.volumeId);
  }
  @Post("tasks/:id/retry")
  @Permissions(PERMISSIONS.settingsManage)
  async retry(
    @Param("id", ParseUUIDPipe) id: string,
    @CurrentUser() u: RequestUser,
    @Body() _dto: ConfirmActionDto,
  ) {
    assertSystemSettingsAccess(u);
    try {
      return await this.publications.retry(id, u.sub);
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : "Retry failed.",
      );
    }
  }
  @Get("tasks/:id/xml")
  @Permissions(PERMISSIONS.settingsManage)
  async preview(
    @Param("id", ParseUUIDPipe) id: string,
    @CurrentUser() u: RequestUser,
  ) {
    assertSystemSettingsAccess(u);
    const t = await this.prisma.integrationTask.findUniqueOrThrow({
      where: { id },
    });
    const c = await this.settings.config();
    try {
      return {
        xml: buildDeposit(
          t.payload as unknown as PublicationMetadata,
          t.batchId ?? "PREVIEW-NOT-SUBMITTED",
          t.submittedAt ?? new Date(),
          c.depositorName,
          c.email,
          c.registrant,
        ),
      };
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : "Metadata incomplete.",
      );
    }
  }
  @Get("orcid/permission")
  async permission(@CurrentUser() u: RequestUser) {
    const [config, grant] = await Promise.all([
      this.settings.config(),
      this.prisma.orcidGrant.findUnique({
        where: { userId: u.sub },
        select: {
          expiresAt: true,
          revokedAt: true,
          environment: true,
          orcid: true,
          clientId: true,
        },
      }),
    ]);
    return {
      writeEnabled: config.orcidWrite,
      authorized: Boolean(
        grant &&
        !grant.revokedAt &&
        (!grant.expiresAt || grant.expiresAt > new Date()) &&
        grant.environment === this.settings.orcidEnvironment() &&
        grant.clientId === process.env.ORCID_CLIENT_ID,
      ),
    };
  }
  @Delete("orcid/permission")
  async revoke(@CurrentUser() u: RequestUser) {
    await this.prisma.$transaction(async (tx) => {
      await tx.orcidGrant.updateMany({
        where: { userId: u.sub },
        data: { revokedAt: new Date() },
      });
      await tx.auditLog.create({
        data: {
          userId: u.sub,
          action: "integrations.orcid.permission.revoked",
          entityType: "User",
          entityId: u.sub,
        },
      });
    });
    return { ok: true };
  }
}
