"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { UserPlus } from "lucide-react";
import { FormEvent, useState } from "react";
import { Button, Field } from "@jms/ui";
import { AuthPanel } from "../../components/auth-panel";
import { useAuth } from "../../lib/auth";

export default function RegisterPage() {
  const router = useRouter();
  const { register } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setError(null);
    setLoading(true);
    try {
      const session = await register({
        firstName: String(form.get("firstName") ?? ""),
        lastName: String(form.get("lastName") ?? ""),
        email: String(form.get("email") ?? ""),
        institution: String(form.get("institution") ?? ""),
        country: String(form.get("country") ?? ""),
        password: String(form.get("password") ?? ""),
      });
      router.replace(session.redirectTo ?? "/author/dashboard");
    } catch (registrationError) {
      setError(
        registrationError instanceof Error
          ? registrationError.message
          : "Unable to create the account.",
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthPanel title="Create account">
      <form className="grid gap-4" onSubmit={onSubmit}>
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="First name">
            <input name="firstName" autoComplete="given-name" required />
          </Field>
          <Field label="Last name">
            <input name="lastName" autoComplete="family-name" required />
          </Field>
        </div>
        <Field label="Email">
          <input name="email" type="email" autoComplete="email" required />
        </Field>
        <Field label="Institution">
          <input name="institution" autoComplete="organization" />
        </Field>
        <Field label="Country">
          <input name="country" autoComplete="country-name" />
        </Field>
        <Field label="Password">
          <input
            name="password"
            type="password"
            autoComplete="new-password"
            minLength={12}
            required
          />
        </Field>
        {error ? (
          <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </p>
        ) : null}
        <Button disabled={loading}>
          <UserPlus size={16} /> {loading ? "Creating..." : "Register"}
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
