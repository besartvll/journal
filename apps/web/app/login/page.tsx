"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Eye, EyeOff, LogIn } from "lucide-react";
import { FormEvent, Suspense, useState } from "react";
import { Button, Field } from "@jms/ui";
import { AuthPanel } from "../../components/auth-panel";
import { useAuth } from "../../lib/auth";

export default function LoginPage() {
  return (
    <Suspense fallback={<LoginFallback />}>
      <LoginForm />
    </Suspense>
  );
}

function LoginFallback() {
  return (
    <AuthPanel title="Login">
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
      const session = await login({ email, password });
      router.replace(params.get("redirect") ?? session.redirectTo ?? "/");
    } catch (loginError) {
      setError(
        loginError instanceof Error
          ? loginError.message
          : "Unable to sign in with those credentials.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthPanel title="Login">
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
          <div className="flex rounded-md border border-stone-300 bg-white focus-within:ring-2 focus-within:ring-moss">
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
        {!remember ? (
          <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
            The refresh cookie remains browser-session scoped by server policy;
            close the browser to end the session sooner.
          </p>
        ) : null}
        <Button disabled={loading}>
          <LogIn size={16} /> {loading ? "Signing in..." : "Login"}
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
