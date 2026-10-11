import { ForbiddenException } from "@nestjs/common";
import type { RequestUser } from "../../common/current-user.decorator";

export function assertSystemSettingsAccess(user: RequestUser): void {
  if (user.activeRoleKey !== "SYSTEM_ADMINISTRATOR") {
    throw new ForbiddenException(
      "Only the System Administrator can access system settings",
    );
  }
}

export function assertJournalSettingsAccess(
  journalId: string,
  user: RequestUser,
  mode: "read" | "manage",
): void {
  if (user.activeRoleKey === "SYSTEM_ADMINISTRATOR") {
    return;
  }

  const allowedRoles =
    mode === "manage"
      ? ["MANAGING_EDITOR", "EDITOR_IN_CHIEF"]
      : ["MANAGING_EDITOR", "EDITOR_IN_CHIEF", "HANDLING_EDITOR"];

  if (
    user.activeRoleKey &&
    allowedRoles.includes(user.activeRoleKey) &&
    user.activeJournalId === journalId &&
    user.journalIds.includes(journalId)
  ) {
    return;
  }

  throw new ForbiddenException(
    "You do not have permission to access settings for this journal",
  );
}
