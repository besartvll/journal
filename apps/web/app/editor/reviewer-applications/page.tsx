import { PERMISSIONS } from "@jms/shared";
import { ReviewerApplicationsList } from "../../../components/reviewer-applications-list";

export default function ReviewerApplicationsPage() {
  return (
    <ReviewerApplicationsList
      requiredPermission={PERMISSIONS.reviewersManage}
    />
  );
}
