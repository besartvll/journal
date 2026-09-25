import { PERMISSIONS } from "@jms/shared";
import { AppShell } from "../../../components/app-shell";
import { ReviewerApplicationForm } from "../../../components/reviewer-application-form";

export default function ReviewerApplicationPage() {
  return (
    <AppShell
      title="Reviewer application"
      crumb="Workspace"
      requiredPermission={[
        PERMISSIONS.reviewerApplicationsReadOwn,
        PERMISSIONS.reviewerApplicationsCreate,
      ]}
    >
      <ReviewerApplicationForm />
    </AppShell>
  );
}

