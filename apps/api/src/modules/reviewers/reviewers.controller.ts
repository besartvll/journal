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

type JelMatchType =
  | "EXACT"
  | "SUBCATEGORY"
  | "MAIN_CATEGORY"
  | "NONE";

type ExpertiseLevel =
  | "HIGH"
  | "MODERATE"
  | "WORKING_KNOWLEDGE";

type ReviewerJelEntry = {
  expertiseLevel: ExpertiseLevel;
  verified: boolean;
  jelCode: {
    code: string;
    label: string;
    level: number;
    parentCode: string | null;
  };
};

type ManuscriptJelEntry = {
  jelCode: {
    code: string;
    label: string;
    level: number;
    parentCode: string | null;
  };
};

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
              some: {
                editorId: user.sub,
                active: true,
              },
            },
          },
          select: {
            journalId: true,
            createdById: true,
            authors: {
              select: {
                author: {
                  select: {
                    userId: true,
                    email: true,
                  },
                },
              },
            },
            jelCodes: {
              select: {
                jelCode: {
                  select: {
                    code: true,
                    label: true,
                    level: true,
                    parentCode: true,
                  },
                },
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

        ...(manuscript
          ? {
              user: {
                roles: {
                  some: {
                    active: true,
                    journalId: manuscript.journalId,
                    role: {
                      key: ROLE_KEYS.reviewer,
                      active: true,
                    },
                  },
                },
              },
            }
          : {}),

          ...(query.manuscriptId
            ? {
                assignments: {
                  none: {
                    manuscriptId: query.manuscriptId,
                  },
                },
              }
            : {}),

        ...(query.q
          ? {
              OR: [
                {
                  name: {
                    contains: query.q,
                    mode: "insensitive",
                  },
                },
                {
                  email: {
                    contains: query.q,
                    mode: "insensitive",
                  },
                },
                {
                  institution: {
                    contains: query.q,
                    mode: "insensitive",
                  },
                },
                {
                  expertise: {
                    has: query.q,
                  },
                },
                {
                  researchInterests: {
                    has: query.q,
                  },
                },
                {
                  keywords: {
                    has: query.q,
                  },
                },
              ],
            }
          : {}),

        ...(query.country
          ? {
              country: query.country,
            }
          : {}),

        ...(query.jelCode
          ? {
              jelCodes: {
                some: {
                  active: true,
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
                    ? [
                        {
                          userId: {
                            in: authorUserIds,
                          },
                        },
                      ]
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
        department: true,
        academicTitle: true,
        country: true,

        orcid: true,

        expertise: true,
        researchInterests: true,
        keywords: true,

        maximumActiveReviews: true,
        currentActiveReviews: true,

        averageCompletionDays: true,
        invitationAcceptanceRate: true,
        onTimeReviewRate: true,
        totalReviewsCompleted: true,
        reviewerRating: true,

        jelCodes: {
          where: {
            active: true,
          },
          select: {
            expertiseLevel: true,
            verified: true,
            jelCode: {
              select: {
                code: true,
                label: true,
                level: true,
                parentCode: true,
              },
            },
          },
        },
      },

      orderBy: [
        {
          currentActiveReviews: "asc",
        },
        {
          onTimeReviewRate: "desc",
        },
      ],
    });

    const manuscriptJelCodes =
      (manuscript?.jelCodes ?? []) as ManuscriptJelEntry[];

    const results = reviewers.map((reviewer) => {
      const reviewerJelCodes =
        reviewer.jelCodes as ReviewerJelEntry[];

      const jelResult = calculateJelScore(
        manuscriptJelCodes,
        reviewerJelCodes,
      );

      const qualityScore =
        calculateQualityScore(reviewer.reviewerRating);

      const availabilityScore =
        calculateAvailabilityScore(
          reviewer.currentActiveReviews,
          reviewer.maximumActiveReviews,
        );

      const reliabilityScore =
        calculateReliabilityScore(
          reviewer.onTimeReviewRate,
          reviewer.invitationAcceptanceRate,
        );

      const available =
        reviewer.currentActiveReviews <
        reviewer.maximumActiveReviews;

      const overallScore =
        manuscriptJelCodes.length > 0
          ? round2(
              jelResult.score * 0.7 +
                qualityScore * 0.15 +
                availabilityScore * 0.1 +
                reliabilityScore * 0.05,
            )
          : null;

      return {
        ...reviewer,

        available,

        conflictDetected: false,

        recommendation: {
          jelMatchScore: jelResult.score,
          qualityScore,
          availabilityScore,
          reliabilityScore,
          overallScore,

          coverage: jelResult.coverage,
          exactMatches: jelResult.exactMatches,
          subcategoryMatches:
            jelResult.subcategoryMatches,
          mainCategoryMatches:
            jelResult.mainCategoryMatches,

          jelMatches: jelResult.matches,
        },
      };
    });

    if (manuscriptJelCodes.length === 0) {
      return results;
    }

    return results.sort((a, b) => {
      const aAvailable = a.available ? 1 : 0;
      const bAvailable = b.available ? 1 : 0;

      if (aAvailable !== bAvailable) {
        return bAvailable - aAvailable;
      }

      const overallDifference =
        (b.recommendation.overallScore ?? 0) -
        (a.recommendation.overallScore ?? 0);

      if (overallDifference !== 0) {
        return overallDifference;
      }

      const jelDifference =
        b.recommendation.jelMatchScore -
        a.recommendation.jelMatchScore;

      if (jelDifference !== 0) {
        return jelDifference;
      }

      return (
        a.currentActiveReviews -
        b.currentActiveReviews
      );
    });
  }
}

function calculateJelScore(
  manuscriptCodes: ManuscriptJelEntry[],
  reviewerCodes: ReviewerJelEntry[],
) {
  if (manuscriptCodes.length === 0) {
    return {
      score: 0,
      coverage: 0,
      exactMatches: 0,
      subcategoryMatches: 0,
      mainCategoryMatches: 0,
      matches: [],
    };
  }

  const maximumPerManuscriptCode =
    100 / manuscriptCodes.length;

  let totalScore = 0;

  let exactMatches = 0;
  let subcategoryMatches = 0;
  let mainCategoryMatches = 0;
  let coveredCodes = 0;

  const matches = manuscriptCodes.map(
    ({ jelCode: manuscriptCode }) => {
      let best:
        | {
            reviewerCode: ReviewerJelEntry;
            matchType: JelMatchType;
            hierarchyWeight: number;
            expertiseWeight: number;
            points: number;
          }
        | undefined;

      for (const reviewerCode of reviewerCodes) {
        const hierarchy =
          calculateHierarchyMatch(
            manuscriptCode.code,
            reviewerCode.jelCode.code,
          );

        const expertiseWeight =
          expertiseMultiplier(
            reviewerCode.expertiseLevel,
          );

        const points =
          maximumPerManuscriptCode *
          hierarchy.weight *
          expertiseWeight;

        if (!best || points > best.points) {
          best = {
            reviewerCode,
            matchType: hierarchy.type,
            hierarchyWeight: hierarchy.weight,
            expertiseWeight,
            points,
          };
        }
      }

      if (!best || best.matchType === "NONE") {
        return {
          manuscriptCode: manuscriptCode.code,
          manuscriptLabel: manuscriptCode.label,
          reviewerCode: null,
          reviewerLabel: null,
          matchType: "NONE" as JelMatchType,
          expertiseLevel: null,
          verified: false,
          points: 0,
          maximumPoints: round2(
            maximumPerManuscriptCode,
          ),
        };
      }

      totalScore += best.points;
      coveredCodes += 1;

      if (best.matchType === "EXACT") {
        exactMatches += 1;
      }

      if (best.matchType === "SUBCATEGORY") {
        subcategoryMatches += 1;
      }

      if (best.matchType === "MAIN_CATEGORY") {
        mainCategoryMatches += 1;
      }

      return {
        manuscriptCode: manuscriptCode.code,
        manuscriptLabel: manuscriptCode.label,

        reviewerCode:
          best.reviewerCode.jelCode.code,

        reviewerLabel:
          best.reviewerCode.jelCode.label,

        matchType: best.matchType,

        expertiseLevel:
          best.reviewerCode.expertiseLevel,

        verified:
          best.reviewerCode.verified,

        points: round2(best.points),

        maximumPoints: round2(
          maximumPerManuscriptCode,
        ),
      };
    },
  );

  return {
    score: round2(totalScore),

    coverage: round2(
      (coveredCodes / manuscriptCodes.length) * 100,
    ),

    exactMatches,
    subcategoryMatches,
    mainCategoryMatches,
    matches,
  };
}

function calculateHierarchyMatch(
  manuscriptCodeValue: string,
  reviewerCodeValue: string,
): {
  type: JelMatchType;
  weight: number;
} {
  const manuscriptCode =
    normalizeJelCode(manuscriptCodeValue);

  const reviewerCode =
    normalizeJelCode(reviewerCodeValue);

  if (
    !manuscriptCode ||
    !reviewerCode
  ) {
    return {
      type: "NONE",
      weight: 0,
    };
  }

  if (manuscriptCode === reviewerCode) {
    return {
      type: "EXACT",
      weight: 1,
    };
  }

  const manuscriptSubcategory =
    jelSubcategory(manuscriptCode);

  const reviewerSubcategory =
    jelSubcategory(reviewerCode);

  if (
    manuscriptSubcategory &&
    reviewerSubcategory &&
    manuscriptSubcategory ===
      reviewerSubcategory
  ) {
    return {
      type: "SUBCATEGORY",
      weight: 0.65,
    };
  }

  if (
    manuscriptCode.charAt(0) ===
    reviewerCode.charAt(0)
  ) {
    return {
      type: "MAIN_CATEGORY",
      weight: 0.3,
    };
  }

  return {
    type: "NONE",
    weight: 0,
  };
}

function jelSubcategory(code: string) {
  if (code.length >= 2) {
    return code.slice(0, 2);
  }

  return null;
}

function normalizeJelCode(code: string) {
  return code
    .trim()
    .toUpperCase()
    .replace(/\s+/g, "");
}

function expertiseMultiplier(
  level: ExpertiseLevel,
) {
  switch (level) {
    case "HIGH":
      return 1;

    case "MODERATE":
      return 0.85;

    case "WORKING_KNOWLEDGE":
      return 0.7;

    default:
      return 0;
  }
}

function calculateQualityScore(
  rating: unknown,
) {
  const value = numericValue(rating);

  if (value === null) {
    return 50;
  }

  return round2(
    clamp((value / 5) * 100, 0, 100),
  );
}

function calculateAvailabilityScore(
  currentActiveReviews: number,
  maximumActiveReviews: number,
) {
  if (maximumActiveReviews <= 0) {
    return 0;
  }

  const score =
    100 *
    (1 -
      currentActiveReviews /
        maximumActiveReviews);

  return round2(
    clamp(score, 0, 100),
  );
}

function calculateReliabilityScore(
  onTimeRate: unknown,
  acceptanceRate: unknown,
) {
  const onTime =
    normalizedPercentage(onTimeRate) ?? 50;

  const acceptance =
    normalizedPercentage(acceptanceRate) ?? 50;

  return round2(
    onTime * 0.7 +
      acceptance * 0.3,
  );
}

function normalizedPercentage(
  input: unknown,
) {
  const value = numericValue(input);

  if (value === null) {
    return null;
  }

  const normalized =
    value >= 0 && value <= 1
      ? value * 100
      : value;

  return clamp(normalized, 0, 100);
}

function numericValue(
  input: unknown,
): number | null {
  if (input === null || input === undefined) {
    return null;
  }

  const value =
    typeof input === "number"
      ? input
      : Number(String(input));

  return Number.isFinite(value)
    ? value
    : null;
}

function clamp(
  value: number,
  min: number,
  max: number,
) {
  return Math.min(
    Math.max(value, min),
    max,
  );
}

function round2(value: number) {
  return Math.round(
    (value + Number.EPSILON) * 100,
  ) / 100;
}