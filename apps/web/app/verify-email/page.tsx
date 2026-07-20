import { CheckCircle2 } from "lucide-react";
import { Button } from "@jms/ui";
import { AuthPanel } from "../../components/auth-panel";

export default function VerifyEmailPage() {
  return (
    <AuthPanel title="Email verification">
      <div className="grid gap-4 text-sm text-stone-700">
        <CheckCircle2 className="text-emerald-700" />
        <p>Your email address has been verified.</p>
        <Button>Continue</Button>
      </div>
    </AuthPanel>
  );
}
