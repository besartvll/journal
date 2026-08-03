import {
  Controller,
  ForbiddenException,
  Get,
  NotFoundException,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { IsOptional, IsString, IsUUID } from "class-validator";
import { PERMISSIONS, ROLE_KEYS } from "@jms/shared";
import { CurrentUser, RequestUser } from "../../common/current-user.decorator";
import { Permissions } from "../../common/permissions.decorator";
import { PrismaService } from "../../prisma/prisma.service";

class ReviewerSearchDto {
  @IsOptional()
  @IsString()
  q?: string;

  @IsOptional()
  @IsString()
  country?: string;

  @IsOptional()
  @IsString()
  jelCode?: string;

  @IsOptional()
  @IsUUID()
  manuscriptId?: string;
}

@ApiBearerAuth()
@ApiTags("reviewers")
@Controller("reviewers")
export class ReviewersController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @Permissions(PERMISSIONS.reviewersManage, PERMISSIONS.reviewersInvite)
  async search(
    @Query() query: ReviewerSearchDto,
    @CurrentUser() user: RequestUser,
  ) {
    if (user.activeRoleKey !== ROLE_KEYS.handlingEditor) {
      throw new ForbiddenException(
        "The active Handling Editor workspace is required",
      );
    }
    const manuscript = query.manuscriptId
      ? await this.prisma.manuscript.findFirst({
          where: {
            id: query.manuscriptId,
            deletedAt: null,
            journalId: user.journalIds.length
              ? { in: user.journalIds }
              : undefined,
            editorAssignments: {
              some: { editorId: user.sub, active: true },
            },
          },
          select: {
            createdById: true,
            authors: {
              select: {
                author: { select: { userId: true, email: true } },
              },
            },
          },
        })
      : null;
    if (query.manuscriptId && !manuscript) {
      throw new NotFoundException("Manuscript assignment not found");
    }
    const authorUserIds = manuscript
      ? [
          ...(manuscript.createdById ? [manuscript.createdById] : []),
          ...manuscript.authors.flatMap(({ author }) =>
            author.userId ? [author.userId] : [],
          ),
        ]
      : [];
    const authorEmails =
      manuscript?.authors.map(({ author }) => author.email) ?? [];
    const reviewers = await this.prisma.reviewer.findMany({
      where: {
        active: true,
        blacklisted: false,
        deletedAt: null,
        ...(query.q
          ? {
              OR: [
                { name: { contains: query.q, mode: "insensitive" } },
                { email: { contains: query.q, mode: "insensitive" } },
                { institution: { contains: query.q, mode: "insensitive" } },
                { expertise: { has: query.q } },
                { keywords: { has: query.q } },
              ],
            }
          : {}),
        ...(query.country ? { country: query.country } : {}),
        ...(query.jelCode
          ? {
              jelCodes: {
                some: {
                  jelCode: {
                    code: {
                      startsWith: query.jelCode,
                      mode: "insensitive" as const,
                    },
                  },
                },
              },
            }
          : {}),
        ...(authorUserIds.length || authorEmails.length
          ? {
              NOT: {
                OR: [
                  ...(authorUserIds.length
                    ? [{ userId: { in: authorUserIds } }]
                    : []),
                  ...(authorEmails.length
                    ? [
                        {
                          email: {
                            in: authorEmails,
                            mode: "insensitive" as const,
                          },
                        },
                      ]
                    : []),
                ],
              },
            }
          : {}),
      },
      select: {
        id: true,
        userId: true,
        name: true,
        email: true,
        institution: true,
        country: true,
        orcid: true,
        expertise: true,
        keywords: true,
        maximumActiveReviews: true,
        currentActiveReviews: true,
        averageCompletionDays: true,
        invitationAcceptanceRate: true,
        onTimeReviewRate: true,
        totalReviewsCompleted: true,
        reviewerRating: true,
        jelCodes: {
          select: { jelCode: { select: { code: true, label: true } } },
        },
      },
      orderBy: [{ currentActiveReviews: "asc" }, { onTimeReviewRate: "desc" }],
    });
    return reviewers.map((reviewer) => ({
      ...reviewer,
      available: reviewer.currentActiveReviews < reviewer.maximumActiveReviews,
      conflictDetected: false,
    }));
  }
}
