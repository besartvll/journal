
import {
  Body,
  Controller,
  Get,
  Param,
  Post,
  Put,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { PERMISSIONS } from "@jms/shared";

import { CurrentUser } from "../../common/current-user.decorator";
import type { RequestUser } from "../../common/current-user.decorator";
import { Permissions } from "../../common/permissions.decorator";

import { BrandingConfigDto } from "./branding.dto";
import { BrandingService } from "./branding.service";

import { Public } from "../../common/public.decorator";

@ApiTags("branding")
@Controller("branding")
export class BrandingController {
  constructor(
    private readonly brandingService: BrandingService,
  ) {}


  @Public()
  @Get("platform")
  getPlatformBranding() {
    return this.brandingService.getPlatformBranding();
  }

  @Public()
  @Get("journals/:journalId")
  getJournalBranding(
    @Param("journalId") journalId: string,
  ) {
    return this.brandingService.getJournalBranding(journalId);
  }


  @Get("platform/draft")
  @ApiBearerAuth()
  @Permissions(PERMISSIONS.settingsManage)
  getPlatformDraft(@CurrentUser() user: RequestUser) {
    return this.brandingService.getPlatformDraft(user);
  }

  @Get("journals/:journalId/draft")
  @ApiBearerAuth()
  @Permissions(PERMISSIONS.settingsManage)
  getJournalDraft(
    @Param("journalId") journalId: string,
    @CurrentUser() user: RequestUser,
  ) {
    return this.brandingService.getJournalDraft(journalId, user);
  }
  @Put("platform/draft")
  @ApiBearerAuth()
  @Permissions(PERMISSIONS.settingsManage)
  savePlatformDraft(
    @Body() dto: BrandingConfigDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.brandingService.savePlatformDraft(dto, user);
  }

  @Put("journals/:journalId/draft")
  @ApiBearerAuth()
  @Permissions(PERMISSIONS.settingsManage)
  saveJournalDraft(
    @Param("journalId") journalId: string,
    @Body() dto: BrandingConfigDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.brandingService.saveJournalDraft(
      journalId,
      dto,
      user,
    );
  }

  @Post("platform/publish")
  @ApiBearerAuth()
  @Permissions(PERMISSIONS.settingsManage)
  publishPlatformBranding(
    @CurrentUser() user: RequestUser,
  ) {
    return this.brandingService.publishPlatformBranding(user);
  }

  @Post("journals/:journalId/publish")
  @ApiBearerAuth()
  @Permissions(PERMISSIONS.settingsManage)
  publishJournalBranding(
    @Param("journalId") journalId: string,
    @CurrentUser() user: RequestUser,
  ) {
    return this.brandingService.publishJournalBranding(
      journalId,
      user,
    );
  }
}
