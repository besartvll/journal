import { StorageModule } from "../../storage/storage.module";
import { PrismaModule } from "../../prisma/prisma.module";
import { EmailBrandingService } from "./email-branding.service";
import { Module } from "@nestjs/common";
import { BullModule } from "@nestjs/bullmq";
import { CommunicationsController } from "./communications.controller";
import { CommunicationsService } from "./communications.service";
import { EmailProcessor } from "./email.processor";

@Module({
  imports: [
    StorageModule,
    PrismaModule,
    BullModule.registerQueue({ name: "email" }),
  ],
  controllers: [CommunicationsController],
  providers: [CommunicationsService, EmailProcessor, EmailBrandingService],
  exports: [CommunicationsService],
})
export class CommunicationsModule {}
