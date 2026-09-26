import { Module } from "@nestjs/common";
import { AuditModule } from "../audit/audit.module";
import { CommunicationsModule } from "../communications/communications.module";
import { EditorAssignmentsModule } from "../editor-assignments/editor-assignments.module";
import { WorkflowModule } from "../workflow/workflow.module";
import { RevisionsController } from "./revisions.controller";
import { RevisionsService } from "./revisions.service";

@Module({
  imports: [
    AuditModule,
    CommunicationsModule,
    EditorAssignmentsModule,
    WorkflowModule,
  ],
  controllers: [RevisionsController],
  providers: [RevisionsService],
})
export class RevisionsModule {}
