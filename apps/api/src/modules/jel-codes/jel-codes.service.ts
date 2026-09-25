import { Injectable } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import { JelCodeQueryDto } from "./dto";

@Injectable()
export class JelCodesService {
  constructor(private readonly prisma: PrismaService) {}

  list(query: JelCodeQueryDto) {
    const search = query.q?.trim();
    const parentCode = query.parentCode?.trim().toUpperCase();
    return this.prisma.jelCode.findMany({
      where: {
        level: query.level,
        parentCode,
        ...(search
          ? {
              OR: [
                { code: { contains: search, mode: "insensitive" as const } },
                { label: { contains: search, mode: "insensitive" as const } },
              ],
            }
          : {}),
      },
      select: {
        id: true,
        code: true,
        label: true,
        level: true,
        parentCode: true,
      },
      orderBy: { code: "asc" },
    });
  }
}

