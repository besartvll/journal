import { Module } from "@nestjs/common";
import { ManuscriptsController } from "./manuscripts.controller";
import { ManuscriptsService } from "./manuscripts.service";
import { CommunicationsModule } from "../communications/communications.module";
import { AuditModule } from "../audit/audit.module";
import { WorkflowModule } from "../workflow/workflow.module";

@Module({
  imports: [CommunicationsModule, AuditModule, WorkflowModule],
  controllers: [ManuscriptsController],
  providers: [ManuscriptsService],
  exports: [ManuscriptsService],
})
export class ManuscriptsModule {}
