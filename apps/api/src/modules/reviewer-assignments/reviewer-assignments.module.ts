import { Module } from "@nestjs/common";
import { ReviewerAssignmentsController } from "./reviewer-assignments.controller";
import { ReviewerAssignmentsService } from "./reviewer-assignments.service";
import { WorkflowModule } from "../workflow/workflow.module";

@Module({
  imports: [WorkflowModule],
  controllers: [ReviewerAssignmentsController],
  providers: [ReviewerAssignmentsService],
  exports: [ReviewerAssignmentsService],
})
export class ReviewerAssignmentsModule {}
