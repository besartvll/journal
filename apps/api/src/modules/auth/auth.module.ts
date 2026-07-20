import { Module } from "@nestjs/common";
import { AuthController } from "./auth.controller";
import { AuthService } from "./auth.service";
import { UsersModule } from "../users/users.module";
import { CommunicationsModule } from "../communications/communications.module";
import { AuditModule } from "../audit/audit.module";

@Module({
  imports: [UsersModule, CommunicationsModule, AuditModule],
  controllers: [AuthController],
  providers: [AuthService],
  exports: [AuthService],
})
export class AuthModule {}
