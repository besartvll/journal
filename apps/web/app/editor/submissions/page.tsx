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
        "AWAITING_EDITOR_ASSIGNMENT",
        "EDITOR_ASSIGNED",
      ]}
    />
  );
}
