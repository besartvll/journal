import { Module } from "@nestjs/common";
import { CommunicationsModule } from "../communications/communications.module";
import { ManuscriptTransitionService } from "./manuscript-transition.service";
import { WorkflowEventsService } from "./workflow-events.service";

@Module({
  imports: [CommunicationsModule],
  providers: [ManuscriptTransitionService, WorkflowEventsService],
  exports: [ManuscriptTransitionService, WorkflowEventsService],
})
export class WorkflowModule {}
