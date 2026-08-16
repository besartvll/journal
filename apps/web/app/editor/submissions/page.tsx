import { PERMISSIONS } from "@jms/shared";
import { WorkflowQueue } from "../../../components/workflow-queue";

export default function EditorialSubmissionsPage() {
  return (
    <WorkflowQueue
      title="Submission queue"
      crumb="Editor"
      requiredPermission={PERMISSIONS.manuscriptsReadAll}
      statuses={[
        "SUBMITTED",
        "ADMINISTRATIVE_CHECK",
        "RETURNED_FOR_TECHNICAL_CORRECTIONS",
        "AWAITING_EDITOR_ASSIGNMENT",
        "EDITOR_ASSIGNED",
        "REVIEWER_SELECTION",
        "REVIEWERS_INVITED",
        "UNDER_REVIEW",
      ]}
    />
  );
}
