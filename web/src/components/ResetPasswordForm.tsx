"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { AuthCard, AuthLink } from "@/components/AuthCard";
import { useAuth } from "@/components/AuthProvider";
import { isTooShort, MIN_PASSWORD, PasswordField } from "@/components/PasswordField";
import { ApiError } from "@/lib/api";
import { checkResetToken, resetPassword } from "@/lib/auth";

type TokenState = "checking" | "valid" | "invalid";

/**
 * Choose a new password from an emailed link.
 *
 * The token is checked before the form is shown. Letting someone pick and
 * confirm a password only to be told the link expired is the kind of thing
 * that makes people give up on the reset entirely.
 */
export function ResetPasswordForm() {
  const router = useRouter();
  const { setUser } = useAuth();
  const token = useSearchParams().get("token") ?? "";

  const [tokenState, setTokenState] = useState<TokenState>("checking");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (!token) {
      setTokenState("invalid");
      return;
    }
    let cancelled = false;
    checkResetToken(token)
      .then((res) => {
        if (!cancelled) setTokenState(res.valid ? "valid" : "invalid");
      })
      // A failed check is not a bad token — it could be the API being down.
      // Show the form and let the submit report the real reason.
      .catch(() => {
        if (!cancelled) setTokenState("valid");
      });
    return () => {
      cancelled = true;
    };
  }, [token]);

  const tooShort = isTooShort(password);
  const mismatch = confirm.length > 0 && confirm !== password;
  const canSubmit =
    password.length >= MIN_PASSWORD && confirm === password && !submitting;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setError(null);
    setSubmitting(true);
    try {
      // The server signs them in on success — they proved control of the
      // inbox and just chose the password, so a login form adds nothing.
      setUser(await resetPassword({ token, password }));
      router.push("/");
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Could not reach the server. Is the API running on port 8000?",
      );
      setSubmitting(false);
    }
  }

  if (tokenState === "checking") {
    return (
      <AuthCard title="Reset your password" lead="Checking your link…">
        <div className="h-11" aria-busy="true" />
      </AuthCard>
    );
  }

  if (tokenState === "invalid") {
    return (
      <AuthCard
        title="This link has expired"
        lead="Reset links work once and last an hour. Request a fresh one and it'll arrive in a moment."
        footer={
          <>
            Remembered it? <AuthLink href="/login">Sign in</AuthLink>
          </>
        }
      >
        <Link href="/forgot-password" className="btn btn-neon h-11 w-full text-[14px]">
          Send a new link
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Choose a new password"
      lead="Pick something you don't use anywhere else. You'll be signed in straight away."
      error={error}
      footer={<AuthLink href="/login">Back to sign in</AuthLink>}
    >
      <form onSubmit={handleSubmit} noValidate>
        <div className="mb-4">
          <PasswordField
            id="password"
            label="New password"
            value={password}
            onChange={setPassword}
            autoComplete="new-password"
            enforceMinimum
          />
        </div>

        <div className="mb-5">
          <PasswordField
            id="confirm"
            label="Confirm new password"
            value={confirm}
            onChange={setConfirm}
            autoComplete="new-password"
            placeholder="Type it again"
          />
          {mismatch && (
            <p className="mt-1.5 text-[12px]" style={{ color: "var(--danger)" }}>
              Both passwords need to match.
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={!canSubmit || tooShort}
          className="btn btn-neon h-11 w-full text-[14px]"
        >
          {submitting ? "Saving…" : "Set new password"}
        </button>
      </form>
    </AuthCard>
  );
}
