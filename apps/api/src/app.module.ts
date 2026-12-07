import { Module } from "@nestjs/common";
import { resolve } from "node:path";
import { ConfigModule } from "@nestjs/config";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { BullModule } from "@nestjs/bullmq";
import { JwtModule } from "@nestjs/jwt";
import { parseEnv } from "@jms/config";
import { PrismaModule } from "./prisma/prisma.module";
import { HealthController } from "./health.controller";
import { AuthModule } from "./modules/auth/auth.module";
import { UsersModule } from "./modules/users/users.module";
import { JournalsModule } from "./modules/journals/journals.module";
import { ManuscriptsModule } from "./modules/manuscripts/manuscripts.module";
import { ReviewersModule } from "./modules/reviewers/reviewers.module";
import { ReviewerAssignmentsModule } from "./modules/reviewer-assignments/reviewer-assignments.module";
import { ReviewScheduleModule } from "./modules/review-schedule/review-schedule.module";
import { CommunicationsModule } from "./modules/communications/communications.module";
import { DecisionsModule } from "./modules/decisions/decisions.module";
import { RemindersModule } from "./modules/reminders/reminders.module";
import { ReviewDeadlineReminderProcessor } from "./modules/reminders/review-deadline-reminder.processor";
import { DashboardModule } from "./modules/dashboard/dashboard.module";
import { AuditModule } from "./modules/audit/audit.module";
import { OperationsModule } from "./modules/operations/operations.module";
import { RolesModule } from "./modules/roles/roles.module";
import { RbacGuard } from "./common/rbac.guard";
import { WorkflowModule } from "./modules/workflow/workflow.module";
import { NotificationsModule } from "./modules/notifications/notifications.module";
import { EditorAssignmentsModule } from "./modules/editor-assignments/editor-assignments.module";
import { JelCodesModule } from "./modules/jel-codes/jel-codes.module";
import { StorageModule } from "./storage/storage.module";
import { RevisionsModule } from "./modules/revisions/revisions.module";
import { BrandingModule } from "./modules/branding/branding.module";
import { PlatformAdminModule } from "./modules/platform-admin/platform-admin.module";
import { MaintenanceGuard } from "./modules/platform-admin/platform-admin.guards";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: [
        resolve(__dirname, "../../../.env"),
        resolve(__dirname, "../.env"),
        ".env",
        "apps/api/.env",
      ],
      validate: (config) => parseEnv(config),
    }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 120 }]),
    BullModule.forRoot({
      connection: redisConnection(
        process.env.REDIS_URL ?? "redis://localhost:6379",
      ),
    }),
    BullModule.registerQueue({ name: "review-deadline-reminders" }),
    JwtModule.register({ global: true }),
    PrismaModule,
    PlatformAdminModule,
    StorageModule,
    AuditModule,
    WorkflowModule,
    NotificationsModule,
    EditorAssignmentsModule,
    JelCodesModule,
    AuthModule,
    UsersModule,
    JournalsModule,
    ManuscriptsModule,
    ReviewersModule,
    BrandingModule,
    ReviewerAssignmentsModule,
    ReviewScheduleModule,
    CommunicationsModule,
    DecisionsModule,
    RemindersModule,
    DashboardModule,
    OperationsModule,
    RolesModule,
    RevisionsModule,
  ],
  controllers: [HealthController],
  providers: [
    ReviewDeadlineReminderProcessor,
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: RbacGuard },
    { provide: APP_GUARD, useClass: MaintenanceGuard },
  ],
})
export class AppModule {}

function redisConnection(value: string) {
  const url = new URL(value);
  return {
    host: url.hostname,
    port: Number(url.port || 6379),
    ...(url.username ? { username: decodeURIComponent(url.username) } : {}),
    ...(url.password ? { password: decodeURIComponent(url.password) } : {}),
    db: Number(url.pathname.slice(1) || 0),
    ...(url.protocol === "rediss:" ? { tls: {} } : {}),
  };
}
