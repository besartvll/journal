import {
  Body,
  Controller,
  Get,
  Param,
  Patch,
  Post,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { PERMISSIONS } from "@jms/shared";
import { CurrentUser, RequestUser } from "../../common/current-user.decorator";
import { Permissions } from "../../common/permissions.decorator";
import { PaginationDto } from "../../common/pagination.dto";
import { StatusChangeDto, SubmitManuscriptDto } from "./dto";
import { ManuscriptsService } from "./manuscripts.service";

@ApiBearerAuth()
@ApiTags("manuscripts")
@Controller("manuscripts")
export class ManuscriptsController {
  constructor(private readonly manuscripts: ManuscriptsService) {}

  @Post()
  @Permissions(PERMISSIONS.manuscriptsSubmit)
  submit(@Body() dto: SubmitManuscriptDto, @CurrentUser() user: RequestUser) {
    return this.manuscripts.submit(dto, user);
  }

  @Get()
  @Permissions(PERMISSIONS.manuscriptsReadOwn)
  list(@Query() query: PaginationDto, @CurrentUser() user: RequestUser) {
    return this.manuscripts.list(query, user);
  }

  @Get(":id")
  @Permissions(PERMISSIONS.manuscriptsReadOwn)
  findOne(@Param("id") id: string, @CurrentUser() user: RequestUser) {
    return this.manuscripts.findOne(id, user);
  }

  @Patch(":id/status")
  @Permissions(
    PERMISSIONS.manuscriptsUpdateMetadata,
    PERMISSIONS.manuscriptsScreen,
  )
  changeStatus(
    @Param("id") id: string,
    @Body() dto: StatusChangeDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.manuscripts.changeStatus(id, dto, user);
  }
}
