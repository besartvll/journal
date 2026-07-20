import { Body, Controller, Get, Param, Post, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { IsEmail, IsOptional, IsString, IsUUID } from "class-validator";
import { PERMISSIONS } from "@jms/shared";
import { Permissions } from "../../common/permissions.decorator";
import { PaginationDto } from "../../common/pagination.dto";
import { PrismaService } from "../../prisma/prisma.service";
import { CommunicationsService } from "./communications.service";

class ManualCommunicationDto {
  @IsOptional()
  @IsUUID()
  manuscriptId?: string;

  @IsEmail()
  toEmail!: string;

  @IsString()
  recipientType!: string;

  @IsString()
  communicationType!: string;

  @IsString()
  subject!: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

@ApiBearerAuth()
@ApiTags("communications")
@Controller("communications")
export class CommunicationsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly communications: CommunicationsService,
  ) {}

  @Get()
  @Permissions(PERMISSIONS.communicationsSend, PERMISSIONS.manuscriptsReadAll)
  async list(@Query() query: PaginationDto) {
    const skip = (query.page - 1) * query.pageSize;
    const [items, total] = await this.prisma.$transaction([
      this.prisma.communicationLog.findMany({
        skip,
        take: query.pageSize,
        orderBy: { communicationDate: "desc" },
      }),
      this.prisma.communicationLog.count(),
    ]);
    return { items, total, page: query.page, pageSize: query.pageSize };
  }

  @Get("manuscript/:id")
  @Permissions(PERMISSIONS.manuscriptsReadOwn, PERMISSIONS.manuscriptsReadAll)
  listForManuscript(@Param("id") id: string) {
    return this.prisma.communicationLog.findMany({
      where: { manuscriptId: id },
      orderBy: { communicationDate: "desc" },
    });
  }

  @Post("manual")
  @Permissions(PERMISSIONS.communicationsSend)
  createManual(@Body() dto: ManualCommunicationDto) {
    return this.communications.logSystemEmail(dto);
  }
}
