"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { UserPlus } from "lucide-react";
import { FormEvent, useState } from "react";
import { Button, Field } from "@jms/ui";
import { AuthPanel } from "../../components/auth-panel";
import { useAuth } from "../../lib/auth";
import { PASSWORD_POLICY_MESSAGE, satisfiesPasswordPolicy } from "@jms/shared";

export default function RegisterPage() {
  const router = useRouter();
  const { register } = useAuth();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const form = new FormData(event.currentTarget);
    const password = String(form.get("password") ?? "");
    const confirmPassword = String(form.get("confirmPassword") ?? "");
    const acceptTerms = form.get("acceptTerms") === "on";
    const acceptPrivacy = form.get("acceptPrivacy") === "on";

    setError(null);

    if (password !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }

    if (!acceptTerms) {
      setError("You must accept the Terms of Use.");
      return;
    }

    if (!satisfiesPasswordPolicy(password)) {
      setError(PASSWORD_POLICY_MESSAGE);
      return;
    }

    if (!acceptPrivacy) {
      setError("You must acknowledge the Privacy Policy.");
      return;
    }

    setLoading(true);

    try {
      const result = await register({
        firstName: String(form.get("firstName") ?? "").trim(),
        lastName: String(form.get("lastName") ?? "").trim(),
        email: String(form.get("email") ?? "").trim(),
        institution: String(form.get("institution") ?? "").trim(),
        country: String(form.get("country") ?? "").trim(),
        password,
        acceptTerms,
        acceptPrivacy,
      });

      router.replace(`/verify-email?email=${encodeURIComponent(result.email)}`);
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

        <Field label="Confirm password">
          <input
            name="confirmPassword"
            type="password"
            autoComplete="new-password"
            minLength={12}
            required
          />
        </Field>

        <p className="text-xs leading-5 text-stone-500">
          {PASSWORD_POLICY_MESSAGE} Your account will become available after
          your email address has been verified.
        </p>

        <label className="flex items-start gap-3 text-sm text-stone-700">
          <input name="acceptTerms" type="checkbox" className="mt-1" required />
          <span>
            I agree to the{" "}
            <Link
              href="/terms"
              target="_blank"
              className="font-medium text-moss hover:underline"
            >
              Terms of Use
            </Link>
            .
          </span>
        </label>

        <label className="flex items-start gap-3 text-sm text-stone-700">
          <input
            name="acceptPrivacy"
            type="checkbox"
            className="mt-1"
            required
          />
          <span>
            I acknowledge the{" "}
            <Link
              href="/privacy"
              target="_blank"
              className="font-medium text-moss hover:underline"
            >
              Privacy Policy
            </Link>
            .
          </span>
        </label>

        {error ? (
          <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            {error}
          </p>
        ) : null}

        <Button disabled={loading}>
          <UserPlus size={16} />
          {loading ? "Creating account..." : "Create account"}
        </Button>
      </form>

      <p className="mt-4 text-sm text-stone-600">
        Already registered?{" "}
        <Link className="text-moss hover:underline" href="/login">
          Sign in
        </Link>
      </p>
    </AuthPanel>
  );
}
