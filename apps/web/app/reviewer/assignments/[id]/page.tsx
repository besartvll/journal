import { ReviewerAssignmentDetail } from "../../../../components/reviewer-assignments";

export default async function ReviewerAssignmentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <ReviewerAssignmentDetail assignmentId={id} />;
}
