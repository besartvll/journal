import { IntegrationsModule } from "../integrations/integrations.module";
import { Module } from "@nestjs/common";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { AuditModule } from "../audit/audit.module";
import { UsersModule } from "../users/users.module";
import { CommunicationsModule } from "../communications/communications.module";
import { PlatformAdminModule } from "../platform-admin/platform-admin.module";

@Module({
  imports: [
    PlatformAdminModule,
    IntegrationsModule,
    AuditModule,
    UsersModule,
    CommunicationsModule,
  ],
  controllers: [AuthController],
  providers: [AuthService],
  exports: [AuthService],
})
export class AuthModule {}
