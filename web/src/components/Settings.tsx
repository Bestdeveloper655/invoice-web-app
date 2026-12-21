"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";

import { ApiKeySettings } from "@/components/ApiKeySettings";
import { useAuth } from "@/components/AuthProvider";
import { Notice } from "@/components/Notice";
import { PlanSettings } from "@/components/PlanSettings";
import { LogoField, PartyFields } from "@/components/SenderFields";
import { SignedIn } from "@/components/SignedIn";
import { TeamSettings } from "@/components/TeamSettings";
import { messageFor } from "@/lib/api";
import { deleteAccount, exportData, updateMe, type User } from "@/lib/auth";
import { clearLocalDraft } from "@/lib/useInvoice";

export function Settings() {
  return (
    <SignedIn prompt="Settings need an account.">
      {(user) => (
        <div className="mx-auto max-w-[720px] space-y-5">
          <Details user={user} />
          {!user.team_owner && (
            <Section title="Plan">
              <PlanSettings />
            </Section>
          )}
          <Section title="Team">
            <TeamSettings user={user} />
          </Section>
          {!user.team_owner && (
            <Section title="API keys">
              <ApiKeySettings isPro={user.plan === "pro"} />
            </Section>
          )}
          <YourData />
          <DeleteAccount user={user} />
        </div>
      )}
    </SignedIn>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="form-card p-6">
      <h2 className="mb-4 text-[17px] font-extrabold">{title}</h2>
      {children}
    </section>
  );
}

function Details({ user }: { user: User }) {
  const { setUser } = useAuth();
  // The business details shown to a team member are the owner's to change.
  const member = user.team_owner !== null;
  const [name, setName] = useState(user.name);
  const [sender, setSender] = useState(user.sender);
  const [logo, setLogo] = useState(user.logo_data_uri);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ tone: "error" | "info"; text: string } | null>(
    null,
  );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setResult(null);
    try {
      setUser(
        await updateMe(member ? { name } : { name, sender, logo_data_uri: logo }),
      );
      setResult({
        tone: "info",
        text: member ? "Saved." : "Saved. New invoices will start with these details.",
      });
    } catch (err) {
      setResult({ tone: "error", text: messageFor(err) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Section title="Your details">
      <form onSubmit={handleSubmit} className="space-y-5">
        <div>
          <label className="input-label" htmlFor="profile-name">
            Your name
          </label>
          <input
            id="profile-name"
            className="input"
            maxLength={200}
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <p className="mt-1.5 text-[12px]" style={{ color: "var(--form-label)" }}>
            Signed in as {user.email}
          </p>
        </div>
        {!member && (
          <>
            <PartyFields
              label="Business details for new invoices"
              hint="Your name or company"
              idPrefix="profile"
              party={sender}
              onChange={(patch) => setSender((s) => ({ ...s, ...patch }))}
            />
            <div>
              <span className="input-label">Logo</span>
              <LogoField value={logo} onChange={setLogo} />
            </div>
          </>
        )}
        {result && <Notice tone={result.tone}>{result.text}</Notice>}
        <button type="submit" disabled={busy} className="btn btn-primary">
          {busy ? "Saving…" : "Save details"}
        </button>
      </form>
    </Section>
  );
}

function YourData() {
  const [error, setError] = useState<string | null>(null);
  return (
    <Section title="Your data">
      <p className="mb-4 text-[13.5px]" style={{ color: "var(--form-label)" }}>
        Download everything stored on your account, including all of your invoices, as one
        file.
      </p>
      {error && (
        <Notice tone="error" className="mb-4">
          {error}
        </Notice>
      )}
      <button
        type="button"
        className="btn btn-ghost"
        onClick={() => {
          setError(null);
          exportData().catch((err) => setError(messageFor(err)));
        }}
      >
        Download my data
      </button>
    </Section>
  );
}

function DeleteAccount({ user }: { user: User }) {
  const [open, setOpen] = useState(false);
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await deleteAccount(confirm);
      clearLocalDraft();
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- reloads to drop everything in memory
      window.location.assign("/");
    } catch (err) {
      setError(messageFor(err));
      setBusy(false);
    }
  }

  return (
    <Section title="Delete account">
      <p className="mb-4 text-[13.5px]" style={{ color: "var(--form-label)" }}>
        Deletes your account, invoices and clients straight away. Links you shared stop
        working, anyone on your team loses access, and a paid plan is cancelled without a
        refund. This can&apos;t be undone.
      </p>
      {!open ? (
        <button type="button" className="btn btn-ghost" onClick={() => setOpen(true)}>
          Delete my account
        </button>
      ) : (
        <form onSubmit={handleSubmit} className="space-y-3">
          <label className="input-label" htmlFor="delete-confirm">
            {user.has_password
              ? "Enter your password to confirm"
              : `Type ${user.email} to confirm`}
          </label>
          <input
            id="delete-confirm"
            type={user.has_password ? "password" : "text"}
            autoComplete={user.has_password ? "current-password" : "off"}
            required
            className="input"
            value={confirm}
            onChange={(e) => setConfirm(e.target.value)}
          />
          {user.has_password && (
            <Link href="/forgot-password" className="block text-[12.5px] underline">
              Forgot your password?
            </Link>
          )}
          {error && <Notice tone="error">{error}</Notice>}
          <div className="flex gap-2">
            <button type="button" className="btn btn-quiet" onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy || !confirm}
              className="btn border-current disabled:opacity-50"
              style={{ color: "var(--danger)" }}
            >
              {busy ? "Deleting…" : "Delete everything"}
            </button>
          </div>
        </form>
      )}
    </Section>
  );
}
