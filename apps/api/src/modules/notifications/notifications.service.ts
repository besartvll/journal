import { Injectable, NotFoundException } from "@nestjs/common";
import { PrismaService } from "../../prisma/prisma.service";
import type { RequestUser } from "../../common/current-user.decorator";

@Injectable()
export class NotificationsService {
  constructor(private readonly prisma: PrismaService) {}

  async list(user: RequestUser) {
    const [items, unread] = await this.prisma.$transaction([
      this.prisma.notification.findMany({
        where: { userId: user.sub },
        orderBy: { createdAt: "desc" },
        take: 100,
      }),
      this.prisma.notification.count({
        where: { userId: user.sub, readAt: null },
      }),
    ]);
    return { items, unread };
  }

  async markRead(id: string, user: RequestUser) {
    const notification = await this.prisma.notification.findFirst({
      where: { id, userId: user.sub },
    });
    if (!notification) throw new NotFoundException("Notification not found");
    return this.prisma.notification.update({
      where: { id },
      data: { readAt: notification.readAt ?? new Date() },
    });
  }
}
