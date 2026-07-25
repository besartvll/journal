import {
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { IsEmail, IsOptional, IsString, IsUUID } from "class-validator";
import { PERMISSIONS } from "@jms/shared";
import type { Prisma } from "@prisma/client";
import { CurrentUser, RequestUser } from "../../common/current-user.decorator";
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
  @Permissions(PERMISSIONS.communicationsView)
  async list(@Query() query: PaginationDto, @CurrentUser() user: RequestUser) {
    const skip = (query.page - 1) * query.pageSize;
    const where = this.communicationScope(user);
    const [items, total] = await this.prisma.$transaction([
      this.prisma.communicationLog.findMany({
        where,
        skip,
        take: query.pageSize,
        orderBy: { communicationDate: "desc" },
      }),
      this.prisma.communicationLog.count({ where }),
    ]);
    return { items, total, page: query.page, pageSize: query.pageSize };
  }

  @Get("manuscript/:id")
  @Permissions(PERMISSIONS.communicationsView)
  listForManuscript(@Param("id") id: string, @CurrentUser() user: RequestUser) {
    return this.prisma.communicationLog.findMany({
      where: {
        manuscriptId: id,
        AND: [this.communicationScope(user)],
      },
      orderBy: { communicationDate: "desc" },
    });
  }

  @Post("manual")
  @Permissions(PERMISSIONS.communicationsSend)
  async createManual(
    @Body() dto: ManualCommunicationDto,
    @CurrentUser() user: RequestUser,
  ) {
    if (!dto.manuscriptId) {
      if (!user.roleKeys.includes("SYSTEM_ADMINISTRATOR")) {
        throw new NotFoundException("Manuscript not found");
      }
    } else {
      const manuscript = await this.prisma.manuscript.findFirst({
        where: {
          id: dto.manuscriptId,
          deletedAt: null,
          OR: [
            ...(user.permissions.includes(PERMISSIONS.manuscriptsReadAll)
              ? [
                  user.roleKeys.includes("SYSTEM_ADMINISTRATOR") ||
                  !user.journalIds.length
                    ? {}
                    : { journalId: { in: user.journalIds } },
                ]
              : []),
            {
              editorAssignments: {
                some: { editorId: user.sub, active: true },
              },
            },
            ...(user.permissions.includes(PERMISSIONS.productionManage)
              ? [
                  {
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
                      ] as never[],
                    },
                  },
                ]
              : []),
          ],
        },
        select: { id: true },
      });
      if (!manuscript) throw new NotFoundException("Manuscript not found");
    }
    return this.communications.logSystemEmail(dto);
  }

  private communicationScope(
    user: RequestUser,
  ): Prisma.CommunicationLogWhereInput {
    const access: Prisma.CommunicationLogWhereInput[] = [];
    if (user.permissions.includes(PERMISSIONS.manuscriptsReadAll)) {
      access.push(
        user.roleKeys.includes("SYSTEM_ADMINISTRATOR") ||
          !user.journalIds.length
          ? {}
          : { manuscript: { journalId: { in: user.journalIds } } },
      );
    }
    if (user.permissions.includes(PERMISSIONS.manuscriptsReadOwn)) {
      access.push({
        recipientType: "Authors",
        manuscript: {
          OR: [
            { createdById: user.sub },
            { authors: { some: { author: { userId: user.sub } } } },
          ],
        },
      });
    }
    if (user.permissions.includes(PERMISSIONS.manuscriptsReadAssigned)) {
      access.push({
        manuscript: {
          editorAssignments: {
            some: { editorId: user.sub, active: true },
          },
        },
      });
    }
    if (user.permissions.includes(PERMISSIONS.productionView)) {
      access.push({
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
      });
    }
    return {
      OR: access.length
        ? access
        : [{ id: "00000000-0000-0000-0000-000000000000" }],
    };
  }
}
