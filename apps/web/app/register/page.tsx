import Link from "next/link";
import { UserPlus } from "lucide-react";
import { Button, Field } from "@jms/ui";
import { AuthPanel } from "../../components/auth-panel";

export default function RegisterPage() {
  return (
    <AuthPanel title="Create account">
      <form className="grid gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="First name">
            <input />
          </Field>
          <Field label="Last name">
            <input />
          </Field>
        </div>
        <Field label="Email">
          <input type="email" />
        </Field>
        <Field label="Institution">
          <input />
        </Field>
        <Field label="Password">
          <input type="password" />
        </Field>
        <Button>
          <UserPlus size={16} /> Register
        </Button>
      </form>
      <p className="mt-4 text-sm text-stone-600">
        Already registered?{" "}
        <Link className="text-moss hover:underline" href="/login">
          Login
        </Link>
      </p>
    </AuthPanel>
  );
}
