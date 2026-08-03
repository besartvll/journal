import { Body, Controller, Get, Param, Post } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { PERMISSIONS } from "@jms/shared";
import { IsBoolean, IsIn, IsOptional, IsString, IsUUID } from "class-validator";
import { CurrentUser, RequestUser } from "../../common/current-user.decorator";
import { Permissions } from "../../common/permissions.decorator";
import { ScreeningService } from "./screening.service";

const screeningOutcomes = [
  "RETURN_FOR_CORRECTION",
  "DESK_REJECT",
  "PROCEED_TO_REVIEW",
] as const;

export class ScreeningDto {
  @IsUUID()
  manuscriptId!: string;

  @IsBoolean()
  completenessPassed!: boolean;

  @IsBoolean()
  scopePassed!: boolean;

  @IsBoolean()
  anonymizationPassed!: boolean;

  @IsBoolean()
  ethicsPassed!: boolean;

  @IsBoolean()
  conflictPassed!: boolean;

  @IsBoolean()
  plagiarismPassed!: boolean;

  @IsBoolean()
  filesPassed!: boolean;

  @IsBoolean()
  formattingPassed!: boolean;

  @IsOptional()
  @IsString()
  plagiarismNotes?: string;

  @IsString()
  @IsIn(screeningOutcomes)
  outcome!: (typeof screeningOutcomes)[number];

  @IsString()
  message!: string;
}

@ApiBearerAuth()
@ApiTags("editorial screening")
@Controller("editorial-screening")
export class ScreeningController {
  constructor(private readonly screening: ScreeningService) {}

  @Get(":manuscriptId")
  @Permissions(PERMISSIONS.manuscriptsScreen, PERMISSIONS.manuscriptsReadAll)
  get(
    @Param("manuscriptId") manuscriptId: string,
    @CurrentUser() user: RequestUser,
  ) {
    return this.screening.get(manuscriptId, user);
  }

  @Post()
  @Permissions(PERMISSIONS.manuscriptsScreen)
  save(@Body() dto: ScreeningDto, @CurrentUser() user: RequestUser) {
    return this.screening.save(dto, user);
  }
}
