import { PERMISSIONS, ROLE_KEYS, type RoleKey } from "@jms/shared";

export type WorkspaceRoute = {
  route: string;
  workspace: RoleKey[];
  requiredPermission: string | readonly string[];
  pageTitle: string;
  navigationGroup: string;
  breadcrumb: string;
};

export const WORKSPACE_ROUTES: WorkspaceRoute[] = [
  route(
    "/admin/dashboard",
    [ROLE_KEYS.systemAdministrator],
    PERMISSIONS.dashboardAdmin,
    "System administrator dashboard",
    "Administration",
    "Dashboard",
  ),
  route(
    "/admin/journals",
    [ROLE_KEYS.systemAdministrator],
    PERMISSIONS.journalsUpdate,
    "Journals",
    "Administration",
    "Journals",
  ),
  route(
    "/admin/users",
    [ROLE_KEYS.systemAdministrator],
    PERMISSIONS.usersView,
    "Users",
    "Administration",
    "Users",
  ),
  route(
    "/admin/roles",
    [ROLE_KEYS.systemAdministrator],
    PERMISSIONS.rolesView,
    "Roles",
    "Administration",
    "Roles",
  ),
  route(
    "/admin/audit-log",
    [ROLE_KEYS.systemAdministrator, ROLE_KEYS.readOnlyAuditor],
    PERMISSIONS.auditRead,
    "Audit log",
    "Administration",
    "Audit",
  ),

  route(
    "/admin/settings",
    [ROLE_KEYS.systemAdministrator],
    PERMISSIONS.settingsManage,
    "System Settings",
    "Administration",
    "System Settings",
  ),
  route(
    "/editor/dashboard",
    [ROLE_KEYS.editorInChief, ROLE_KEYS.managingEditor],
    PERMISSIONS.dashboardEditorial,
    "Editorial dashboard",
    "Editorial",
    "Dashboard",
  ),
  route(
    "/editor/submissions",
    [ROLE_KEYS.editorInChief, ROLE_KEYS.managingEditor],
    PERMISSIONS.manuscriptsReadAll,
    "Submission queue",
    "Editorial",
    "Submissions",
  ),
  route(
    "/editor/publication",
    [ROLE_KEYS.editorInChief, ROLE_KEYS.managingEditor],
    PERMISSIONS.publicationManage,
    "Publication",
    "Editorial",
    "Publication",
  ),

  route(
    "/editor/reviewer-applications",
    [ROLE_KEYS.editorInChief, ROLE_KEYS.managingEditor],
    PERMISSIONS.reviewersManage,
    "Reviewer applications",
    "Editorial",
    "Reviewer applications",
  ),

  route(
    "/handling-editor/dashboard",
    [ROLE_KEYS.handlingEditor],
    PERMISSIONS.dashboardHandlingEditor,
    "Handling editor dashboard",
    "Editorial",
    "Dashboard",
  ),
  route(
    "/handling-editor/manuscripts",
    [ROLE_KEYS.handlingEditor],
    PERMISSIONS.manuscriptsReadAssigned,
    "Assigned manuscripts",
    "Editorial",
    "Assignments",
  ),

  route(
    "/reviewer/dashboard",
    [ROLE_KEYS.reviewer],
    PERMISSIONS.dashboardReviewer,
    "Reviewer dashboard",
    "Review",
    "Dashboard",
  ),
  route(
    "/reviewer/assignments",
    [ROLE_KEYS.reviewer],
    PERMISSIONS.reviewsRead,
    "Reviewer assignments",
    "Review",
    "Assignments",
  ),

  route(
    "/dashboard",
    [ROLE_KEYS.registeredUser, ROLE_KEYS.author],
    [PERMISSIONS.dashboardRegisteredUser, PERMISSIONS.dashboardAuthor],
    "User dashboard",
    "My workspace",
    "Dashboard",
  ),

  route(
    "/profile",
    [
      ROLE_KEYS.registeredUser,
      ROLE_KEYS.systemAdministrator,
      ROLE_KEYS.editorInChief,
      ROLE_KEYS.managingEditor,
      ROLE_KEYS.handlingEditor,
      ROLE_KEYS.reviewer,
      ROLE_KEYS.author,
      ROLE_KEYS.productionEditor,
      ROLE_KEYS.readOnlyAuditor,
    ],
    PERMISSIONS.authLogin,
    "My profile",
    "My workspace",
    "Profile",
  ),
  route(
    "/reviewer/apply",
    [ROLE_KEYS.registeredUser, ROLE_KEYS.author],
    [
      PERMISSIONS.reviewerApplicationsReadOwn,
      PERMISSIONS.reviewerApplicationsCreate,
    ],
    "Reviewer application",
    "My workspace",
    "Apply as reviewer",
  ),

  route(
    "/production/dashboard",
    [ROLE_KEYS.productionEditor],
    PERMISSIONS.dashboardProduction,
    "Production dashboard",
    "Production",
    "Dashboard",
  ),

  route(
    "/audit/dashboard",
    [ROLE_KEYS.readOnlyAuditor],
    PERMISSIONS.dashboardAudit,
    "Read-only audit dashboard",
    "Audit",
    "Dashboard",
  ),

  route(
    "/manuscripts",
    [
      ROLE_KEYS.registeredUser,
      ROLE_KEYS.editorInChief,
      ROLE_KEYS.managingEditor,
      ROLE_KEYS.handlingEditor,
      ROLE_KEYS.reviewer,
      ROLE_KEYS.author,
      ROLE_KEYS.productionEditor,
      ROLE_KEYS.readOnlyAuditor,
    ],
    [
      PERMISSIONS.manuscriptsReadOwn,
      PERMISSIONS.manuscriptsReadAssigned,
      PERMISSIONS.manuscriptsReadAll,
      PERMISSIONS.productionView,
    ],
    "Manuscripts",
    "Manuscripts",
    "Register",
  ),

  route(
    "/manuscripts/new",
    [ROLE_KEYS.registeredUser, ROLE_KEYS.author],
    PERMISSIONS.manuscriptsCreate,
    "Submit manuscript",
    "Manuscripts",
    "New submission",
  ),

  route(
    "/editor/review-schedule",
    [
      ROLE_KEYS.editorInChief,
      ROLE_KEYS.managingEditor,
      ROLE_KEYS.handlingEditor,
    ],
    [PERMISSIONS.reviewsViewAssigned, PERMISSIONS.reviewersInvite],
    "Review schedule",
    "Editorial",
    "Schedule",
  ),

  route(
    "/editor/communications",
    [
      ROLE_KEYS.editorInChief,
      ROLE_KEYS.managingEditor,
      ROLE_KEYS.handlingEditor,
    ],
    PERMISSIONS.communicationsView,
    "Communications",
    "Editorial",
    "Communications",
  ),
  route(
    "/editor/journals",
    [ROLE_KEYS.editorInChief, ROLE_KEYS.managingEditor],
    PERMISSIONS.journalsManage,
    "Journal Administration",
    "Editorial",
    "Journal Administration",
  ),
];

export type NavigationConfig = {
  id: string;
  label: string;
  route: string;
  icon:
    | "dashboard"
    | "profile"
    | "journals"
    | "manuscripts"
    | "submit"
    | "schedule"
    | "communications"
    | "users"
    | "roles"
    | "settings"
    | "audit";
  group: string;
  order: number;
  requiredPermission: string | readonly string[];
  workspaces: RoleKey[];
  activeMatch: "exact" | "prefix";
};

export const NAVIGATION: NavigationConfig[] = WORKSPACE_ROUTES
  .filter((entry) => entry.route !== "/profile")
  .map(
  (entry, index) => ({
    id: entry.route.replaceAll("/", "-").replace(/^-/, "") || "home",
    label: navLabel(entry.route, entry.pageTitle),
    route: entry.route,
    icon: navIcon(entry.route),
    group: entry.navigationGroup,
    order: index + 1,
    requiredPermission: entry.requiredPermission,
    workspaces: entry.workspace,
    activeMatch: entry.route.endsWith("/dashboard") ? "exact" : "prefix",
  }),
);

export function findRouteMetadata(pathname: string) {
  return [...WORKSPACE_ROUTES]
    .sort((left, right) => right.route.length - left.route.length)
    .find(
      (entry) =>
        pathname === entry.route ||
        (!entry.route.endsWith("/dashboard") &&
          pathname.startsWith(`${entry.route}/`)),
    );
}

export function hasAnyPermission(
  permissions: readonly string[],
  required: string | readonly string[],
) {
  const entries = Array.isArray(required) ? required : [required];
  return entries.some((permission) => permissions.includes(permission));
}

export function isWorkspaceRedirectAllowed(
  requested: string | null,
  activeRoleKey: string | null,
  permissions: readonly string[],
) {
  if (
    !requested ||
    !requested.startsWith("/") ||
    requested.startsWith("//") ||
    requested === "/" ||
    !activeRoleKey
  ) {
    return false;
  }

  const pathname = requested.split(/[?#]/, 1)[0];
  const metadata = findRouteMetadata(pathname);

  return Boolean(
    metadata &&
    metadata.workspace.includes(activeRoleKey as RoleKey) &&
    hasAnyPermission(permissions, metadata.requiredPermission),
  );
}

function route(
  routePath: string,
  workspace: RoleKey[],
  requiredPermission: string | readonly string[],
  pageTitle: string,
  navigationGroup: string,
  breadcrumb: string,
): WorkspaceRoute {
  return {
    route: routePath,
    workspace,
    requiredPermission,
    pageTitle,
    navigationGroup,
    breadcrumb,
  };
}

function navLabel(routePath: string, title: string) {
  if (routePath === "/profile") return "Profile";
  if (routePath.endsWith("/dashboard")) return "Dashboard";
  if (routePath === "/manuscripts/new") return "Submit";
  if (routePath === "/reviewer/apply") return "Apply for reviewer";

  return title;
}

function navIcon(routePath: string): NavigationConfig["icon"] {
  if (routePath === "/profile") return "profile";
  if (routePath.endsWith("/dashboard")) return "dashboard";
  if (routePath === "/admin/journals" || routePath === "/editor/journals")
    return "journals";
  if (routePath === "/manuscripts") return "manuscripts";
  if (routePath.includes("submissions") || routePath.includes("manuscripts")) {
    return "manuscripts";
  }
  if (routePath.includes("assignments")) return "schedule";
  if (routePath === "/manuscripts/new") return "submit";
  if (routePath.includes("review-schedule")) return "schedule";
  if (routePath.includes("communications")) return "communications";
  if (routePath.includes("/users")) return "users";
  if (routePath.includes("/roles")) return "roles";
  if (routePath.includes("/settings")) return "settings";

  return "audit";
}
