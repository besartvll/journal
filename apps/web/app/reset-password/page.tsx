import { KeyRound } from "lucide-react";
import { Button, Field } from "@jms/ui";
import { AuthPanel } from "../../components/auth-panel";

export default function ResetPasswordPage() {
  return (
    <AuthPanel title="Set new password">
      <form className="grid gap-4">
        <Field label="New password">
          <input type="password" />
        </Field>
        <Field label="Confirm password">
          <input type="password" />
        </Field>
        <Button>
          <KeyRound size={16} /> Update password
        </Button>
      </form>
    </AuthPanel>
  );
}
