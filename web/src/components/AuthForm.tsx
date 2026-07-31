"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { useAuth } from "@/components/AuthProvider";
import { ApiError } from "@/lib/api";
import { login, signup } from "@/lib/auth";

const MIN_PASSWORD = 8;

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
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const passwordTooShort = isSignup && password.length > 0 && password.length < MIN_PASSWORD;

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
    <div className="mx-auto w-full max-w-[420px]">
      <div className="form-card p-6 sm:p-8">
        <h1 className="display mb-1.5 text-[26px] font-extrabold tracking-[-0.01em]">
          {isSignup ? "Create your account" : "Welcome back"}
        </h1>
        <p className="mb-6 text-[13.5px]" style={{ color: "var(--form-label)" }}>
          {isSignup
            ? "Keep your invoice history, save clients, and use the AI features."
            : "Sign in to reach your invoices and saved clients."}
        </p>

        {error && (
          <div
            role="alert"
            className="mb-5 rounded-lg border px-3.5 py-2.5 text-[13px]"
            style={{
              background: "var(--danger-soft)",
              borderColor: "var(--danger)",
              color: "var(--danger)",
            }}
          >
            {error}
          </div>
        )}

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
            <label className="input-label" htmlFor="password">
              Password
            </label>
            <div className="relative">
              <input
                id="password"
                type={showPassword ? "text" : "password"}
                required
                minLength={isSignup ? MIN_PASSWORD : undefined}
                autoComplete={isSignup ? "new-password" : "current-password"}
                className="input pr-14"
                placeholder={isSignup ? `At least ${MIN_PASSWORD} characters` : "Your password"}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                aria-describedby={passwordTooShort ? "password-hint" : undefined}
              />
              <button
                type="button"
                onClick={() => setShowPassword((v) => !v)}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11.5px] font-medium"
                style={{ color: "var(--form-label)" }}
              >
                {showPassword ? "Hide" : "Show"}
              </button>
            </div>
            {passwordTooShort && (
              <p id="password-hint" className="mt-1.5 text-[12px]" style={{ color: "var(--danger)" }}>
                Use at least {MIN_PASSWORD} characters.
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

        <p className="mt-5 text-center text-[13px]" style={{ color: "var(--form-label)" }}>
          {isSignup ? "Already have an account? " : "New here? "}
          <Link
            href={isSignup ? "/login" : "/signup"}
            className="font-semibold underline-offset-2 hover:underline"
            style={{ color: "var(--form-focus)" }}
          >
            {isSignup ? "Sign in" : "Create a free account"}
          </Link>
        </p>
      </div>

      <p className="mt-4 text-center text-[12.5px] text-text-faint">
        You can keep making invoices without an account —{" "}
        <Link href="/" className="underline underline-offset-2 hover:text-text">
          go back
        </Link>
        .
      </p>
    </div>
  );
}
