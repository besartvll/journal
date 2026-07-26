import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { PaginationDto } from "../../common/pagination.dto";

@Injectable()
export class RolesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(query: PaginationDto) {
    const skip = (query.page - 1) * query.pageSize;
    const where = {
      active: true,
      ...(query.search
        ? {
            OR: [
              { key: { contains: query.search, mode: "insensitive" as const } },
              {
                name: { contains: query.search, mode: "insensitive" as const },
              },
              {
                description: {
                  contains: query.search,
                  mode: "insensitive" as const,
                },
              },
            ],
          }
        : {}),
    };
    const [items, total] = await this.prisma.$transaction([
      this.prisma.role.findMany({
        where,
        skip,
        take: query.pageSize,
        orderBy: { name: "asc" },
        include: {
          permissions: {
            include: { permission: true },
            orderBy: { permission: { key: "asc" } },
          },
          users: { where: { active: true }, select: { userId: true } },
        },
      }),
      this.prisma.role.count({ where }),
    ]);
    return {
      items: items.map((role) => ({
        id: role.id,
        key: role.key,
        name: role.name,
        description: role.description,
        systemRole: role.systemRole,
        active: role.active,
        userCount: role.users.length,
        permissions: role.permissions.map((entry) => entry.permission.key),
      })),
      total,
      page: query.page,
      pageSize: query.pageSize,
    };
  }
}
