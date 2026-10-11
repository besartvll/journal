import { ForbiddenException } from "@nestjs/common";
import type { RequestUser } from "../../common/current-user.decorator";
import { SettingsController } from "./settings.controller";

function makeUser(activeRoleKey: string): RequestUser {
  return {
    sub: "test-user",
    email: "test@example.com",
    sessionId: "test-session",
    permissions: ["settings.manage"],
    roleKeys: [activeRoleKey],
    activeRoleKey,
    activeJournalId: null,
    journalIds: [],
  };
}

describe("SettingsController system settings", () => {
  function setup() {
    const prisma = {
      systemSetting: {
        findMany: jest.fn().mockResolvedValue([
          {
            key: "general.platformName",
            value: { name: "ILIRIAS-MS" },
            updatedAt: new Date("2026-10-01"),
          },
        ]),
      },
    };

    const controller = new SettingsController(prisma as never);

    return { prisma, controller };
  }

  it("allows System Administrator to read system settings", async () => {
    const { prisma, controller } = setup();

    await expect(
      controller.system(makeUser("SYSTEM_ADMINISTRATOR")),
    ).resolves.toEqual([
      expect.objectContaining({
        key: "general.platformName",
      }),
    ]);

    expect(prisma.systemSetting.findMany).toHaveBeenCalledTimes(1);
  });

  it("excludes secret and branding settings", async () => {
    const { prisma, controller } = setup();

    await controller.system(makeUser("SYSTEM_ADMINISTRATOR"));

    expect(prisma.systemSetting.findMany).toHaveBeenCalledWith({
      where: {
        secret: false,
        NOT: {
          key: { startsWith: "branding." },
        },
      },
      select: {
        key: true,
        value: true,
        updatedAt: true,
      },
      orderBy: { key: "asc" },
    });
  });

  it("rejects Author before querying the database", () => {
    const { prisma, controller } = setup();

    expect(() =>
      controller.system(makeUser("REGISTERED_USER")),
    ).toThrow(ForbiddenException);

    expect(prisma.systemSetting.findMany).not.toHaveBeenCalled();
  });

  it("rejects an administrator using the Author role", () => {
    const { prisma, controller } = setup();

    const user = {
      ...makeUser("REGISTERED_USER"),
      roleKeys: ["SYSTEM_ADMINISTRATOR", "REGISTERED_USER"],
    };

    expect(() => controller.system(user)).toThrow(
      ForbiddenException,
    );

    expect(prisma.systemSetting.findMany).not.toHaveBeenCalled();
  });
});
