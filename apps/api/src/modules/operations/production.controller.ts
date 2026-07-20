import { Body, Controller, Get, Param, Put } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { IsOptional, IsString } from "class-validator";
import { PERMISSIONS } from "@jms/shared";
import { Permissions } from "../../common/permissions.decorator";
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
  list() {
    return this.prisma.productionRecord.findMany({
      include: { manuscript: true },
      orderBy: { updatedAt: "desc" },
    });
  }

  @Put("manuscript/:manuscriptId")
  @Permissions(PERMISSIONS.productionManage)
  upsert(
    @Param("manuscriptId") manuscriptId: string,
    @Body() dto: ProductionDto,
  ) {
    return this.prisma.productionRecord.upsert({
      where: { manuscriptId },
      update: dto,
      create: { manuscriptId, ...dto },
    });
  }
}
