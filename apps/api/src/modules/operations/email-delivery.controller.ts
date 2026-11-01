import { BadRequestException, Controller, Get, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { PERMISSIONS } from "@jms/shared";
import type { Prisma } from "@jms/database";
import { Permissions } from "../../common/permissions.decorator";
import {
  CurrentUser,
  type RequestUser,
} from "../../common/current-user.decorator";
import { PrismaService } from "../../prisma/prisma.service";
import { assertSystemSettingsAccess } from "./settings-access";

const STATUSES = ["QUEUED", "SENT", "FAILED", "SKIPPED"] as const;
type EmailStatus = (typeof STATUSES)[number];

@ApiBearerAuth()
@ApiTags("settings")
@Controller("settings/system/email-delivery")
export class EmailDeliveryController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @Permissions(PERMISSIONS.settingsManage)
  async list(
    @CurrentUser() user: RequestUser,
    @Query("status") status?: string,
    @Query("page") pageValue?: string,
    @Query("search") search?: string,
    @Query("category") category?: string,
    @Query("from") from?: string,
    @Query("to") to?: string,
  ) {
    assertSystemSettingsAccess(user);

    if (status && !STATUSES.includes(status as EmailStatus)) {
      throw new BadRequestException("Invalid email delivery status");
    }

    if (pageValue && !/^[1-9]\d*$/.test(pageValue)) {
      throw new BadRequestException("Invalid page number");
    }

    const page = pageValue ? Number(pageValue) : 1;

    if (!Number.isSafeInteger(page) || page > 100000) {
      throw new BadRequestException("Invalid page number");
    }

    const term = search?.trim() ?? "";
    const emailCategory = category?.trim() ?? "";

    if (term.length > 200 || emailCategory.length > 100) {
      throw new BadRequestException("Search filter is too long");
    }

    function parseDate(value: string | undefined, field: string) {
      if (!value) return undefined;

      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
        throw new BadRequestException(`Invalid ${field} date`);
      }

      const parsed = new Date(`${value}T00:00:00.000Z`);

      if (
        Number.isNaN(parsed.getTime()) ||
        parsed.toISOString().slice(0, 10) !== value
      ) {
        throw new BadRequestException(`Invalid ${field} date`);
      }

      return parsed;
    }

    const fromDate = parseDate(from, "from");
    const toDate = parseDate(to, "to");

    if (fromDate && toDate && fromDate > toDate) {
      throw new BadRequestException("From date must precede to date");
    }

    if (toDate) {
      toDate.setUTCDate(toDate.getUTCDate() + 1);
    }

    const pageSize = 20;

    const where: Prisma.EmailQueueWhereInput = {
      ...(status ? { status: status as EmailStatus } : {}),
      ...(term
        ? {
            OR: [
              { toEmail: { contains: term, mode: "insensitive" as const } },
              { subject: { contains: term, mode: "insensitive" as const } },
            ],
          }
        : {}),
      ...(emailCategory
        ? {
            emailCategory: {
              equals: emailCategory,
              mode: "insensitive" as const,
            },
          }
        : {}),
      ...(fromDate || toDate
        ? {
            createdAt: {
              ...(fromDate ? { gte: fromDate } : {}),
              ...(toDate ? { lt: toDate } : {}),
            },
          }
        : {}),
    };

    const [counts, total, records, categories] = await this.prisma.$transaction(
      [
        this.prisma.emailQueue.groupBy({
          by: ["status"],
          orderBy: { status: "asc" },
          _count: { _all: true },
        }),
        this.prisma.emailQueue.count({ where }),
        this.prisma.emailQueue.findMany({
          where,
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          skip: (page - 1) * pageSize,
          take: pageSize,
          select: {
            id: true,
            toEmail: true,
            subject: true,
            emailCategory: true,
            status: true,
            attempts: true,
            failureReason: true,
            createdAt: true,
            sentAt: true,
          },
        }),
        this.prisma.emailQueue.findMany({
          where: { emailCategory: { not: null } },
          distinct: ["emailCategory"],
          select: { emailCategory: true },
          orderBy: { emailCategory: "asc" },
        }),
      ],
    );

    const statistics = {
      total: 0,
      QUEUED: 0,
      SENT: 0,
      FAILED: 0,
      SKIPPED: 0,
    };

    for (const item of counts) {
      statistics[item.status] =
        typeof item._count === "object" ? (item._count._all ?? 0) : 0;
      statistics.total += statistics[item.status];
    }

    return {
      statistics,
      records,
      categories: categories
        .map((item) => item.emailCategory)
        .filter((value): value is string => Boolean(value)),
      pagination: {
        page,
        pageSize,
        total,
        totalPages: Math.ceil(total / pageSize),
      },
    };
  }
}
