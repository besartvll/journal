import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { PaginationDto } from "../../common/pagination.dto";

@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: PaginationDto) {
    const skip = (query.page - 1) * query.pageSize;
    const where = query.search
      ? {
          OR: [
            { email: { contains: query.search, mode: "insensitive" as const } },
            {
              fullName: {
                contains: query.search,
                mode: "insensitive" as const,
              },
            },
            {
              institution: {
                contains: query.search,
                mode: "insensitive" as const,
              },
            },
          ],
        }
      : {};
    const [items, total] = await this.prisma.$transaction([
      this.prisma.user.findMany({
        where,
        skip,
        take: query.pageSize,
        orderBy: { fullName: "asc" },
        select: {
          id: true,
          email: true,
          firstName: true,
          lastName: true,
          fullName: true,
          institution: true,
          country: true,
          active: true,
          emailVerifiedAt: true,
          lastLoginAt: true,
          createdAt: true,
          updatedAt: true,
          roles: {
            where: { active: true, role: { active: true } },
            select: {
              journalId: true,
              active: true,
              primary: true,
              role: {
                select: {
                  id: true,
                  key: true,
                  name: true,
                  active: true,
                  systemRole: true,
                },
              },
            },
          },
        },
      }),
      this.prisma.user.count({ where }),
    ]);
    return { items, total, page: query.page, pageSize: query.pageSize };
  }
}
