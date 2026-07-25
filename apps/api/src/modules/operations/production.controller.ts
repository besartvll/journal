import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Put,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { IsOptional, IsString } from "class-validator";
import { PERMISSIONS } from "@jms/shared";
import { Permissions } from "../../common/permissions.decorator";
import { CurrentUser, RequestUser } from "../../common/current-user.decorator";
import { PrismaService } from "../../prisma/prisma.service";

class ProductionDto {
  @IsString()
  status!:
    "COPYEDITING" | "PROOFS" | "CORRECTIONS_RECEIVED" | "READY" | "PUBLISHED";

  @IsOptional()
  @IsString()
  doi?: string;

  @IsOptional()
  @IsString()
  pageRange?: string;
}

@ApiBearerAuth()
@ApiTags("production")
@Controller("production")
export class ProductionController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @Permissions(PERMISSIONS.productionManage)
  list(@CurrentUser() user: RequestUser) {
    return this.prisma.productionRecord.findMany({
      where: user.roleKeys.includes("SYSTEM_ADMINISTRATOR")
        ? {}
        : {
            manuscript: {
              journalId: user.journalIds.length
                ? { in: user.journalIds }
                : undefined,
              status: {
                in: [
                  "ACCEPTED",
                  "IN_COPYEDITING",
                  "PROOFS_SENT",
                  "PROOF_CORRECTIONS_RECEIVED",
                  "READY_FOR_PUBLICATION",
                  "PUBLISHED",
                ],
              },
            },
          },
      include: { manuscript: true },
      orderBy: { updatedAt: "desc" },
    });
  }

  @Put("manuscript/:manuscriptId")
  @Permissions(PERMISSIONS.productionManage)
  async upsert(
    @Param("manuscriptId") manuscriptId: string,
    @Body() dto: ProductionDto,
    @CurrentUser() user: RequestUser,
  ) {
    const manuscript = await this.prisma.manuscript.findFirst({
      where: {
        id: manuscriptId,
        deletedAt: null,
        journalId:
          user.roleKeys.includes("SYSTEM_ADMINISTRATOR") ||
          !user.journalIds.length
            ? undefined
            : { in: user.journalIds },
        status: {
          in: [
            "ACCEPTED",
            "IN_COPYEDITING",
            "PROOFS_SENT",
            "PROOF_CORRECTIONS_RECEIVED",
            "READY_FOR_PUBLICATION",
          ],
        },
      },
      select: { id: true },
    });
    if (!manuscript) throw new NotFoundException("Manuscript not found");
    return this.prisma.productionRecord.upsert({
      where: { manuscriptId },
      update: dto,
      create: { manuscriptId, ...dto },
    });
  }
}
