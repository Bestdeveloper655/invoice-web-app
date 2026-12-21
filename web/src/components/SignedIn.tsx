"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { useAuth } from "@/components/AuthProvider";
import type { User } from "@/lib/auth";

/** Shows its children to a signed-in user, and a way in to everyone else. */
export function SignedIn({
  prompt,
  children,
}: {
  prompt: string;
  children: (user: User) => ReactNode;
}) {
  const { user, loading } = useAuth();

  if (user) return children(user);
  return (
    <div className="panel mx-auto max-w-[560px] p-10 text-center text-[14px] text-text-muted">
      {loading ? (
        "Loading…"
      ) : (
        <>
          <p>{prompt}</p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <Link href="/signup" className="btn btn-primary">
              Create a free account
            </Link>
            <Link href="/login" className="btn btn-ghost">
              Sign in
            </Link>
          </div>
        </>
      )}
    </div>
  );
}
