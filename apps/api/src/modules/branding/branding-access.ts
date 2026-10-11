import { ForbiddenException } from "@nestjs/common";
import type { RequestUser } from "../../common/current-user.decorator";

export function assertPlatformBrandingAccess(user: RequestUser): void {
  if (user.activeRoleKey !== "SYSTEM_ADMINISTRATOR") {
    throw new ForbiddenException(
      "Only the System Administrator can manage platform branding",
    );
  }
}

export function assertJournalBrandingAccess(
  journalId: string,
  user: RequestUser,
): void {
  if (user.activeRoleKey === "SYSTEM_ADMINISTRATOR") {
    return;
  }

  const allowedRoles = ["MANAGING_EDITOR", "EDITOR_IN_CHIEF"];

  if (
    user.activeRoleKey &&
    allowedRoles.includes(user.activeRoleKey) &&
    user.activeJournalId === journalId &&
    user.journalIds.includes(journalId)
  ) {
    return;
  }

  throw new ForbiddenException(
    "You do not have permission to manage branding for this journal",
  );
}
