import { IntegrationsModule } from "../integrations/integrations.module";
import { CommunicationsModule } from "../communications/communications.module";
import { Module } from "@nestjs/common";
import { BullModule } from "@nestjs/bullmq";
import { AuditModule } from "../audit/audit.module";
import { JournalsController } from "./journals.controller";
import { JournalsService } from "./journals.service";
import { IssuePublicationProcessor } from "./issue-publication.processor";

@Module({
  imports: [
    IntegrationsModule,
    AuditModule,
    CommunicationsModule,
    BullModule.registerQueue({ name: "issue-publication" }),
  ],
  controllers: [JournalsController],
  providers: [JournalsService, IssuePublicationProcessor],
  exports: [JournalsService],
})
export class JournalsModule {}
