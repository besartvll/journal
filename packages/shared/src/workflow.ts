import { ROLE_KEYS, type RoleKey } from "./permissions";

export const MANUSCRIPT_STATUSES = [
  "Draft",
  "Submitted",
  "Administrative Check",
  "Returned for Technical Corrections",
  "Awaiting Editor Assignment",
  "Editor Assigned",
  "Under Initial Editorial Review",
  "Desk Rejected",
  "Reviewer Selection",
  "Reviewers Invited",
  "Under Review",
  "Reviews Partially Received",
  "Reviews Completed",
  "Awaiting Editorial Decision",
  "Major Revision Requested",
  "Minor Revision Requested",
  "Revision Submitted",
  "Revision Under Review",
  "Accepted",
  "Rejected",
  "Withdrawn",
  "In Copyediting",
  "Proofs Sent",
  "Proof Corrections Received",
  "Ready for Publication",
  "Published",
  "Archived",
] as const;

export const DECISION_TYPES = [
  "Desk Reject",
  "Reject",
  "Major Revision",
  "Minor Revision",
  "Accept",
  "Withdrawn",
  "Administrative Closure",
] as const;

export const ASSIGNMENT_STATUSES = [
  "Draft",
  "Invitation Pending",
  "Invitation Sent",
  "Accepted",
  "Declined",
  "No Response",
  "Review In Progress",
  "Due Soon",
  "Overdue",
  "Submitted",
  "Completed",
  "Cancelled",
] as const;

export const REVIEW_SCHEDULE_STATUSES = [
  "Completed",
  "Overdue",
  "Due Today",
  "Due Soon",
  "On Track",
  "Awaiting Acceptance",
  "Invitation Overdue",
  "Declined",
  "Cancelled",
] as const;

export type ManuscriptStatus = (typeof MANUSCRIPT_STATUSES)[number];
export type DecisionType = (typeof DECISION_TYPES)[number];
export type AssignmentStatus = (typeof ASSIGNMENT_STATUSES)[number];

const submittedTransitions = [
  "Administrative Check",
  "Awaiting Editor Assignment",
  "Desk Rejected",
  "Withdrawn",
] as ManuscriptStatus[];

export const MANUSCRIPT_TRANSITIONS: Record<
  ManuscriptStatus,
  ManuscriptStatus[]
> = {
  Draft: ["Submitted", "Archived"],
  Submitted: submittedTransitions,
  "Administrative Check": [
    "Returned for Technical Corrections",
    "Awaiting Editor Assignment",
    "Desk Rejected",
  ],
  "Returned for Technical Corrections": ["Revision Submitted", "Withdrawn"],
  "Awaiting Editor Assignment": ["Editor Assigned"],
  "Editor Assigned": ["Under Initial Editorial Review"],
  "Under Initial Editorial Review": [
    "Reviewer Selection",
    "Awaiting Editorial Decision",
  ],
  "Desk Rejected": ["Archived"],
  "Reviewer Selection": ["Reviewers Invited"],
  "Reviewers Invited": ["Under Review", "Reviews Partially Received"],
  "Under Review": ["Reviews Partially Received", "Reviews Completed"],
  "Reviews Partially Received": [
    "Reviews Completed",
    "Awaiting Editorial Decision",
  ],
  "Reviews Completed": ["Awaiting Editorial Decision"],
  "Awaiting Editorial Decision": [
    "Major Revision Requested",
    "Minor Revision Requested",
    "Accepted",
    "Rejected",
  ],
  "Major Revision Requested": ["Revision Submitted", "Withdrawn"],
  "Minor Revision Requested": ["Revision Submitted", "Withdrawn"],
  "Revision Submitted": ["Reviewer Selection"],
  "Revision Under Review": ["Reviews Completed", "Awaiting Editorial Decision"],
  Accepted: ["In Copyediting", "Ready for Publication"],
  Rejected: ["Archived"],
  Withdrawn: ["Archived"],
  "In Copyediting": ["Proofs Sent", "Ready for Publication"],
  "Proofs Sent": ["Proof Corrections Received"],
  "Proof Corrections Received": ["Ready for Publication"],
  "Ready for Publication": ["Published"],
  Published: ["Archived"],
  Archived: [],
};

export function canTransition(from: ManuscriptStatus, to: ManuscriptStatus) {
  return MANUSCRIPT_TRANSITIONS[from]?.includes(to) ?? false;
}

export const PHASE_2_WORKFLOW_ACTIONS = {
  submitManuscript: "SUBMIT_MANUSCRIPT",
  startScreening: "START_SCREENING",
  returnForCorrection: "RETURN_FOR_CORRECTION",
  deskReject: "DESK_REJECT",
  proceedToHandlingEditor: "PROCEED_TO_HANDLING_EDITOR",
  assignHandlingEditor: "ASSIGN_HANDLING_EDITOR",
  startInitialEditorialReview: "START_INITIAL_EDITORIAL_REVIEW",
  recommendPreReviewReject: "RECOMMEND_PRE_REVIEW_REJECT",
  overridePreReviewReject: "OVERRIDE_PRE_REVIEW_REJECT",
  confirmRoundHandlingEditor: "CONFIRM_ROUND_HANDLING_EDITOR",
  beginReviewerSelection: "BEGIN_REVIEWER_SELECTION",
  sendReviewerInvitations: "SEND_REVIEWER_INVITATIONS",
  startReview: "START_REVIEW",
  completeReviews: "COMPLETE_REVIEWS",
  reopenReview: "REOPEN_REVIEW",
} as const;

export type Phase2WorkflowAction =
  (typeof PHASE_2_WORKFLOW_ACTIONS)[keyof typeof PHASE_2_WORKFLOW_ACTIONS];

export type Phase2TransitionDefinition = {
  from: readonly string[];
  to: string;
  roles: readonly RoleKey[];
};

export const PHASE_2_TRANSITIONS: Record<
  Phase2WorkflowAction,
  Phase2TransitionDefinition
> = {
  SUBMIT_MANUSCRIPT: {
    from: ["DRAFT", "RETURNED_FOR_TECHNICAL_CORRECTIONS"],
    to: "SUBMITTED",
    roles: [ROLE_KEYS.registeredUser, ROLE_KEYS.author],
  },
  START_SCREENING: {
    from: ["SUBMITTED"],
    to: "ADMINISTRATIVE_CHECK",
    roles: [ROLE_KEYS.managingEditor, ROLE_KEYS.editorInChief],
  },
  RETURN_FOR_CORRECTION: {
    from: ["ADMINISTRATIVE_CHECK"],
    to: "RETURNED_FOR_TECHNICAL_CORRECTIONS",
    roles: [ROLE_KEYS.managingEditor, ROLE_KEYS.editorInChief],
  },
  DESK_REJECT: {
    from: ["ADMINISTRATIVE_CHECK"],
    to: "DESK_REJECTED",
    roles: [ROLE_KEYS.managingEditor, ROLE_KEYS.editorInChief],
  },
  PROCEED_TO_HANDLING_EDITOR: {
    from: ["ADMINISTRATIVE_CHECK"],
    to: "AWAITING_EDITOR_ASSIGNMENT",
    roles: [ROLE_KEYS.managingEditor, ROLE_KEYS.editorInChief],
  },
  ASSIGN_HANDLING_EDITOR: {
    from: ["AWAITING_EDITOR_ASSIGNMENT"],
    to: "EDITOR_ASSIGNED",
    roles: [ROLE_KEYS.managingEditor, ROLE_KEYS.editorInChief],
  },
  START_INITIAL_EDITORIAL_REVIEW: {
    from: ["EDITOR_ASSIGNED"],
    to: "UNDER_INITIAL_EDITORIAL_REVIEW",
    roles: [ROLE_KEYS.handlingEditor],
  },
  RECOMMEND_PRE_REVIEW_REJECT: {
    from: ["UNDER_INITIAL_EDITORIAL_REVIEW"],
    to: "AWAITING_EDITORIAL_DECISION",
    roles: [ROLE_KEYS.handlingEditor],
  },
  OVERRIDE_PRE_REVIEW_REJECT: {
    from: ["AWAITING_EDITORIAL_DECISION"],
    to: "UNDER_INITIAL_EDITORIAL_REVIEW",
    roles: [ROLE_KEYS.managingEditor, ROLE_KEYS.editorInChief],
  },
  CONFIRM_ROUND_HANDLING_EDITOR: {
    from: ["REVISION_SUBMITTED"],
    to: "REVIEWER_SELECTION",
    roles: [ROLE_KEYS.managingEditor, ROLE_KEYS.editorInChief],
  },
  BEGIN_REVIEWER_SELECTION: {
    from: ["UNDER_INITIAL_EDITORIAL_REVIEW"],
    to: "REVIEWER_SELECTION",
    roles: [ROLE_KEYS.handlingEditor],
  },
  SEND_REVIEWER_INVITATIONS: {
    from: ["REVIEWER_SELECTION"],
    to: "REVIEWERS_INVITED",
    roles: [ROLE_KEYS.handlingEditor],
  },
  START_REVIEW: {
    from: ["REVIEWERS_INVITED", "REVIEWER_SELECTION"],
    to: "UNDER_REVIEW",
    roles: [ROLE_KEYS.reviewer, ROLE_KEYS.handlingEditor],
  },
  COMPLETE_REVIEWS: {
    from: ["UNDER_REVIEW"],
    to: "REVIEWS_COMPLETED",
    roles: [ROLE_KEYS.reviewer],
  },
  REOPEN_REVIEW: {
    from: ["REVIEWS_COMPLETED"],
    to: "UNDER_REVIEW",
    roles: [
      ROLE_KEYS.handlingEditor,
      ROLE_KEYS.managingEditor,
      ROLE_KEYS.editorInChief,
    ],
  },
};

export const PHASE_3_WORKFLOW_ACTIONS = {
  recommendEditorialDecision: "RECOMMEND_EDITORIAL_DECISION",
  acceptManuscript: "ACCEPT_MANUSCRIPT",
  requestMinorRevision: "REQUEST_MINOR_REVISION",
  requestMajorRevision: "REQUEST_MAJOR_REVISION",
  rejectManuscript: "REJECT_MANUSCRIPT",
  submitRevision: "SUBMIT_REVISION",
} as const;

export type Phase3WorkflowAction =
  (typeof PHASE_3_WORKFLOW_ACTIONS)[keyof typeof PHASE_3_WORKFLOW_ACTIONS];

export const PHASE_3_TRANSITIONS: Record<
  Phase3WorkflowAction,
  Phase2TransitionDefinition
> = {
  RECOMMEND_EDITORIAL_DECISION: {
    from: ["REVIEWS_COMPLETED"],
    to: "AWAITING_EDITORIAL_DECISION",
    roles: [ROLE_KEYS.handlingEditor],
  },

  ACCEPT_MANUSCRIPT: {
    from: ["AWAITING_EDITORIAL_DECISION"],
    to: "ACCEPTED",
    roles: [ROLE_KEYS.managingEditor, ROLE_KEYS.editorInChief],
  },

  REQUEST_MINOR_REVISION: {
    from: ["AWAITING_EDITORIAL_DECISION"],
    to: "MINOR_REVISION_REQUESTED",
    roles: [ROLE_KEYS.managingEditor, ROLE_KEYS.editorInChief],
  },

  REQUEST_MAJOR_REVISION: {
    from: ["AWAITING_EDITORIAL_DECISION"],
    to: "MAJOR_REVISION_REQUESTED",
    roles: [ROLE_KEYS.managingEditor, ROLE_KEYS.editorInChief],
  },

  REJECT_MANUSCRIPT: {
    from: ["AWAITING_EDITORIAL_DECISION"],
    to: "REJECTED",
    roles: [ROLE_KEYS.managingEditor, ROLE_KEYS.editorInChief],
  },
  SUBMIT_REVISION: {
    from: ["MINOR_REVISION_REQUESTED", "MAJOR_REVISION_REQUESTED"],
    to: "REVISION_SUBMITTED",
    roles: [ROLE_KEYS.registeredUser, ROLE_KEYS.author],
  },
};

export const PHASE_4_WORKFLOW_ACTIONS = {
  startCopyediting: "START_COPYEDITING",
  sendProofs: "SEND_PROOFS",
  receiveProofCorrections: "RECEIVE_PROOF_CORRECTIONS",
  markReadyForPublication: "MARK_READY_FOR_PUBLICATION",
  publishManuscript: "PUBLISH_MANUSCRIPT",
} as const;

export type Phase4WorkflowAction =
  (typeof PHASE_4_WORKFLOW_ACTIONS)[keyof typeof PHASE_4_WORKFLOW_ACTIONS];

export const PHASE_4_TRANSITIONS: Record<
  Phase4WorkflowAction,
  Phase2TransitionDefinition
> = {
  START_COPYEDITING: {
    from: ["ACCEPTED"],
    to: "IN_COPYEDITING",
    roles: [ROLE_KEYS.productionEditor],
  },

  SEND_PROOFS: {
    from: ["IN_COPYEDITING", "PROOF_CORRECTIONS_RECEIVED"],
    to: "PROOFS_SENT",
    roles: [ROLE_KEYS.productionEditor],
  },

  RECEIVE_PROOF_CORRECTIONS: {
    from: ["PROOFS_SENT"],
    to: "PROOF_CORRECTIONS_RECEIVED",
    roles: [ROLE_KEYS.registeredUser, ROLE_KEYS.author],
  },

  MARK_READY_FOR_PUBLICATION: {
    from: ["PROOFS_SENT"],
    to: "READY_FOR_PUBLICATION",
    roles: [ROLE_KEYS.productionEditor],
  },

  PUBLISH_MANUSCRIPT: {
    from: ["READY_FOR_PUBLICATION"],
    to: "PUBLISHED",
    roles: [
      ROLE_KEYS.productionEditor,
      ROLE_KEYS.managingEditor,
      ROLE_KEYS.editorInChief,
    ],
  },
};

export type WorkflowAction =
  | Phase2WorkflowAction
  | Phase3WorkflowAction
  | Phase4WorkflowAction;

export const WORKFLOW_TRANSITIONS = {
  ...PHASE_2_TRANSITIONS,
  ...PHASE_3_TRANSITIONS,
  ...PHASE_4_TRANSITIONS,
} satisfies Record<WorkflowAction, Phase2TransitionDefinition>;

export function formatManuscriptId(
  year: number,
  journalShortName: string,
  sequence: number,
) {
  return `${String(year).slice(-2)}-${journalShortName.toUpperCase()}-${sequence
    .toString()
    .padStart(4, "0")}`;
}

export function formatVersionId(manuscriptId: string, versionNumber: number) {
  return `${manuscriptId}-${versionNumber.toString().padStart(3, "0")}`;
}

export function formatReviewerAssignmentId(
  versionId: string,
  sequence: number,
) {
  return `${versionId}-REV${sequence.toString().padStart(2, "0")}`;
}




