import { Module } from "@nestjs/common";
import { BullModule } from "@nestjs/bullmq";
import { PrismaModule } from "../../prisma/prisma.module";
import { StorageModule } from "../../storage/storage.module";
import { SecurityController } from "./security.controller";
import {
  MaintenanceController,
  MaintenanceStatusController,
} from "./maintenance.controller";
import {
  MaintenanceGuard,
  SystemAdministratorGuard,
} from "./platform-admin.guards";
import { PlatformHealthService } from "./platform-health.service";
import { PlatformPolicyService } from "./platform-policy.service";
import { PublicationRetryController } from "./publication-retry.controller";
import { PlatformIdentityController } from "./platform-identity.controller";
import { IntegrationsModule } from "../integrations/integrations.module";

@Module({
  imports: [
    IntegrationsModule,
    PrismaModule,
    StorageModule,
    BullModule.registerQueue(
      ...[
        "email",
        "reminders",
        "review-deadline-reminders",
        "issue-publication",
      ].map((name) => ({ name })),
    ),
  ],
  controllers: [
    SecurityController,
    MaintenanceController,
    MaintenanceStatusController,
    PublicationRetryController,
    PlatformIdentityController,
  ],
  providers: [
    PlatformPolicyService,
    PlatformHealthService,
    MaintenanceGuard,
    SystemAdministratorGuard,
  ],
  exports: [PlatformPolicyService, PlatformHealthService, MaintenanceGuard],
})
export class PlatformAdminModule {}
