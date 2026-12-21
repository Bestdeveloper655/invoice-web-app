"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { Notice } from "@/components/Notice";
import { messageFor } from "@/lib/api";
import type { User } from "@/lib/auth";
import {
  cancelInvite,
  fetchTeam,
  inviteMember,
  leaveTeam,
  removeMember,
  type Team,
} from "@/lib/team";
import { clearLocalDraft } from "@/lib/useInvoice";

export function TeamSettings({ user }: { user: User }) {
  if (user.team_owner) return <Membership owner={user.team_owner} />;
  if (user.plan !== "pro") {
    return (
      <p className="text-[13.5px]" style={{ color: "var(--form-label)" }}>
        With{" "}
        <Link href="/pricing" className="underline underline-offset-2">
          Pro
        </Link>{" "}
        you can invite people to work on your invoices with you.
      </p>
    );
  }
  return <OwnTeam />;
}

function Membership({ owner }: { owner: string }) {
  const [error, setError] = useState<string | null>(null);
  return (
    <>
      <p className="mb-4 text-[13.5px]" style={{ color: "var(--form-label)" }}>
        You are working in {owner}&apos;s account. Your own invoices are kept, and come back
        if you leave.
      </p>
      {error && (
        <Notice tone="error" className="mb-4">
          {error}
        </Notice>
      )}
      <button
        type="button"
        className="btn btn-ghost"
        onClick={async () => {
          if (!window.confirm(`Leave ${owner}'s team?`)) return;
          try {
            await leaveTeam();
            clearLocalDraft();
            // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- reloads to drop the team's data
            window.location.assign("/settings");
          } catch (err) {
            setError(messageFor(err));
          }
        }}
      >
        Leave team
      </button>
    </>
  );
}

function OwnTeam() {
  const [team, setTeam] = useState<Team | null>(null);
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [invited, setInvited] = useState<{ email: string; url: string; emailed: boolean } | null>(
    null,
  );

  useEffect(() => {
    let cancelled = false;
    fetchTeam()
      .then((found) => !cancelled && setTeam(found))
      .catch((err) => !cancelled && setError(messageFor(err)));
    return () => {
      cancelled = true;
    };
  }, []);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      setTeam(await fetchTeam());
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  const full = team !== null && team.members.length + team.invites.length >= team.limit;

  return (
    <>
      <p className="mb-4 text-[13.5px]" style={{ color: "var(--form-label)" }}>
        People you add can see and change all of your invoices and clients. They can&apos;t
        change your business details, your plan, or who is on the team.
        {team && ` You can add up to ${team.limit}.`}
      </p>

      {team && team.members.length + team.invites.length > 0 && (
        <ul className="mb-4 divide-y divide-border text-[13.5px]">
          {team.members.map((m) => (
            <li key={m.id} className="flex items-center gap-3 py-2">
              <span className="min-w-0 flex-1 truncate">
                {m.name ? `${m.name} (${m.email})` : m.email}
              </span>
              <button
                type="button"
                className="row-btn"
                disabled={busy}
                aria-label={`Remove ${m.email}`}
                onClick={() => {
                  if (window.confirm(`Remove ${m.email} from your team?`)) {
                    void run(() => removeMember(m.id));
                  }
                }}
              >
                Remove
              </button>
            </li>
          ))}
          {team.invites.map((i) => (
            <li key={i.id} className="flex items-center gap-3 py-2">
              <span className="min-w-0 flex-1 truncate">
                {i.email}{" "}
                <span style={{ color: "var(--form-label)" }}>
                  · invited, expires {i.expires_at.slice(0, 10)}
                </span>
              </span>
              <button
                type="button"
                className="row-btn"
                disabled={busy}
                aria-label={`Cancel the invitation to ${i.email}`}
                onClick={() => run(() => cancelInvite(i.id))}
              >
                Cancel
              </button>
            </li>
          ))}
        </ul>
      )}

      {error && (
        <Notice tone="error" className="mb-4">
          {error}
        </Notice>
      )}
      {invited && (
        <Notice tone="info" className="mb-4 break-words">
          {invited.emailed
            ? `Invitation sent to ${invited.email}. You can also give them this link:`
            : `Give this link to ${invited.email}. It is only shown once:`}
          <br />
          <code>{invited.url}</code>
        </Notice>
      )}

      <form
        className="flex flex-wrap gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          void run(async () => {
            setInvited(await inviteMember(email.trim()));
            setEmail("");
          });
        }}
      >
        <input
          type="email"
          required
          aria-label="Email address to invite"
          placeholder="colleague@example.com"
          className="input min-w-0 flex-1"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <button type="submit" className="btn btn-primary" disabled={busy || full}>
          Invite
        </button>
      </form>
    </>
  );
}
