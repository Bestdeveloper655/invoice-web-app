"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { AuthCard, AuthLink } from "@/components/AuthCard";
import { useAuth } from "@/components/AuthProvider";
import { isTooShort, PasswordField } from "@/components/PasswordField";
import { ApiError } from "@/lib/api";
import { login, signup } from "@/lib/auth";

/**
 * Shared sign-in / sign-up form.
 *
 * One component rather than two near-identical pages: the fields, the error
 * handling and the post-submit redirect are the same, and only the extra name
 * field and the copy differ.
 */
export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const isSignup = mode === "signup";
  const router = useRouter();
  const { setUser } = useAuth();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  // Only on signup. Blocking a short password at sign-in would lock out anyone
  // whose existing password predates the rule.
  const passwordTooShort = isSignup && isTooShort(password);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (submitting) return;
    setError(null);
    setSubmitting(true);
    try {
      const user = isSignup
        ? await signup({ email, password, name: name.trim() })
        : await login({ email, password });
      setUser(user);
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

  return (
    <AuthCard
      title={isSignup ? "Create your account" : "Welcome back"}
      lead={
        isSignup
          ? "Keep your invoice history, save clients, and use the AI features."
          : "Sign in to reach your invoices and saved clients."
      }
      error={error}
      footer={
        <>
          {isSignup ? "Already have an account? " : "New here? "}
          <AuthLink href={isSignup ? "/login" : "/signup"}>
            {isSignup ? "Sign in" : "Create a free account"}
          </AuthLink>
        </>
      }
    >
      <form onSubmit={handleSubmit} noValidate>
        {isSignup && (
          <div className="mb-4">
            <label className="input-label" htmlFor="name">
              Your name
            </label>
            <input
              id="name"
              className="input"
              autoComplete="name"
              placeholder="Muhammad Ali"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
        )}

        <div className="mb-4">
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

        <div className="mb-5">
          <PasswordField
            id="password"
            label="Password"
            value={password}
            onChange={setPassword}
            autoComplete={isSignup ? "new-password" : "current-password"}
            placeholder={isSignup ? undefined : "Your password"}
            enforceMinimum={isSignup}
          />
          {!isSignup && (
            <p className="mt-2 text-right text-[12.5px]">
              <Link
                href="/forgot-password"
                className="underline-offset-2 hover:underline"
                style={{ color: "var(--form-label)" }}
              >
                Forgot your password?
              </Link>
            </p>
          )}
        </div>

        <button
          type="submit"
          disabled={submitting || passwordTooShort}
          className="btn btn-neon h-11 w-full text-[14px]"
        >
          {submitting
            ? isSignup
              ? "Creating account…"
              : "Signing in…"
            : isSignup
              ? "Create account"
              : "Sign in"}
        </button>
      </form>
    </AuthCard>
  );
}
