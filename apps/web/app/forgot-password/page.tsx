"use client";

import { FormEvent, useState } from "react";
import { Mail } from "lucide-react";
import { Button, Field } from "@jms/ui";
import { AuthPanel } from "../../components/auth-panel";
import { apiJson } from "../../lib/api-client";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await apiJson("/auth/forgot-password", {
        method: "POST",
        body: JSON.stringify({ email }),
      });
      setMessage("If the account exists, a password reset link has been sent.");
    } catch {
      setMessage("The request could not be completed. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AuthPanel title="Reset password">
      <form className="grid gap-4" onSubmit={submit}>
        <Field label="Email">
          <input
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </Field>
        {message ? <p className="text-sm text-stone-700">{message}</p> : null}
        <Button disabled={busy}>
          <Mail size={16} /> {busy ? "Sending" : "Send reset link"}
        </Button>
      </form>
    </AuthPanel>
  );
}
