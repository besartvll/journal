export const ROLES = [
  "System Administrator",
  "Editor-in-Chief",
  "Managing Editor",
  "Handling Editor",
  "Section Editor",
  "Editorial Board Member",
  "Reviewer",
  "Author",
  "Production Editor",
  "Read-only Auditor",
] as const;

export type DefaultRole = (typeof ROLES)[number];

export const PERMISSIONS = {
  systemManage: "system.manage",
  journalsManage: "journals.manage",
  usersManage: "users.manage",
  rolesManage: "roles.manage",
  auditRead: "audit.read",
  manuscriptsSubmit: "manuscripts.submit",
  manuscriptsReadOwn: "manuscripts.read.own",
  manuscriptsReadAssigned: "manuscripts.read.assigned",
  manuscriptsReadAll: "manuscripts.read.all",
  manuscriptsUpdateMetadata: "manuscripts.update.metadata",
  manuscriptsScreen: "manuscripts.screen",
  manuscriptsAssignEditor: "manuscripts.assign.editor",
  reviewersManage: "reviewers.manage",
  reviewersInvite: "reviewers.invite",
  reviewsSubmit: "reviews.submit",
  reviewsRead: "reviews.read",
  decisionsCreate: "decisions.create",
  decisionsApprove: "decisions.approve",
  communicationsSend: "communications.send",
  productionManage: "production.manage",
  reportsRead: "reports.read",
  settingsManage: "settings.manage",
} as const;

export type Permission = (typeof PERMISSIONS)[keyof typeof PERMISSIONS];

export const ROLE_PERMISSION_MATRIX: Record<DefaultRole, Permission[]> = {
  "System Administrator": Object.values(PERMISSIONS),
  "Editor-in-Chief": [
    PERMISSIONS.manuscriptsReadAll,
    PERMISSIONS.manuscriptsAssignEditor,
    PERMISSIONS.reviewsRead,
    PERMISSIONS.decisionsCreate,
    PERMISSIONS.decisionsApprove,
    PERMISSIONS.communicationsSend,
    PERMISSIONS.reportsRead,
    PERMISSIONS.auditRead,
  ],
  "Managing Editor": [
    PERMISSIONS.manuscriptsReadAll,
    PERMISSIONS.manuscriptsScreen,
    PERMISSIONS.manuscriptsAssignEditor,
    PERMISSIONS.reviewersManage,
    PERMISSIONS.reviewersInvite,
    PERMISSIONS.reviewsRead,
    PERMISSIONS.decisionsCreate,
    PERMISSIONS.communicationsSend,
    PERMISSIONS.reportsRead,
  ],
  "Handling Editor": [
    PERMISSIONS.manuscriptsReadAssigned,
    PERMISSIONS.reviewersInvite,
    PERMISSIONS.reviewsRead,
    PERMISSIONS.decisionsCreate,
    PERMISSIONS.communicationsSend,
  ],
  "Section Editor": [
    PERMISSIONS.manuscriptsReadAssigned,
    PERMISSIONS.reviewsRead,
    PERMISSIONS.decisionsCreate,
  ],
  "Editorial Board Member": [
    PERMISSIONS.manuscriptsReadAssigned,
    PERMISSIONS.reviewsRead,
  ],
  Reviewer: [PERMISSIONS.manuscriptsReadAssigned, PERMISSIONS.reviewsSubmit],
  Author: [PERMISSIONS.manuscriptsSubmit, PERMISSIONS.manuscriptsReadOwn],
  "Production Editor": [
    PERMISSIONS.manuscriptsReadAll,
    PERMISSIONS.productionManage,
    PERMISSIONS.communicationsSend,
  ],
  "Read-only Auditor": [
    PERMISSIONS.manuscriptsReadAll,
    PERMISSIONS.auditRead,
    PERMISSIONS.reportsRead,
  ],
};
