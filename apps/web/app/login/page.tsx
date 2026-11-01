"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff, LogIn } from "lucide-react";
import { FormEvent, Suspense, useState } from "react";
import { Button, Field } from "@jms/ui";
import { AuthPanel } from "../../components/auth-panel";
import { useAuth } from "../../lib/auth";
import { authErrorMessage } from "../../lib/api-client";
import { isWorkspaceRedirectAllowed } from "../../lib/workspaces";

export default function LoginPage() {
  return (
    <Suspense fallback={<LoginFallback />}>
      <LoginForm />
    </Suspense>
  );
}

function LoginFallback() {
  return (
    <AuthPanel title="Welcome back" variant="login">
      <div className="h-40 animate-pulse bg-stone-100" />
    </AuthPanel>
  );
}

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const { login } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [remember, setRemember] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const session = await login({ email, password, rememberMe: remember });
      const journals = session.user.journals ?? [];

      if (
        journals.length > 0 &&
        session.user.activeRoleKey !== "SYSTEM_ADMINISTRATOR"
      ) {
        router.replace("/workspace");
        return;
      }

      const requested = params.get("redirect");
      const safeRedirect = isWorkspaceRedirectAllowed(
        requested,
        session.user.activeRoleKey,
        session.user.permissions,
      )
        ? requested!
        : session.redirectTo;

      router.replace(safeRedirect);
    } catch (loginError) {
      setError(authErrorMessage(loginError));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthPanel title="Welcome back" variant="login">
      <form className="grid gap-4" onSubmit={onSubmit}>
        <Field label="Email">
          <input
            type="email"
            autoComplete="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>
        <Field label="Password">
          <div className="flex rounded-md border border-stone-300 bg-white focus-within:ring-2 focus-within:ring-[var(--brand-accent)]">
            <input
              className="border-0 focus:ring-0"
              type={showPassword ? "text" : "password"}
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
            <button
              type="button"
              className="grid w-11 place-items-center text-stone-600"
              aria-label={showPassword ? "Hide password" : "Show password"}
              onClick={() => setShowPassword((value) => !value)}
            >
              {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </div>
        </Field>
        <label className="flex items-center gap-2 text-sm text-stone-700">
          <input
            className="accent-[var(--brand-accent)]"
            type="checkbox"
            checked={remember}
            onChange={(event) => setRemember(event.target.checked)}
          />
          Keep me signed in on this device
        </label>
        {error ? (
          <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </p>
        ) : null}
        <Button disabled={loading}>
          <LogIn size={16} /> {loading ? "Signing in..." : "Login"}
        </Button>
      </form>
      <div className="mt-4 flex justify-between text-sm">
        <Link
          className="text-[var(--brand-accent)] hover:underline"
          href="/register"
        >
          Register
        </Link>
        <Link
          className="text-[var(--brand-accent)] hover:underline"
          href="/forgot-password"
        >
          Forgot password
        </Link>
      </div>
    </AuthPanel>
  );
}
