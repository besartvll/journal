import { PERMISSIONS, ROLE_KEYS } from "@jms/shared";
import {
  findRouteMetadata,
  hasAnyPermission,
  isWorkspaceRedirectAllowed,
  NAVIGATION,
} from "./workspaces";

describe("workspace route and navigation metadata", () => {
  it.each([
    ["/admin/dashboard", ROLE_KEYS.systemAdministrator],
    ["/editor/dashboard", ROLE_KEYS.editorInChief],
    ["/handling-editor/dashboard", ROLE_KEYS.handlingEditor],
    ["/reviewer/dashboard", ROLE_KEYS.reviewer],
    ["/dashboard", ROLE_KEYS.author],
    ["/production/dashboard", ROLE_KEYS.productionEditor],
    ["/audit/dashboard", ROLE_KEYS.readOnlyAuditor],
  ])("protects %s for its workspace", (pathname, roleKey) => {
    expect(findRouteMetadata(pathname)?.workspace).toContain(roleKey);
  });

  it("does not expose author submission in the reviewer workspace", () => {
    const submission = NAVIGATION.find(
      (item) => item.route === "/manuscripts/new",
    );
    expect(submission?.workspaces).toEqual([
      ROLE_KEYS.registeredUser,
      ROLE_KEYS.author,
    ]);
    expect(
      hasAnyPermission(
        [PERMISSIONS.reviewsSubmit],
        submission!.requiredPermission,
      ),
    ).toBe(false);
  });

  it("supports any-of permissions for shared routes", () => {
    expect(
      hasAnyPermission(
        [PERMISSIONS.manuscriptsReadAssigned],
        [PERMISSIONS.manuscriptsReadOwn, PERMISSIONS.manuscriptsReadAssigned],
      ),
    ).toBe(true);
  });

  it("accepts return URLs only inside the active workspace", () => {
    expect(
      isWorkspaceRedirectAllowed("/dashboard", ROLE_KEYS.author, [
        PERMISSIONS.dashboardAuthor,
      ]),
    ).toBe(true);
    expect(
      isWorkspaceRedirectAllowed("/admin/dashboard", ROLE_KEYS.author, [
        PERMISSIONS.dashboardAuthor,
      ]),
    ).toBe(false);
  });
});
