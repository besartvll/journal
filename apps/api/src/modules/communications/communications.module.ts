import { Module } from "@nestjs/common";
import { BullModule } from "@nestjs/bullmq";
import { CommunicationsController } from "./communications.controller";
import { CommunicationsService } from "./communications.service";
import { EmailProcessor } from "./email.processor";

@Module({
  imports: [BullModule.registerQueue({ name: "email" })],
  controllers: [CommunicationsController],
  providers: [CommunicationsService, EmailProcessor],
  exports: [CommunicationsService],
})
export class CommunicationsModule {}
