import { Module } from "@nestjs/common";
import { DecisionsController } from "./decisions.controller";
import { DecisionsService } from "./decisions.service";
import { CommunicationsModule } from "../communications/communications.module";
import { AuditModule } from "../audit/audit.module";

@Module({
  imports: [CommunicationsModule, AuditModule],
  controllers: [DecisionsController],
  providers: [DecisionsService],
})
export class DecisionsModule {}
