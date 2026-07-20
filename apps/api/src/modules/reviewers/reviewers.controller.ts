import { Controller, Get, Query } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { IsOptional, IsString } from "class-validator";
import { PERMISSIONS } from "@jms/shared";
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
}

@ApiBearerAuth()
@ApiTags("reviewers")
@Controller("reviewers")
export class ReviewersController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  @Permissions(PERMISSIONS.reviewersManage, PERMISSIONS.reviewersInvite)
  search(@Query() query: ReviewerSearchDto) {
    return this.prisma.reviewer.findMany({
      where: {
        active: true,
        blacklisted: false,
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
      },
      orderBy: [{ currentActiveReviews: "asc" }, { onTimeReviewRate: "desc" }],
    });
  }
}
