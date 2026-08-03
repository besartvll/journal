import { Module } from "@nestjs/common";
import { ScreeningController } from "./screening.controller";
import { ReviewReportsController } from "./review-reports.controller";
import { FilesController } from "./files.controller";
import { ReportsController } from "./reports.controller";
import { SettingsController } from "./settings.controller";
import { ProductionController } from "./production.controller";
import { AuditModule } from "../audit/audit.module";
import { WorkflowModule } from "../workflow/workflow.module";
import { ScreeningService } from "./screening.service";
import { ReviewReportsService } from "./review-reports.service";

@Module({
  imports: [AuditModule, WorkflowModule],
  controllers: [
    ScreeningController,
    ReviewReportsController,
    FilesController,
    ReportsController,
    SettingsController,
    ProductionController,
  ],
  providers: [ScreeningService, ReviewReportsService],
})
export class OperationsModule {}
