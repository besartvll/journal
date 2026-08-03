import { Module } from "@nestjs/common";
import { ScreeningController } from "./screening.controller";
import { ReviewReportsController } from "./review-reports.controller";
import { FilesController } from "./files.controller";
import { ReportsController } from "./reports.controller";
import { SettingsController } from "./settings.controller";
import { ProductionController } from "./production.controller";
import { AuditModule } from "../audit/audit.module";

@Module({
  imports: [AuditModule],
  controllers: [
    ScreeningController,
    ReviewReportsController,
    FilesController,
    ReportsController,
    SettingsController,
    ProductionController,
  ],
})
export class OperationsModule {}
