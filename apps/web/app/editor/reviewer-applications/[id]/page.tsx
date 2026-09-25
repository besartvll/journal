import { ReviewerApplicationEditorialDetail } from "../../../../components/reviewer-application-editorial-detail";

export default async function ReviewerApplicationDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;

  return (
    <ReviewerApplicationEditorialDetail
      applicationId={id}
    />
  );
}