import { BadRequestException, ForbiddenException } from "@nestjs/common";
import type { RequestUser } from "../../common/current-user.decorator";
import { SettingsController } from "./settings.controller";
import type { GeneralSettingsDto } from "./general-settings.dto";

function makeUser(role: string): RequestUser {
  return {
    sub: "test-user",
    email: "test@example.com",
    sessionId: "test-session",
    permissions: ["settings.manage"],
    roleKeys: [role],
    activeRoleKey: role,
    activeJournalId: null,
    journalIds: [],
  };
}

const dto: GeneralSettingsDto = {
  platformName: " ILIRIAS-MS ",
  institutionName: " ILIRIAS Research Institute ",
  contactEmail: " contact@ilirias.com ",
  timezone: "Europe/Pristina",
};

describe("General Settings update", () => {
  function setup(secret = false) {
    const tx = {
      systemSetting: {
        findMany: jest.fn().mockResolvedValue(
          secret
            ? [{ key: "general.platformName", secret: true }]
            : [],
        ),
        upsert: jest.fn().mockImplementation(({ where, create }) =>
          Promise.resolve({
            key: where.key,
            value: create.value,
            updatedAt: new Date("2026-10-01"),
          }),
        ),
      },
    };

    const prisma = {
      $transaction: jest.fn(async (callback) => callback(tx)),
    };

    const controller = new SettingsController(prisma as never);
    return { controller, prisma, tx };
  }

  it("saves exactly four approved general settings", async () => {
    const { controller, prisma, tx } = setup();

    const result = await controller.updateGeneralSettings(
      dto,
      makeUser("SYSTEM_ADMINISTRATOR"),
    );

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(tx.systemSetting.upsert).toHaveBeenCalledTimes(4);
    expect(result).toHaveLength(4);

    const expected = [
      ["general.platformName", "ILIRIAS-MS"],
      ["general.institutionName", "ILIRIAS Research Institute"],
      ["general.contactEmail", "contact@ilirias.com"],
      ["general.timezone", "Europe/Pristina"],
    ];

    for (const [key, value] of expected) {
      expect(tx.systemSetting.upsert).toHaveBeenCalledWith({
        where: { key },
        update: { value },
        create: { key, value, secret: false },
        select: {
          key: true,
          value: true,
          updatedAt: true,
        },
      });
    }
  });

  it("checks existing settings for secret values", async () => {
    const { controller, tx } = setup();

    await controller.updateGeneralSettings(
      dto,
      makeUser("SYSTEM_ADMINISTRATOR"),
    );

    expect(tx.systemSetting.findMany).toHaveBeenCalledWith({
      where: {
        key: {
          in: [
            "general.platformName",
            "general.institutionName",
            "general.contactEmail",
            "general.timezone",
          ],
        },
      },
      select: { key: true, secret: true },
    });
  });

  it("rejects secret configurations without writing", async () => {
    const { controller, tx } = setup(true);

    await expect(
      controller.updateGeneralSettings(
        dto,
        makeUser("SYSTEM_ADMINISTRATOR"),
      ),
    ).rejects.toThrow(BadRequestException);

    expect(tx.systemSetting.upsert).not.toHaveBeenCalled();
  });

  it("rejects an Author before starting a transaction", async () => {
    const { controller, prisma } = setup();

    await expect(
      controller.updateGeneralSettings(
        dto,
        makeUser("REGISTERED_USER"),
      ),
    ).rejects.toThrow(ForbiddenException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it("rejects an administrator using the Author role", async () => {
    const { controller, prisma } = setup();
    const user = makeUser("REGISTERED_USER");
    user.roleKeys = ["SYSTEM_ADMINISTRATOR", "REGISTERED_USER"];

    await expect(
      controller.updateGeneralSettings(dto, user),
    ).rejects.toThrow(ForbiddenException);

    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});
