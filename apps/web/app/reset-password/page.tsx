"use client";

import { FormEvent, Suspense, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { KeyRound } from "lucide-react";
import { Button, Field } from "@jms/ui";
import { AuthPanel } from "../../components/auth-panel";
import { apiJson } from "../../lib/api-client";
import { PASSWORD_POLICY_MESSAGE, satisfiesPasswordPolicy } from "@jms/shared";

function ResetPasswordForm() {
  const token = useSearchParams().get("token") ?? "";
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [completed, setCompleted] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!token) return setMessage("This reset link is invalid or incomplete.");
    if (password !== confirmation) return setMessage("Passwords do not match.");
    if (!satisfiesPasswordPolicy(password))
      return setMessage(PASSWORD_POLICY_MESSAGE);
    setBusy(true);
    try {
      await apiJson("/auth/reset-password", {
        method: "POST",
        body: JSON.stringify({ token, password }),
      });
      setCompleted(true);
      setMessage("Your password has been updated.");
    } catch {
      setMessage("This reset link is invalid, expired, or already used.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthPanel title="Set new password">
      <form className="grid gap-4" onSubmit={submit}>
        <Field label="New password">
          <input
            type="password"
            required
            minLength={12}
            disabled={completed}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </Field>
        <Field label="Confirm password">
          <input
            type="password"
            required
            minLength={12}
            disabled={completed}
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
          />
        </Field>
        <p className="text-xs text-stone-500">{PASSWORD_POLICY_MESSAGE}</p>
        {message ? (
          <p role="status" className="text-sm text-stone-700">
            {message}
          </p>
        ) : null}
        {completed ? (
          <Link
            className="text-sm font-medium text-moss hover:underline"
            href="/login"
          >
            Return to login
          </Link>
        ) : (
          <Button disabled={busy}>
            <KeyRound size={16} /> {busy ? "Updating" : "Update password"}
          </Button>
        )}
      </form>
    </AuthPanel>
  );
}

export default function ResetPasswordPage() {
  return (
    <Suspense
      fallback={
        <AuthPanel title="Set new password">
          <p className="text-sm text-stone-700">Loading reset link...</p>
        </AuthPanel>
      }
    >
      <ResetPasswordForm />
    </Suspense>
  );
}
