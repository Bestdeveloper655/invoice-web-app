"use client";

import { useState } from "react";

import { AuthCard, AuthLink } from "@/components/AuthCard";
import { ApiError } from "@/lib/api";
import { forgotPassword } from "@/lib/auth";

/**
 * Request a reset link.
 *
 * On success this says the same thing whether or not the address is
 * registered, because the server refuses to tell it apart. Saying "no account
 * with that email" would be friendlier and would also hand anyone a way to
 * check which addresses have accounts here.
 */
export function ForgotPasswordForm() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      await forgotPassword({ email });
      setSent(true);
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Could not reach the server. Is the API running on port 8000?",
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (sent) {
    return (
      <AuthCard
        title="Check your inbox"
        lead={`If ${email} has an account, a link to choose a new password is on its way.`}
        footer={<AuthLink href="/login">Back to sign in</AuthLink>}
      >
        <div
          className="rounded-lg border px-3.5 py-3 text-[13px]"
          style={{
            borderColor: "var(--form-border)",
            color: "var(--form-label)",
          }}
        >
          <p>The link works once and expires in an hour.</p>
          <p className="mt-2">
            Nothing arrived? Check spam, then{" "}
            <button
              type="button"
              onClick={() => setSent(false)}
              className="font-semibold underline underline-offset-2"
              style={{ color: "var(--form-focus)" }}
            >
              try again
            </button>
            .
          </p>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Reset your password"
      lead="Enter the email on your account and we'll send a link to set a new password."
      error={error}
      footer={
        <>
          Remembered it? <AuthLink href="/login">Sign in</AuthLink>
        </>
      }
    >
      <form onSubmit={handleSubmit} noValidate>
        <div className="mb-5">
          <label className="input-label" htmlFor="email">
            Email
          </label>
          <input
            id="email"
            type="email"
            required
            autoComplete="email"
            className="input"
            placeholder="you@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </div>

        <button
          type="submit"
          disabled={submitting || email.trim() === ""}
          className="btn btn-neon h-11 w-full text-[14px]"
        >
          {submitting ? "Sending…" : "Send reset link"}
        </button>
      </form>
    </AuthCard>
  );
}
