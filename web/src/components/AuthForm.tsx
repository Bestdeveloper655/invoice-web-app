"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSyncExternalStore, useState } from "react";

import { AuthCard, AuthLink } from "@/components/AuthCard";
import { useAuth } from "@/components/AuthProvider";
import { isTooShort, PasswordField } from "@/components/PasswordField";
import { count } from "@/lib/analytics";
import { messageFor } from "@/lib/api";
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
  const { setUser, config } = useAuth();
  const googleError = useGoogleError();
  const toPricing = useCameToPay();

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
      if (isSignup) count("Signup", window.location.origin);
      setUser(user);
      // `welcome` tells the editor to save the invoice they came in with.
      router.push(toPricing ? "/pricing" : isSignup ? "/?welcome=1" : "/");
    } catch (err) {
      setError(messageFor(err));
      setSubmitting(false);
    }
  }

  return (
    <AuthCard
      title={isSignup ? "Create your account" : "Welcome back"}
      lead={
        isSignup
          ? "Save your invoices, reuse your details, and try the AI features."
          : "Sign in to reach your saved invoices."
      }
      error={error ?? googleError}
      footer={
        <>
          {isSignup ? "Already have an account? " : "New here? "}
          <AuthLink
            href={`${isSignup ? "/login" : "/signup"}${toPricing ? "?next=pricing" : ""}`}
          >
            {isSignup ? "Sign in" : "Create a free account"}
          </AuthLink>
        </>
      }
    >
      {config.google && (
        <>
          <a href="/api/auth/google/start" className="btn btn-ghost h-11 w-full text-[14px]">
            Continue with Google
          </a>
          <p
            className="my-4 text-center text-[12px]"
            style={{ color: "var(--form-label)" }}
          >
            or use your email
          </p>
        </>
      )}

      <form onSubmit={handleSubmit}>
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
          className="btn btn-primary h-11 w-full text-[14px]"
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

const noop = () => () => {};

/** Why a Google sign-in came back here, from the address the API sent us to. */
function useGoogleError(): string | null {
  const outcome = useSyncExternalStore(
    noop,
    () => new URLSearchParams(window.location.search).get("google"),
    () => null,
  );
  if (outcome === "unverified") {
    return "Google hasn't verified that email address. Sign up with a password instead.";
  }
  return outcome ? "Google sign-in didn't finish. Try again." : null;
}

/** Sent here from the pricing page, which is where to go back to. */
function useCameToPay(): boolean {
  return useSyncExternalStore(
    noop,
    () => new URLSearchParams(window.location.search).get("next") === "pricing",
    () => false,
  );
}
