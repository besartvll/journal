import { Module } from "@nestjs/common";
import { WorkflowModule } from "../workflow/workflow.module";
import { EditorAssignmentsController } from "./editor-assignments.controller";
import { EditorAssignmentsService } from "./editor-assignments.service";
import { ReviewRoundsController } from "./review-rounds.controller";
import { ReviewRoundsService } from "./review-rounds.service";

@Module({
  imports: [WorkflowModule],
  controllers: [EditorAssignmentsController, ReviewRoundsController],
  providers: [EditorAssignmentsService, ReviewRoundsService],
  exports: [ReviewRoundsService],
})
export class EditorAssignmentsModule {}
