import { Module } from "@nestjs/common";
import { PrismaModule } from "../../prisma/prisma.module";
import { IntegrationSettingsService } from "./integration-settings.service";
import { PublicationIntegrationsService } from "./publication-integrations.service";
import { OrcidGrantsService } from "./orcid-grants.service";
import { IntegrationsController } from "./integrations.controller";
@Module({
  imports: [PrismaModule],
  controllers: [IntegrationsController],
  providers: [
    IntegrationSettingsService,
    PublicationIntegrationsService,
    OrcidGrantsService,
  ],
  exports: [
    IntegrationSettingsService,
    PublicationIntegrationsService,
    OrcidGrantsService,
  ],
})
export class IntegrationsModule {}
