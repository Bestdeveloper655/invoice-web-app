"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

import { useAuth } from "@/components/AuthProvider";
import { Notice } from "@/components/Notice";
import { messageFor } from "@/lib/api";
import { fetchInvite, joinTeam } from "@/lib/team";
import { clearLocalDraft } from "@/lib/useInvoice";

/** Where an invitation link leads. */
export function JoinTeam() {
  const token = useSearchParams().get("token") ?? "";
  const { user, loading } = useAuth();
  const [invite, setInvite] = useState<{ owner_name: string; email: string } | null>(null);
  const [error, setError] = useState<string | null>(
    token ? null : "This link is incomplete. Open the whole link from your invitation.",
  );
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) return;
    let cancelled = false;
    fetchInvite(token)
      .then((found) => !cancelled && setInvite(found))
      .catch((err) => !cancelled && setError(messageFor(err)));
    return () => {
      cancelled = true;
    };
  }, [token]);

  async function accept() {
    setBusy(true);
    setError(null);
    try {
      await joinTeam(token);
      clearLocalDraft();
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- reloads into the team's account
      window.location.assign("/history");
    } catch (err) {
      setError(messageFor(err));
      setBusy(false);
    }
  }

  const rightPerson = user && invite && user.email === invite.email;

  return (
    <div className="panel mx-auto max-w-[560px] space-y-5 p-8 text-center text-[14px] text-text-muted">
      {error && <Notice tone="error">{error}</Notice>}
      {!invite && !error && <p>Loading…</p>}
      {invite && !loading && (
        <>
          <p>
            <strong className="text-text">{invite.owner_name}</strong> invited{" "}
            <strong className="text-text">{invite.email}</strong> to work on their invoices
            with them.
          </p>
          {rightPerson ? (
            <>
              <p>
                You&apos;ll see their invoices in place of your own. Yours are kept, and come
                back if you leave the team.
              </p>
              <button type="button" onClick={accept} disabled={busy} className="btn btn-primary">
                {busy ? "Joining…" : "Join the team"}
              </button>
            </>
          ) : user ? (
            <p>
              You&apos;re signed in as {user.email}. Log out, then open this link again and
              sign in as {invite.email}.
            </p>
          ) : (
            <>
              <p>
                Sign in or create an account with that email address, then open this link
                again.
              </p>
              <div className="flex flex-wrap justify-center gap-3">
                <Link href="/signup" className="btn btn-primary">
                  Create an account
                </Link>
                <Link href="/login" className="btn btn-ghost">
                  Sign in
                </Link>
              </div>
            </>
          )}
        </>
      )}
    </div>
  );
}
