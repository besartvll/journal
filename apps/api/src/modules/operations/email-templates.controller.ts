import { Optional } from "@nestjs/common";
import { EmailBrandingService } from "../communications/email-branding.service";
import {
  BadRequestException,
  Controller,
  Get,
  Header,
  NotFoundException,
  Param,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { PERMISSIONS } from "@jms/shared";
import { Permissions } from "../../common/permissions.decorator";
import {
  CurrentUser,
  type RequestUser,
} from "../../common/current-user.decorator";
import { assertSystemSettingsAccess } from "./settings-access";
import { EMAIL_CATEGORIES } from "../communications/email-classification";
import {
  findEmailTemplate,
  listEmailTemplates,
} from "./email-template-catalog";

@ApiBearerAuth()
@ApiTags("email-templates")
@Controller("settings/system/email-templates")
export class EmailTemplatesController {
  constructor(@Optional() private readonly branding?: EmailBrandingService) {}

  @Get()
  @Header("Cache-Control", "no-store")
  @Permissions(PERMISSIONS.settingsManage)
  list(
    @CurrentUser() user: RequestUser,
    @Query("search") search?: string,
    @Query("category") category?: string,
  ) {
    assertSystemSettingsAccess(user);
    if (
      search !== undefined &&
      (typeof search !== "string" || search.length > 200)
    ) {
      throw new BadRequestException(
        "Search must be a string of at most 200 characters",
      );
    }
    if (
      category &&
      !Object.values(EMAIL_CATEGORIES).includes(category as never)
    ) {
      throw new BadRequestException("Invalid email category");
    }
    return {
      categories: Object.values(EMAIL_CATEGORIES),
      items: listEmailTemplates(search, category),
      coverage:
        "Verified source inventory; unverified declarations are labelled explicitly.",
    };
  }

  @Get(":id")
  @Header("Cache-Control", "no-store")
  @Permissions(PERMISSIONS.settingsManage)
  async detail(@CurrentUser() user: RequestUser, @Param("id") id: string) {
    assertSystemSettingsAccess(user);
    const entry = findEmailTemplate(id);
    if (!entry) throw new NotFoundException("Email template entry not found");
    if (!entry.preview || !this.branding) return entry;
    return {
      ...entry,
      preview: {
        ...entry.preview,
        html: await this.branding.forPreview(entry.preview.html),
      },
    };
  }
}
