export const ROLE_KEYS = {
  systemAdministrator: "SYSTEM_ADMINISTRATOR",
  registeredUser: "REGISTERED_USER",
  editorInChief: "EDITOR_IN_CHIEF",
  managingEditor: "MANAGING_EDITOR",
  handlingEditor: "HANDLING_EDITOR",
  reviewer: "REVIEWER",
  author: "AUTHOR",
  productionEditor: "PRODUCTION_EDITOR",
  readOnlyAuditor: "READ_ONLY_AUDITOR",
} as const;

export type RoleKey = (typeof ROLE_KEYS)[keyof typeof ROLE_KEYS];

export const PERMISSIONS = {
  authLogin: "auth.login",
  authLogout: "auth.logout",
  authManageSessions: "auth.manage_sessions",
  dashboardAdmin: "dashboard.admin",
  dashboardRegisteredUser: "dashboard.registered_user",
  dashboardEditorial: "dashboard.editorial",
  dashboardHandlingEditor: "dashboard.handling_editor",
  dashboardReviewer: "dashboard.reviewer",
  dashboardAuthor: "dashboard.author",
  dashboardProduction: "dashboard.production",
  dashboardAudit: "dashboard.audit",
  usersView: "users.view",
  usersCreate: "users.create",
  usersUpdate: "users.update",
  usersDeactivate: "users.deactivate",
  usersAssignRoles: "users.assign_roles",
  usersManage: "users.view",
  rolesView: "roles.view",
  rolesCreate: "roles.create",
  rolesUpdate: "roles.update",
  rolesDelete: "roles.delete",
  rolesAssignPermissions: "roles.assign_permissions",
  rolesManage: "roles.view",
  journalsView: "journals.view",
  journalsManage: "journals.manage_settings",
  journalsCreate: "journals.create",
  journalsUpdate: "journals.update",
  journalsActivate: "journals.activate",
  journalsDeactivate: "journals.deactivate",
  journalsManageStaff: "journals.manage_staff",
  manuscriptsCreate: "manuscripts.create",
  manuscriptsReadOwn: "manuscripts.view_own",
  manuscriptsReadAssigned: "manuscripts.view_assigned",
  manuscriptsReadAll: "manuscripts.view_all",
  manuscriptsUpdateMetadata: "manuscripts.update_draft",
  manuscriptsSubmit: "manuscripts.submit",
  manuscriptsScreen: "manuscripts.screen",
  manuscriptsAssignEditor: "manuscripts.assign_editor",
  manuscriptsWithdraw: "manuscripts.withdraw",
  manuscriptsArchive: "manuscripts.archive",
  authorsView: "authors.view",
  authorsManageOwn: "authors.manage_own",
  authorsManageAll: "authors.manage_all",
  reviewersView: "reviewers.view",
  reviewersManage: "reviewers.update",
  reviewersCreate: "reviewers.create",
  reviewersMatch: "reviewers.match",
  reviewersInvite: "reviewers.assign",
  reviewersBlacklist: "reviewers.blacklist",
  reviewerApplicationsCreate: "reviewer_applications.create",
  reviewerApplicationsReadOwn: "reviewer_applications.view_own",
  reviewerApplicationsUpdateOwn: "reviewer_applications.update_own",
  reviewerApplicationsSubmit: "reviewer_applications.submit",
  reviewsViewAssigned: "reviews.view_assigned",
  reviewsSubmit: "reviews.submit",
  reviewsViewAuthorComments: "reviews.view_author_comments",
  reviewsViewConfidentialComments: "reviews.view_confidential_comments",
  reviewsReopen: "reviews.reopen",
  reviewsManageForms: "reviews.manage_forms",
  reviewsRead: "reviews.view_assigned",
  decisionsRecommend: "decisions.recommend",
  decisionsCreate: "decisions.create",
  decisionsApprove: "decisions.approve",
  decisionsSend: "decisions.send",
  decisionsView: "decisions.view",
  revisionsRequest: "revisions.request",
  revisionsSubmit: "revisions.submit",
  revisionsView: "revisions.view",
  revisionsManage: "revisions.manage",
  communicationsView: "communications.view",
  communicationsCreate: "communications.create",
  communicationsSend: "communications.send",
  communicationsViewDeliveryStatus: "communications.view_delivery_status",
  productionView: "production.view",
  productionManage: "production.manage",
  publicationManage: "publication.manage",
  issuesPublish: "issues.publish",
  issuesSchedulePublication: "issues.schedule_publication",
  reportsRead: "reports.view_operational",
  reportsViewOperational: "reports.view_operational",
  reportsViewEditorial: "reports.view_editorial",
  reportsViewSensitive: "reports.view_sensitive",
  reportsExport: "reports.export",
  auditRead: "audit.view",
  settingsView: "settings.view",
  settingsManage: "settings.manage",
  systemManage: "settings.manage",
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ROLE_DEFINITIONS: Record<
  RoleKey,
  {
    key: RoleKey;
    label: string;
    workspaceRoute: string;
    dashboardPermission: Permission;
  }
> = {
  SYSTEM_ADMINISTRATOR: {
    key: ROLE_KEYS.systemAdministrator,
    label: "System Administrator",
    workspaceRoute: "/admin/dashboard",
    dashboardPermission: PERMISSIONS.dashboardAdmin,
  },
  REGISTERED_USER: {
    key: ROLE_KEYS.registeredUser,
    label: "Registered User",
    workspaceRoute: "/dashboard",
    dashboardPermission: PERMISSIONS.dashboardRegisteredUser,
  },
  EDITOR_IN_CHIEF: {
    key: ROLE_KEYS.editorInChief,
    label: "Editor-in-Chief",
    workspaceRoute: "/editor/dashboard",
    dashboardPermission: PERMISSIONS.dashboardEditorial,
  },
  MANAGING_EDITOR: {
    key: ROLE_KEYS.managingEditor,
    label: "Managing Editor",
    workspaceRoute: "/editor/dashboard",
    dashboardPermission: PERMISSIONS.dashboardEditorial,
  },
  HANDLING_EDITOR: {
    key: ROLE_KEYS.handlingEditor,
    label: "Handling Editor",
    workspaceRoute: "/handling-editor/dashboard",
    dashboardPermission: PERMISSIONS.dashboardHandlingEditor,
  },
  REVIEWER: {
    key: ROLE_KEYS.reviewer,
    label: "Reviewer",
    workspaceRoute: "/reviewer/dashboard",
    dashboardPermission: PERMISSIONS.dashboardReviewer,
  },
  AUTHOR: {
    key: ROLE_KEYS.author,
    label: "Author",
    workspaceRoute: "/dashboard",
    dashboardPermission: PERMISSIONS.dashboardAuthor,
  },
  PRODUCTION_EDITOR: {
    key: ROLE_KEYS.productionEditor,
    label: "Production Editor",
    workspaceRoute: "/production/dashboard",
    dashboardPermission: PERMISSIONS.dashboardProduction,
  },
  READ_ONLY_AUDITOR: {
    key: ROLE_KEYS.readOnlyAuditor,
    label: "Read-only Auditor",
    workspaceRoute: "/audit/dashboard",
    dashboardPermission: PERMISSIONS.dashboardAudit,
  },
};

export const ROLES = Object.values(ROLE_DEFINITIONS).map(
  (definition) => definition.label,
);

export type DefaultRole = (typeof ROLE_DEFINITIONS)[RoleKey]["label"];

export type AssignedRole = {
  key: string;
  name: string;
  active: boolean;
  primary: boolean;
  journalId?: string | null;
};

export function isRoleKey(value: string | null | undefined): value is RoleKey {
  return Boolean(value && value in ROLE_DEFINITIONS);
}

export function getDefaultWorkspaceRoute(input: {
  roles: readonly AssignedRole[];
  activeRoleKey?: string | null;
}): string {
  const activeRoles = input.roles.filter(
    (role): role is AssignedRole & { key: RoleKey } =>
      role.active && isRoleKey(role.key),
  );
  const selected = activeRoles.find((role) => role.key === input.activeRoleKey);
  const primary = activeRoles.find((role) => role.primary);
  const role = selected ?? primary ?? activeRoles[0];
  return role ? ROLE_DEFINITIONS[role.key].workspaceRoute : "/access-pending";
}

const editorialPermissions = [
  PERMISSIONS.dashboardEditorial,
  PERMISSIONS.journalsView,
  PERMISSIONS.manuscriptsReadAll,
  PERMISSIONS.manuscriptsScreen,
  PERMISSIONS.manuscriptsAssignEditor,
  PERMISSIONS.authorsView,
  PERMISSIONS.authorsManageAll,
  PERMISSIONS.reviewersView,
  PERMISSIONS.reviewersCreate,
  PERMISSIONS.reviewersManage,
  PERMISSIONS.reviewersMatch,
  PERMISSIONS.reviewersInvite,
  PERMISSIONS.reviewsViewAssigned,
  PERMISSIONS.reviewsViewAuthorComments,
  PERMISSIONS.reviewsViewConfidentialComments,
  PERMISSIONS.reviewsReopen,
  PERMISSIONS.decisionsRecommend,
  PERMISSIONS.decisionsCreate,
  PERMISSIONS.decisionsApprove,
  PERMISSIONS.decisionsSend,
  PERMISSIONS.decisionsView,
  PERMISSIONS.revisionsRequest,
  PERMISSIONS.revisionsView,
  PERMISSIONS.revisionsManage,
  PERMISSIONS.communicationsView,
  PERMISSIONS.communicationsCreate,
  PERMISSIONS.communicationsSend,
  PERMISSIONS.communicationsViewDeliveryStatus,
  PERMISSIONS.reportsViewOperational,
  PERMISSIONS.reportsViewEditorial,
] satisfies Permission[];

export const ROLE_PERMISSION_MATRIX: Record<RoleKey, Permission[]> = {
  SYSTEM_ADMINISTRATOR: [
    PERMISSIONS.authLogin,
    PERMISSIONS.authLogout,
    PERMISSIONS.authManageSessions,
    PERMISSIONS.dashboardAdmin,
    PERMISSIONS.usersView,
    PERMISSIONS.usersCreate,
    PERMISSIONS.usersUpdate,
    PERMISSIONS.usersDeactivate,
    PERMISSIONS.usersAssignRoles,
    PERMISSIONS.rolesView,
    PERMISSIONS.rolesCreate,
    PERMISSIONS.rolesUpdate,
    PERMISSIONS.rolesDelete,
    PERMISSIONS.rolesAssignPermissions,
    PERMISSIONS.journalsView,
    PERMISSIONS.journalsManage,
    PERMISSIONS.journalsCreate,
    PERMISSIONS.journalsUpdate,
    PERMISSIONS.journalsActivate,
    PERMISSIONS.journalsDeactivate,
    PERMISSIONS.journalsManageStaff,
    PERMISSIONS.issuesPublish,
    PERMISSIONS.issuesSchedulePublication,
    PERMISSIONS.reportsViewOperational,
    PERMISSIONS.reportsViewSensitive,
    PERMISSIONS.reportsExport,
    PERMISSIONS.auditRead,
    PERMISSIONS.settingsView,
    PERMISSIONS.settingsManage,
  ],
  REGISTERED_USER: [
    PERMISSIONS.authLogin,
    PERMISSIONS.authLogout,
    PERMISSIONS.dashboardRegisteredUser,
    PERMISSIONS.journalsView,

    PERMISSIONS.manuscriptsCreate,
    PERMISSIONS.manuscriptsUpdateMetadata,
    PERMISSIONS.manuscriptsSubmit,
    PERMISSIONS.manuscriptsReadOwn,
    PERMISSIONS.manuscriptsWithdraw,

    PERMISSIONS.authorsManageOwn,

    PERMISSIONS.reviewerApplicationsCreate,
    PERMISSIONS.reviewerApplicationsReadOwn,
    PERMISSIONS.reviewerApplicationsUpdateOwn,
    PERMISSIONS.reviewerApplicationsSubmit,

    PERMISSIONS.revisionsSubmit,
    PERMISSIONS.revisionsView,
    PERMISSIONS.decisionsView,
    PERMISSIONS.communicationsView,
  ],
  EDITOR_IN_CHIEF: [
    ...editorialPermissions,
    PERMISSIONS.journalsManage,
    PERMISSIONS.productionView,
    PERMISSIONS.publicationManage,
    PERMISSIONS.reportsViewSensitive,
    PERMISSIONS.reportsExport,
    PERMISSIONS.auditRead,
    PERMISSIONS.settingsView,
  ],
  MANAGING_EDITOR: [
    ...editorialPermissions.filter(
      (permission) => permission !== PERMISSIONS.decisionsSend,
    ),
    PERMISSIONS.journalsManage,
    PERMISSIONS.productionView,
    PERMISSIONS.publicationManage,
    PERMISSIONS.issuesPublish,
    PERMISSIONS.issuesSchedulePublication,
    PERMISSIONS.settingsView,
    PERMISSIONS.settingsManage,
  ],
  HANDLING_EDITOR: [
    PERMISSIONS.dashboardHandlingEditor,
    PERMISSIONS.journalsView,
    PERMISSIONS.manuscriptsReadAssigned,
    PERMISSIONS.reviewersView,
    PERMISSIONS.reviewersMatch,
    PERMISSIONS.reviewersInvite,
    PERMISSIONS.reviewsViewAssigned,
    PERMISSIONS.reviewsViewAuthorComments,
    PERMISSIONS.reviewsViewConfidentialComments,
    PERMISSIONS.reviewsReopen,
    PERMISSIONS.decisionsRecommend,
    PERMISSIONS.revisionsView,
    PERMISSIONS.communicationsView,
    PERMISSIONS.communicationsCreate,
    PERMISSIONS.communicationsSend,
  ],
  REVIEWER: [
    PERMISSIONS.dashboardReviewer,
    PERMISSIONS.journalsView,
    PERMISSIONS.manuscriptsReadAssigned,
    PERMISSIONS.reviewsViewAssigned,
    PERMISSIONS.reviewsSubmit,
  ],
  AUTHOR: [
    PERMISSIONS.dashboardAuthor,
    PERMISSIONS.journalsView,
    PERMISSIONS.manuscriptsCreate,
    PERMISSIONS.manuscriptsUpdateMetadata,
    PERMISSIONS.manuscriptsSubmit,
    PERMISSIONS.manuscriptsReadOwn,
    PERMISSIONS.manuscriptsWithdraw,
    PERMISSIONS.authorsManageOwn,
    PERMISSIONS.reviewerApplicationsCreate,
    PERMISSIONS.reviewerApplicationsReadOwn,
    PERMISSIONS.reviewerApplicationsUpdateOwn,
    PERMISSIONS.reviewerApplicationsSubmit,
    PERMISSIONS.revisionsSubmit,
    PERMISSIONS.revisionsView,
    PERMISSIONS.decisionsView,
    PERMISSIONS.communicationsView,
  ],
  PRODUCTION_EDITOR: [
    PERMISSIONS.dashboardProduction,
    PERMISSIONS.journalsView,
    PERMISSIONS.productionView,
    PERMISSIONS.productionManage,
    PERMISSIONS.communicationsView,
    PERMISSIONS.communicationsCreate,
    PERMISSIONS.communicationsSend,
  ],
  READ_ONLY_AUDITOR: [
    PERMISSIONS.dashboardAudit,
    PERMISSIONS.journalsView,
    PERMISSIONS.manuscriptsReadAll,
    PERMISSIONS.decisionsView,
    PERMISSIONS.communicationsView,
    PERMISSIONS.reportsViewOperational,
    PERMISSIONS.reportsViewEditorial,
    PERMISSIONS.reportsViewSensitive,
    PERMISSIONS.auditRead,
    PERMISSIONS.settingsView,
  ],
};
