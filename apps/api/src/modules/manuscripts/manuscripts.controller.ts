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
import {
  CreateDraftManuscriptDto,
  StatusChangeDto,
  UpdateManuscriptDto,
} from "./dto";
import { ManuscriptsService } from "./manuscripts.service";

@ApiBearerAuth()
@ApiTags("manuscripts")
@Controller("manuscripts")
export class ManuscriptsController {
  constructor(private readonly manuscripts: ManuscriptsService) {}

  @Post()
  @Permissions(PERMISSIONS.manuscriptsCreate)
  createDraft(
    @Body() dto: CreateDraftManuscriptDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.manuscripts.createDraft(dto, user);
  }

  @Get()
  @Permissions(
    PERMISSIONS.manuscriptsReadOwn,
    PERMISSIONS.manuscriptsReadAssigned,
    PERMISSIONS.manuscriptsReadAll,
    PERMISSIONS.productionView,
  )
  list(@Query() query: PaginationDto, @CurrentUser() user: RequestUser) {
    return this.manuscripts.list(query, user);
  }

  @Get(":id")
  @Permissions(
    PERMISSIONS.manuscriptsReadOwn,
    PERMISSIONS.manuscriptsReadAssigned,
    PERMISSIONS.manuscriptsReadAll,
    PERMISSIONS.productionView,
  )
  findOne(@Param("id") id: string, @CurrentUser() user: RequestUser) {
    return this.manuscripts.findOne(id, user);
  }

  @Patch(":id")
  @Permissions(PERMISSIONS.manuscriptsUpdateMetadata)
  updateDraft(
    @Param("id") id: string,
    @Body() dto: UpdateManuscriptDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.manuscripts.updateDraft(id, dto, user);
  }

  @Post(":id/submit")
  @Permissions(PERMISSIONS.manuscriptsSubmit)
  submitFinal(@Param("id") id: string, @CurrentUser() user: RequestUser) {
    return this.manuscripts.submitFinal(id, user);
  }

  @Patch(":id/status")
  @Permissions(
    PERMISSIONS.manuscriptsScreen,
    PERMISSIONS.decisionsCreate,
    PERMISSIONS.productionManage,
  )
  changeStatus(
    @Param("id") id: string,
    @Body() dto: StatusChangeDto,
    @CurrentUser() user: RequestUser,
  ) {
    return this.manuscripts.changeStatus(id, dto, user);
  }
}
