import { ForbiddenException } from "@nestjs/common";
import type { RequestUser } from "../../common/current-user.decorator";
import {
  assertSystemSettingsAccess,
  assertJournalSettingsAccess,
} from "./settings-access";

function makeUser(
  activeRoleKey: string,
  overrides: Partial<RequestUser> = {},
): RequestUser {
  return {
    sub: "test-user",
    email: "test@example.com",
    sessionId: "test-session",
    permissions: [],
    roleKeys: [activeRoleKey],
    activeRoleKey,
    activeJournalId: null,
    journalIds: [],
    ...overrides,
  };
}

describe("System Settings access", () => {
  it("allows the active System Administrator", () => {
    expect(() =>
      assertSystemSettingsAccess(makeUser("SYSTEM_ADMINISTRATOR")),
    ).not.toThrow();
  });

  it("rejects an active Author", () => {
    expect(() =>
      assertSystemSettingsAccess(makeUser("REGISTERED_USER")),
    ).toThrow(ForbiddenException);
  });

  it("rejects a Managing Editor", () => {
    expect(() =>
      assertSystemSettingsAccess(makeUser("MANAGING_EDITOR")),
    ).toThrow(ForbiddenException);
  });

  it("rejects an administrator working in the Author role", () => {
    const user = makeUser("REGISTERED_USER", {
      roleKeys: ["SYSTEM_ADMINISTRATOR", "REGISTERED_USER"],
    });

    expect(() => assertSystemSettingsAccess(user)).toThrow(
      ForbiddenException,
    );
  });
});

describe("Journal Settings access", () => {
  const journalId = "journal-a";

  it("allows System Administrator to manage journal settings", () => {
    expect(() =>
      assertJournalSettingsAccess(
        journalId,
        makeUser("SYSTEM_ADMINISTRATOR"),
        "manage",
      ),
    ).not.toThrow();
  });

  it.each(["MANAGING_EDITOR", "EDITOR_IN_CHIEF"])(
    "allows authorized %s to manage their journal",
    (role) => {
      const user = makeUser(role, {
        activeJournalId: journalId,
        journalIds: [journalId],
      });

      expect(() =>
        assertJournalSettingsAccess(journalId, user, "manage"),
      ).not.toThrow();
    },
  );

  it("allows Handling Editor to read their journal settings", () => {
    const user = makeUser("HANDLING_EDITOR", {
      activeJournalId: journalId,
      journalIds: [journalId],
    });

    expect(() =>
      assertJournalSettingsAccess(journalId, user, "read"),
    ).not.toThrow();
  });

  it("rejects Handling Editor from managing journal settings", () => {
    const user = makeUser("HANDLING_EDITOR", {
      activeJournalId: journalId,
      journalIds: [journalId],
    });

    expect(() =>
      assertJournalSettingsAccess(journalId, user, "manage"),
    ).toThrow(ForbiddenException);
  });

  it("rejects access to another journal", () => {
    const user = makeUser("MANAGING_EDITOR", {
      activeJournalId: "journal-b",
      journalIds: ["journal-b"],
    });

    expect(() =>
      assertJournalSettingsAccess(journalId, user, "manage"),
    ).toThrow(ForbiddenException);
  });

  it("rejects a journal not present in journalIds", () => {
    const user = makeUser("EDITOR_IN_CHIEF", {
      activeJournalId: journalId,
      journalIds: ["journal-b"],
    });

    expect(() =>
      assertJournalSettingsAccess(journalId, user, "manage"),
    ).toThrow(ForbiddenException);
  });

  it("rejects Author from managing journal settings", () => {
    const user = makeUser("REGISTERED_USER", {
      activeJournalId: journalId,
      journalIds: [journalId],
    });

    expect(() =>
      assertJournalSettingsAccess(journalId, user, "manage"),
    ).toThrow(ForbiddenException);
  });
});
