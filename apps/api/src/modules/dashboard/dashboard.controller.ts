import { Controller, Get } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { PERMISSIONS } from "@jms/shared";
import { CurrentUser, RequestUser } from "../../common/current-user.decorator";
import { Permissions } from "../../common/permissions.decorator";
import { DashboardService } from "./dashboard.service";

@ApiBearerAuth()
@ApiTags("dashboard")
@Controller("dashboard")
export class DashboardController {
  constructor(private readonly dashboards: DashboardService) {}

  @Get("me")
  @Permissions(
    PERMISSIONS.dashboardAdmin,
    PERMISSIONS.dashboardRegisteredUser,
    PERMISSIONS.dashboardEditorial,
    PERMISSIONS.dashboardHandlingEditor,
    PERMISSIONS.dashboardReviewer,
    PERMISSIONS.dashboardAuthor,
    PERMISSIONS.dashboardProduction,
    PERMISSIONS.dashboardAudit,
  )
  me(@CurrentUser() user: RequestUser) {
    return this.dashboards.forActiveWorkspace(user);
  }

  @Get("admin")
  @Permissions(PERMISSIONS.dashboardAdmin)
  admin() {
    return this.dashboards.admin();
  }

  @Get("editorial")
  @Permissions(PERMISSIONS.dashboardEditorial)
  editorial(@CurrentUser() user: RequestUser) {
    return this.dashboards.editorial(user);
  }

  @Get("handling-editor")
  @Permissions(PERMISSIONS.dashboardHandlingEditor)
  handlingEditor(@CurrentUser() user: RequestUser) {
    return this.dashboards.handlingEditor(user);
  }

  @Get("reviewer")
  @Permissions(PERMISSIONS.dashboardReviewer)
  reviewer(@CurrentUser() user: RequestUser) {
    return this.dashboards.reviewer(user);
  }

  @Get("author")
  @Permissions(
  PERMISSIONS.dashboardRegisteredUser,
  PERMISSIONS.dashboardAuthor,
   )
  author(@CurrentUser() user: RequestUser) {
    return this.dashboards.author(user);
  }

  @Get("production")
  @Permissions(PERMISSIONS.dashboardProduction)
  production(@CurrentUser() user: RequestUser) {
    return this.dashboards.production(user);
  }

  @Get("audit")
  @Permissions(PERMISSIONS.dashboardAudit)
  audit(@CurrentUser() user: RequestUser) {
    return this.dashboards.audit(user);
  }
}
