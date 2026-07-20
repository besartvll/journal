import Link from "next/link";
import { LogIn } from "lucide-react";
import { Button, Field } from "@jms/ui";
import { AuthPanel } from "../../components/auth-panel";

export default function LoginPage() {
  return (
    <AuthPanel title="Login">
      <form className="grid gap-4">
        <Field label="Email">
          <input type="email" autoComplete="email" />
        </Field>
        <Field label="Password">
          <input type="password" autoComplete="current-password" />
        </Field>
        <Button>
          <LogIn size={16} /> Login
        </Button>
      </form>
      <div className="mt-4 flex justify-between text-sm">
        <Link className="text-moss hover:underline" href="/register">
          Register
        </Link>
        <Link className="text-moss hover:underline" href="/forgot-password">
          Forgot password
        </Link>
      </div>
    </AuthPanel>
  );
}
