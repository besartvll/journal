import { PERMISSIONS, ROLE_PERMISSION_MATRIX, ROLES } from "./permissions";

describe("role permission matrix", () => {
  it("defines every required default role", () => {
    expect(Object.keys(ROLE_PERMISSION_MATRIX).sort()).toEqual(
      [...ROLES].sort(),
    );
  });

  it("assigns administrators every known permission", () => {
    expect(new Set(ROLE_PERMISSION_MATRIX["System Administrator"])).toEqual(
      new Set(Object.values(PERMISSIONS)),
    );
  });

  it("keeps auditor permissions read-only", () => {
    const auditorPermissions = ROLE_PERMISSION_MATRIX["Read-only Auditor"];
    expect(auditorPermissions).toContain(PERMISSIONS.auditRead);
    expect(auditorPermissions).toContain(PERMISSIONS.reportsViewSensitive);
    expect(auditorPermissions).not.toContain(PERMISSIONS.usersUpdate);
    expect(auditorPermissions).not.toContain(PERMISSIONS.rolesUpdate);
    expect(auditorPermissions).not.toContain(PERMISSIONS.productionManage);
  });
});
