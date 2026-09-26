import { Module } from "@nestjs/common";
import { DecisionsController } from "./decisions.controller";
import { DecisionsService } from "./decisions.service";
import { AuditModule } from "../audit/audit.module";
import { CommunicationsModule } from "../communications/communications.module";
import { WorkflowModule } from "../workflow/workflow.module";

@Module({
  imports: [AuditModule, CommunicationsModule, WorkflowModule],
  controllers: [DecisionsController],
  providers: [DecisionsService],
})
export class DecisionsModule {}
