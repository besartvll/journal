import { Module } from "@nestjs/common";
import { ManuscriptsController } from "./manuscripts.controller";
import { ManuscriptsService } from "./manuscripts.service";
import { CommunicationsModule } from "../communications/communications.module";

@Module({
  imports: [CommunicationsModule],
  controllers: [ManuscriptsController],
  providers: [ManuscriptsService],
  exports: [ManuscriptsService],
})
export class ManuscriptsModule {}
