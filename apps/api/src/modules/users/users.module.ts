import { CommunicationsModule } from "../communications/communications.module";
import { AccountStatusService } from "./account-status.service";
import { Module } from "@nestjs/common";
import { UsersController } from "./users.controller";
import { UsersService } from "./users.service";

@Module({
  imports: [CommunicationsModule],
  controllers: [UsersController],
  providers: [UsersService, AccountStatusService],
  exports: [UsersService],
})
export class UsersModule {}
