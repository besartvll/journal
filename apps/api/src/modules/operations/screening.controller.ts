import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import {
  IsArray,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
} from "class-validator";
import { PERMISSIONS, ROLE_KEYS } from "@jms/shared";
import type { Prisma } from "@jms/database";
import { CurrentUser, RequestUser } from "../../common/current-user.decorator";
import { Permissions } from "../../common/permissions.decorator";
import { PrismaService } from "../../prisma/prisma.service";

class ScreeningDto {
  @IsUUID()
  manuscriptId!: string;

  @IsArray()
  checklistResults!: Array<{ item: string; passed: boolean; note?: string }>;

  @IsString()
  decision!:
    | "Pass"
    | "Return to author for technical corrections"
    | "Assign to handling editor"
    | "Desk reject";

  @IsOptional()
  @IsNumber()
  similarityScore?: number;

  @IsOptional()
  @IsString()
  notes?: string;
}

@ApiBearerAuth()
@ApiTags("editorial screening")
@Controller("editorial-screening")
export class ScreeningController {
  constructor(private readonly prisma: PrismaService) {}

  @Get(":manuscriptId")
  @Permissions(PERMISSIONS.manuscriptsScreen, PERMISSIONS.manuscriptsReadAll)
  async get(
    @Param("manuscriptId") manuscriptId: string,
    @CurrentUser() user: RequestUser,
  ) {
    await this.assertManuscriptScope(manuscriptId, user);
    return this.prisma.auditLog.findMany({
      where: { entityType: "EditorialScreening", entityId: manuscriptId },
      orderBy: { createdAt: "desc" },
    });
  }

  @Post()
  @Permissions(PERMISSIONS.manuscriptsScreen)
  async save(@Body() dto: ScreeningDto, @CurrentUser() user: RequestUser) {
    await this.assertManuscriptScope(dto.manuscriptId, user);
    const status =
      dto.decision === "Desk reject"
        ? "DESK_REJECTED"
        : dto.decision === "Return to author for technical corrections"
          ? "RETURNED_FOR_TECHNICAL_CORRECTIONS"
          : "AWAITING_EDITOR_ASSIGNMENT";
    await this.prisma.manuscript.update({
      where: { id: dto.manuscriptId },
      data: { status: status as never, updatedById: user.sub },
    });
    return this.prisma.auditLog.create({
      data: {
        userId: user.sub,
        action: "screening.save",
        entityType: "EditorialScreening",
        entityId: dto.manuscriptId,
        newValues: dto as unknown as Prisma.InputJsonObject,
      },
    });
  }

  private async assertManuscriptScope(manuscriptId: string, user: RequestUser) {
    const manuscript = await this.prisma.manuscript.findFirst({
      where: {
        id: manuscriptId,
        deletedAt: null,
        journalId:
          user.roleKeys.includes(ROLE_KEYS.systemAdministrator) ||
          !user.journalIds.length
            ? undefined
            : { in: user.journalIds },
      },
      select: { id: true },
    });
    if (!manuscript) throw new NotFoundException("Manuscript not found");
  }
}
