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
  "Editor Assigned": ["Under Initial Editorial Review", "Reviewer Selection"],
  "Under Initial Editorial Review": ["Desk Rejected", "Reviewer Selection"],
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
  "Revision Submitted": [
    "Revision Under Review",
    "Awaiting Editorial Decision",
  ],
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
