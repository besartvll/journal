import { Module } from "@nestjs/common";
import { DecisionsController } from "./decisions.controller";
import { DecisionsService } from "./decisions.service";
import { CommunicationsModule } from "../communications/communications.module";

@Module({
  imports: [CommunicationsModule],
  controllers: [DecisionsController],
  providers: [DecisionsService],
})
export class DecisionsModule {}
