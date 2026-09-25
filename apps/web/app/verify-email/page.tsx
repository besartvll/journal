"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  AlertCircle,
  CheckCircle2,
  Loader2,
  MailCheck,
  RotateCcw,
} from "lucide-react";
import {
  FormEvent,
  Suspense,
  useEffect,
  useRef,
  useState,
} from "react";
import { Button, Field } from "@jms/ui";
import { AuthPanel } from "../../components/auth-panel";
import { apiJson } from "../../lib/api-client";

type VerificationState =
  | "waiting"
  | "verifying"
  | "verified"
  | "error";

function VerifyEmailContent() {
  const searchParams = useSearchParams();
  const token = searchParams.get("token")?.trim() ?? "";
  const initialEmail = searchParams.get("email")?.trim() ?? "";

  const [state, setState] = useState<VerificationState>(
    token ? "verifying" : "waiting",
  );
  const [message, setMessage] = useState<string | null>(null);
  const [resending, setResending] = useState(false);
  const [resendSuccess, setResendSuccess] = useState(false);

  const verificationStarted = useRef(false);

  useEffect(() => {
    if (!token || verificationStarted.current) return;

    verificationStarted.current = true;
    setState("verifying");
    setMessage(null);

    apiJson<{ ok: boolean; verified: boolean }>(
      "/auth/verify-email",
      {
        method: "POST",
        body: JSON.stringify({ token }),
      },
    )
      .then(() => {
        setState("verified");
      })
      .catch((verificationError) => {
        setState("error");
        setMessage(
          verificationError instanceof Error
            ? verificationError.message
            : "The verification link is invalid or has expired.",
        );
      });
  }, [token]);

  async function resend(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();

    if (!email) {
      setMessage("Please enter your email address.");
      return;
    }

    setMessage(null);
    setResendSuccess(false);
    setResending(true);

    try {
      await apiJson<{ ok: boolean }>(
        "/auth/resend-verification",
        {
          method: "POST",
          body: JSON.stringify({ email }),
        },
      );

      setResendSuccess(true);
    } catch (resendError) {
      setMessage(
        resendError instanceof Error
          ? resendError.message
          : "Unable to resend the verification email.",
      );
    } finally {
      setResending(false);
    }
  }

  if (state === "verifying") {
    return (
      <AuthPanel title="Email verification">
        <div className="grid justify-items-center gap-4 py-4 text-center">
          <Loader2 className="animate-spin text-moss" size={32} />

          <div>
            <p className="font-medium text-stone-900">
              Verifying your email address
            </p>

            <p className="mt-1 text-sm text-stone-600">
              Please wait while we complete your account verification.
            </p>
          </div>
        </div>
      </AuthPanel>
    );
  }

  if (state === "verified") {
    return (
      <AuthPanel title="Email verified">
        <div className="grid gap-5 text-sm text-stone-700">
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50">
            <CheckCircle2 className="text-emerald-700" size={28} />
          </div>

          <div>
            <p className="font-medium text-stone-900">
              Your email address has been verified successfully.
            </p>

            <p className="mt-2 leading-6 text-stone-600">
              Your JEA account is now activated. You can sign in using
              the email address and password you provided during
              registration.
            </p>
          </div>

          <Link href="/login">
            <Button>Continue to sign in</Button>
          </Link>
        </div>
      </AuthPanel>
    );
  }

  return (
    <AuthPanel
      title={state === "error" ? "Email verification" : "Check your email"}
    >
      <div className="grid gap-5 text-sm text-stone-700">
        {state === "error" ? (
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-red-50">
            <AlertCircle className="text-red-700" size={27} />
          </div>
        ) : (
          <div className="flex h-12 w-12 items-center justify-center rounded-full bg-emerald-50">
            <MailCheck className="text-emerald-700" size={27} />
          </div>
        )}

        {state === "error" ? (
          <div>
            <p className="font-medium text-stone-900">
              We could not verify your email address.
            </p>

            <p className="mt-2 leading-6 text-stone-600">
              The verification link may be invalid, expired, or already
              used. You can request a new verification email below.
            </p>
          </div>
        ) : (
          <div>
            <p className="font-medium text-stone-900">
              Your account has been created.
            </p>

            <p className="mt-2 leading-6 text-stone-600">
              We have sent a verification link to your email address.
              Please open that message and select{" "}
              <strong>Verify Email Address</strong> to activate your
              account.
            </p>

            <p className="mt-2 text-xs leading-5 text-stone-500">
              The verification link is valid for 24 hours.
            </p>
          </div>
        )}

        {message ? (
          <p className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
            {message}
          </p>
        ) : null}

        {resendSuccess ? (
          <p className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm text-emerald-800">
            If an eligible unverified account exists for this email
            address, a new verification message has been sent.
          </p>
        ) : null}

        <form className="grid gap-3" onSubmit={resend}>
          <Field label="Email address">
            <input
              name="email"
              type="email"
              autoComplete="email"
              defaultValue={initialEmail}
              required
            />
          </Field>

          <Button disabled={resending}>
            <RotateCcw size={15} />
            {resending ? "Sending..." : "Resend verification email"}
          </Button>
        </form>

        <p className="text-stone-600">
          Already verified?{" "}
          <Link className="text-moss hover:underline" href="/login">
            Sign in
          </Link>
        </p>
      </div>
    </AuthPanel>
  );
}

export default function VerifyEmailPage() {
  return (
    <Suspense
      fallback={
        <AuthPanel title="Email verification">
          <div className="grid justify-items-center gap-4 py-4">
            <Loader2 className="animate-spin text-moss" size={30} />
          </div>
        </AuthPanel>
      }
    >
      <VerifyEmailContent />
    </Suspense>
  );
}
