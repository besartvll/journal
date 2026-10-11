import { ForbiddenException } from "@nestjs/common";
import type { RequestUser } from "../../common/current-user.decorator";
import { BrandingService } from "./branding.service";

function makeUser(
  role: string,
  overrides: Partial<RequestUser> = {},
): RequestUser {
  return {
    sub: "test-user",
    email: "test@example.org",
    sessionId: "test-session",
    permissions: ["settings.manage"],
    roleKeys: [role],
    activeRoleKey: role,
    activeJournalId: null,
    journalIds: [],
    ...overrides,
  };
}

describe("Branding draft access", () => {
  function setup(value: unknown = { colors: {} }) {
    const prisma = {
      systemSetting: {
        findUnique: jest.fn().mockResolvedValue({ value }),
      },
      journalSetting: {
        findUnique: jest.fn().mockResolvedValue({ value }),
      },
    };

    const service = new BrandingService(prisma as never);

    return { service, prisma };
  }

  it("allows System Administrator to read platform draft", async () => {
    const { service, prisma } = setup();

    await expect(
      service.getPlatformDraft(makeUser("SYSTEM_ADMINISTRATOR")),
    ).resolves.toEqual({ colors: {} });

    expect(prisma.systemSetting.findUnique).toHaveBeenCalledWith({
      where: { key: "branding.draft" },
    });
  });

  it("rejects Author before querying platform draft", async () => {
    const { service, prisma } = setup();

    await expect(
      service.getPlatformDraft(makeUser("REGISTERED_USER")),
    ).rejects.toThrow(ForbiddenException);

    expect(prisma.systemSetting.findUnique).not.toHaveBeenCalled();
  });

  it("rejects administrator working in Author role", async () => {
    const { service, prisma } = setup();

    const user = makeUser("REGISTERED_USER", {
      roleKeys: ["SYSTEM_ADMINISTRATOR", "REGISTERED_USER"],
    });

    await expect(service.getPlatformDraft(user)).rejects.toThrow(
      ForbiddenException,
    );

    expect(prisma.systemSetting.findUnique).not.toHaveBeenCalled();
  });

  it.each(["MANAGING_EDITOR", "EDITOR_IN_CHIEF"])(
    "allows authorized %s to read own journal draft",
    async (role) => {
      const { service, prisma } = setup();

      const user = makeUser(role, {
        activeJournalId: "journal-a",
        journalIds: ["journal-a"],
      });

      await expect(
        service.getJournalDraft("journal-a", user),
      ).resolves.toEqual({ colors: {} });

      expect(prisma.journalSetting.findUnique).toHaveBeenCalledWith({
        where: {
          journalId_key: {
            journalId: "journal-a",
            key: "branding.draft",
          },
        },
      });
    },
  );

  it("rejects journal draft access across journals", async () => {
    const { service, prisma } = setup();

    const user = makeUser("MANAGING_EDITOR", {
      activeJournalId: "journal-b",
      journalIds: ["journal-b"],
    });

    await expect(
      service.getJournalDraft("journal-a", user),
    ).rejects.toThrow(ForbiddenException);

    expect(prisma.journalSetting.findUnique).not.toHaveBeenCalled();
  });

  it("rejects Handling Editor from reading draft", async () => {
    const { service, prisma } = setup();

    const user = makeUser("HANDLING_EDITOR", {
      activeJournalId: "journal-a",
      journalIds: ["journal-a"],
    });

    await expect(
      service.getJournalDraft("journal-a", user),
    ).rejects.toThrow(ForbiddenException);

    expect(prisma.journalSetting.findUnique).not.toHaveBeenCalled();
  });

  it("returns null when platform draft does not exist", async () => {
    const { service, prisma } = setup();

    prisma.systemSetting.findUnique.mockResolvedValueOnce(null);

    await expect(
      service.getPlatformDraft(makeUser("SYSTEM_ADMINISTRATOR")),
    ).resolves.toBeNull();
  });

  it("returns null when journal draft does not exist", async () => {
    const { service, prisma } = setup();

    prisma.journalSetting.findUnique.mockResolvedValueOnce(null);

    await expect(
      service.getJournalDraft(
        "journal-a",
        makeUser("MANAGING_EDITOR", {
          activeJournalId: "journal-a",
          journalIds: ["journal-a"],
        }),
      ),
    ).resolves.toBeNull();
  });
});
