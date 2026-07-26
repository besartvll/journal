import { Module } from "@nestjs/common";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { AuditModule } from "../audit/audit.module";
import { UsersModule } from "../users/users.module";
import { CommunicationsModule } from "../communications/communications.module";

@Module({
  imports: [AuditModule, UsersModule, CommunicationsModule],
  controllers: [AuthController],
  providers: [AuthService],
  exports: [AuthService],
})
export class AuthModule {}
