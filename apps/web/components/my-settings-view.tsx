"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { KeyRound, ShieldCheck } from "lucide-react";
import { PERMISSIONS } from "@jms/shared";
import { AppShell } from "./app-shell";
import { useAuth } from "../lib/auth";

async function getErrorMessage(response: Response): Promise<string> {
  const payload = await response.json().catch(() => null);

  if (payload && typeof payload === "object" && "message" in payload) {
    const message = (payload as { message: unknown }).message;
    return Array.isArray(message) ? message.join(" ") : String(message);
  }

  return "Unable to change password. Please try again.";
}

export function MySettingsView() {
  const router = useRouter();
  const { authFetch, logout } = useAuth();

  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleChangePassword(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    setError(null);

    if (newPassword !== confirmPassword) {
      setError("New password and confirmation do not match.");
      return;
    }

    if (
      newPassword.length < 12 ||
      !/[a-z]/.test(newPassword) ||
      !/[A-Z]/.test(newPassword) ||
      !/[0-9]/.test(newPassword) ||
      !/[^A-Za-z0-9]/.test(newPassword)
    ) {
      setError(
        "Password must have at least 12 characters, including uppercase, lowercase, a number and a symbol.",
      );
      return;
    }

    if (currentPassword === newPassword) {
      setError("New password must differ from current password.");
      return;
    }

    setSaving(true);

    try {
      const response = await authFetch("/auth/change-password", {
        method: "POST",
        body: JSON.stringify({
          currentPassword,
          newPassword,
        }),
      });

      if (!response.ok) {
        throw new Error(await getErrorMessage(response));
      }

      setCurrentPassword("");
      setNewPassword("");
      setConfirmPassword("");

      await logout();
      router.replace("/login?passwordChanged=1");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to change password.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <AppShell
      title="My settings"
      crumb="My workspace"
      requiredPermission={PERMISSIONS.authLogin}
    >
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="border-b border-stone-200 pb-5">
          <h2 className="text-2xl font-semibold text-stone-950">
            Account settings
          </h2>
          <p className="mt-2 text-sm text-stone-600">
            Manage the security of your ILIRIAS-MS account.
          </p>
        </div>

        <section className="border border-stone-200 bg-white shadow-sm">
          <div className="flex items-start gap-3 border-b border-stone-200 px-5 py-4">
            <ShieldCheck className="mt-0.5 text-moss" size={21} />
            <div>
              <h3 className="font-semibold text-stone-950">
                Security &amp; password
              </h3>
              <p className="mt-1 text-sm text-stone-500">
                Update your password to keep your account secure.
              </p>
            </div>
          </div>

          <form onSubmit={handleChangePassword} className="space-y-5 p-5">
            <div>
              <label
                htmlFor="current-password"
                className="block text-sm font-medium text-stone-800"
              >
                Current password
              </label>
              <input
                id="current-password"
                type="password"
                autoComplete="current-password"
                required
                value={currentPassword}
                onChange={(event) => setCurrentPassword(event.target.value)}
                className="mt-2 w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label
                htmlFor="new-password"
                className="block text-sm font-medium text-stone-800"
              >
                New password
              </label>
              <input
                id="new-password"
                type="password"
                autoComplete="new-password"
                required
                minLength={12}
                value={newPassword}
                onChange={(event) => setNewPassword(event.target.value)}
                className="mt-2 w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
              />
              <p className="mt-2 text-xs text-stone-500">
                Minimum 12 characters, with uppercase and lowercase letters, a
                number and a special character.
              </p>
            </div>

            <div>
              <label
                htmlFor="confirm-password"
                className="block text-sm font-medium text-stone-800"
              >
                Confirm new password
              </label>
              <input
                id="confirm-password"
                type="password"
                autoComplete="new-password"
                required
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                className="mt-2 w-full rounded-md border border-stone-300 px-3 py-2 text-sm"
              />
            </div>

            {error ? (
              <div
                role="alert"
                className="border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800"
              >
                {error}
              </div>
            ) : null}

            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-stone-200 pt-5">
              <div className="flex items-center gap-2 text-xs text-stone-600">
                <KeyRound size={15} />
                All existing sessions will be signed out.
              </div>

              <button
                type="submit"
                disabled={saving}
                className="rounded-md bg-moss px-5 py-2.5 text-sm font-semibold text-white disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? "Updating..." : "Change password"}
              </button>
            </div>
          </form>
        </section>
      </div>
    </AppShell>
  );
}
