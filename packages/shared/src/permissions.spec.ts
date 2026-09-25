import {
  getDefaultWorkspaceRoute,
  PERMISSIONS,
  ROLE_DEFINITIONS,
  ROLE_KEYS,
  ROLE_PERMISSION_MATRIX,
} from "./permissions";

describe("role permission matrix", () => {
  it("defines every required default role", () => {
    expect(Object.keys(ROLE_PERMISSION_MATRIX).sort()).toEqual(
      Object.keys(ROLE_DEFINITIONS).sort(),
    );
  });

  it("keeps system administrators out of editorial actions", () => {
    const administratorPermissions =
      ROLE_PERMISSION_MATRIX.SYSTEM_ADMINISTRATOR;
    expect(administratorPermissions).toContain(PERMISSIONS.usersAssignRoles);
    expect(administratorPermissions).toContain(PERMISSIONS.settingsManage);
    expect(administratorPermissions).toContain(PERMISSIONS.auditRead);
    expect(administratorPermissions).not.toContain(
      PERMISSIONS.manuscriptsScreen,
    );
    expect(administratorPermissions).not.toContain(PERMISSIONS.reviewersInvite);
    expect(administratorPermissions).not.toContain(
      PERMISSIONS.decisionsApprove,
    );
  });

  it("keeps auditor permissions read-only", () => {
    const auditorPermissions = ROLE_PERMISSION_MATRIX.READ_ONLY_AUDITOR;
    expect(auditorPermissions).toContain(PERMISSIONS.auditRead);
    expect(auditorPermissions).toContain(PERMISSIONS.reportsViewSensitive);
    expect(auditorPermissions).not.toContain(PERMISSIONS.usersUpdate);
    expect(auditorPermissions).not.toContain(PERMISSIONS.rolesUpdate);
    expect(auditorPermissions).not.toContain(PERMISSIONS.productionManage);
  });

  it("restricts final publication to editorial leadership", () => {
    expect(
      ROLE_PERMISSION_MATRIX[ROLE_KEYS.productionEditor],
    ).not.toContain(PERMISSIONS.publicationManage);

    expect(
      ROLE_PERMISSION_MATRIX[ROLE_KEYS.managingEditor],
    ).toContain(PERMISSIONS.publicationManage);

    expect(
      ROLE_PERMISSION_MATRIX[ROLE_KEYS.editorInChief],
    ).toContain(PERMISSIONS.publicationManage);
  });
  it.each([
    [ROLE_KEYS.systemAdministrator, "/admin/dashboard"],
    [ROLE_KEYS.editorInChief, "/editor/dashboard"],
    [ROLE_KEYS.managingEditor, "/editor/dashboard"],
    [ROLE_KEYS.handlingEditor, "/handling-editor/dashboard"],
    [ROLE_KEYS.reviewer, "/reviewer/dashboard"],
    [ROLE_KEYS.author, "/dashboard"],
    [ROLE_KEYS.productionEditor, "/production/dashboard"],
    [ROLE_KEYS.readOnlyAuditor, "/audit/dashboard"],
  ])("maps %s to its workspace", (key, route) => {
    expect(
      getDefaultWorkspaceRoute({
        roles: [{ key, name: key, active: true, primary: true }],
      }),
    ).toBe(route);
  });

  it("ignores inactive and unknown role assignments", () => {
    expect(
      getDefaultWorkspaceRoute({
        activeRoleKey: ROLE_KEYS.author,
        roles: [
          {
            key: ROLE_KEYS.author,
            name: "Author",
            active: false,
            primary: true,
          },
          {
            key: "SPOOFED_ROLE",
            name: "Spoofed",
            active: true,
            primary: false,
          },
        ],
      }),
    ).toBe("/access-pending");
  });
});

