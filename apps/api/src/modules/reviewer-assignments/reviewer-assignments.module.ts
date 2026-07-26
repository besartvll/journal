import { Module } from "@nestjs/common";
import { ReviewerAssignmentsController } from "./reviewer-assignments.controller";
import { ReviewerAssignmentsService } from "./reviewer-assignments.service";
import { CommunicationsModule } from "../communications/communications.module";
import { AuditModule } from "../audit/audit.module";

@Module({
  imports: [CommunicationsModule, AuditModule],
  controllers: [ReviewerAssignmentsController],
  providers: [ReviewerAssignmentsService],
  exports: [ReviewerAssignmentsService],
})
export class ReviewerAssignmentsModule {}
