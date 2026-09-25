import { Body, Controller, Get, Patch, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { PERMISSIONS } from "@jms/shared";
import {
  CurrentUser,
  RequestUser,
} from "../../common/current-user.decorator";
import { Permissions } from "../../common/permissions.decorator";
import { PaginationDto } from "../../common/pagination.dto";
import { UpdateMyProfileDto } from "./dto";
import { UsersService } from "./users.service";

@ApiBearerAuth()
@ApiTags("users")
@Controller("users")
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get("me/profile")
  profile(@CurrentUser() user: RequestUser) {
    return this.users.profile(user.sub);
  }

  @Patch("me/profile")
  updateProfile(
    @CurrentUser() user: RequestUser,
    @Body() dto: UpdateMyProfileDto,
  ) {
    return this.users.updateProfile(user.sub, dto);
  }

  @Get("me/publications")
  publications(@CurrentUser() user: RequestUser) {
    return this.users.publications(user.sub);
  }

  @Post("me/publications/sync")
  syncPublications(@CurrentUser() user: RequestUser) {
    return this.users.syncPublications(user.sub);
  }
  @Get()
  @Permissions(PERMISSIONS.usersView)
  list(@Query() query: PaginationDto) {
    return this.users.list(query);
  }
}
