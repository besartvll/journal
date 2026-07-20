import { Mail } from "lucide-react";
import { Button, Field } from "@jms/ui";
import { AuthPanel } from "../../components/auth-panel";

export default function ForgotPasswordPage() {
  return (
    <AuthPanel title="Reset password">
      <form className="grid gap-4">
        <Field label="Email">
          <input type="email" />
        </Field>
        <Button>
          <Mail size={16} /> Send reset link
        </Button>
      </form>
    </AuthPanel>
  );
}
