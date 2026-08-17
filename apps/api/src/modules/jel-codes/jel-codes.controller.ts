import { Controller, Get, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { PERMISSIONS } from "@jms/shared";
import { Permissions } from "../../common/permissions.decorator";
import { JelCodeQueryDto } from "./dto";
import { JelCodesService } from "./jel-codes.service";

@ApiBearerAuth()
@ApiTags("jel-codes")
@Controller("jel-codes")
export class JelCodesController {
  constructor(private readonly jelCodes: JelCodesService) {}

  @Get()
  @Permissions(PERMISSIONS.journalsView)
  list(@Query() query: JelCodeQueryDto) {
    return this.jelCodes.list(query);
  }
}
