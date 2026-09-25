import { Module } from "@nestjs/common";
import { ReviewerApplicationsController } from "./reviewer-applications.controller";
import { ReviewerApplicationsService } from "./reviewer-applications.service";
import { ReviewersController } from "./reviewers.controller";

@Module({
  controllers: [
    ReviewersController,
    ReviewerApplicationsController,
  ],
  providers: [
    ReviewerApplicationsService,
  ],
})
export class ReviewersModule {}