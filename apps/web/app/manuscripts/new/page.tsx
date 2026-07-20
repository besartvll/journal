import { SubmissionWizard } from "../../../components/submission-wizard";
import { AppShell } from "../../../components/app-shell";

export default function NewSubmissionPage() {
  return (
    <AppShell title="New manuscript submission" crumb="Author">
      <SubmissionWizard />
    </AppShell>
  );
}
