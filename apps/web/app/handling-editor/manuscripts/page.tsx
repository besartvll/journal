import { PERMISSIONS } from "@jms/shared";
import { WorkflowQueue } from "../../../components/workflow-queue";

export default function AssignedManuscriptsPage() {
  return (
    <WorkflowQueue
      title="Assigned manuscripts"
      crumb="Handling Editor"
      requiredPermission={PERMISSIONS.manuscriptsReadAssigned}
      statuses={[
        "EDITOR_ASSIGNED",
        "REVISION_SUBMITTED",
        "REVIEWER_SELECTION",
        "REVIEWERS_INVITED",
        "UNDER_REVIEW",
        "REVIEWS_COMPLETED",
      ]}
    />
  );
}

