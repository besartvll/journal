import { Controller, Get } from "@nestjs/common";
import { Public } from "../../common/public.decorator";
import { PrismaService } from "../../prisma/prisma.service";

@Controller("platform")
export class PlatformIdentityController {
  constructor(private readonly prisma: PrismaService) {}
  @Get("identity")
  @Public()
  async identity() {
    const records = await this.prisma.systemSetting.findMany({
      where: {
        key: { in: ["general.platformName", "general.institutionName"] },
        secret: false,
      },
      select: { key: true, value: true },
    });
    const values = new Map(records.map((record) => [record.key, record.value]));
    const name = (key: string, fallback: string) =>
      typeof values.get(key) === "string" && String(values.get(key)).trim()
        ? String(values.get(key)).trim().slice(0, 160)
        : fallback;
    return {
      platformName: name("general.platformName", "ILIRIAS Management System"),
      institutionName: name(
        "general.institutionName",
        "ILIRIAS Research Institute",
      ),
    };
  }
}
