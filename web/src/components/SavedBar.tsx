"use client";

import { useState } from "react";

import { useAuth } from "@/components/AuthProvider";
import { Notice } from "@/components/Notice";
import { messageFor } from "@/lib/api";
import { emailInvoice, setInvoiceStatus, shareUrl, type InvoiceStatus } from "@/lib/saved";

type Saved = { id: string; ownerId: string; status: InvoiceStatus; shareToken: string };

/**
 * What can be done with an invoice once it is on the account: mark it, share
 * it, email it.
 */
export function SavedBar({
  saved,
  clientEmail,
  onSaved,
  saveFirst,
}: {
  saved: Saved;
  clientEmail: string;
  onSaved: (saved: Saved) => void;
  /** Save any edits, so what goes out is what is on screen. */
  saveFirst: () => Promise<Saved | null>;
}) {
  const { config } = useAuth();
  const [busy, setBusy] = useState(false);
  const [emailing, setEmailing] = useState(false);
  const [to, setTo] = useState("");
  const [message, setMessage] = useState<{ tone: "error" | "info"; text: string } | null>(
    null,
  );

  async function run(action: () => Promise<string | null>) {
    setBusy(true);
    setMessage(null);
    try {
      const text = await action();
      if (text) setMessage({ tone: "info", text });
    } catch (err) {
      setMessage({ tone: "error", text: messageFor(err) });
    } finally {
      setBusy(false);
    }
  }

  const changeStatus = (status: Exclude<InvoiceStatus, "overdue">) =>
    run(async () => {
      const updated = await setInvoiceStatus(saved.id, status);
      onSaved({ ...saved, status: updated.status });
      return null;
    });

  const copyLink = () =>
    run(async () => {
      const current = await saveFirst();
      if (!current) return null;
      const url = shareUrl(current.shareToken);
      try {
        await navigator.clipboard.writeText(url);
        return "Link copied. Anyone who has it can view this invoice.";
      } catch {
        // Blocked by the browser. Show it so it can be copied by hand.
        return url;
      }
    });

  const send = (e: React.FormEvent) => {
    e.preventDefault();
    run(async () => {
      const current = await saveFirst();
      if (!current) return null;
      const { remaining } = await emailInvoice(current.id, to.trim());
      if (current.status === "draft") onSaved({ ...current, status: "sent" });
      setEmailing(false);
      return `Sent to ${to.trim()}. ${remaining} invoice ${
        remaining === 1 ? "email" : "emails"
      } left this month.`;
    });
  };

  return (
    <div className="panel px-4 py-3 text-[13px]">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <label className="flex items-center gap-2 text-text-muted">
          Status
          <select
            value={saved.status === "overdue" ? "sent" : saved.status}
            disabled={busy}
            onChange={(e) => changeStatus(e.target.value as "draft" | "sent" | "paid")}
            className="input h-[2.25rem] w-auto px-2 py-0 text-[13px]"
          >
            <option value="draft">Draft</option>
            <option value="sent">Sent</option>
            <option value="paid">Paid</option>
          </select>
        </label>
        {saved.status === "overdue" && (
          <span style={{ color: "var(--danger)" }}>Past its due date</span>
        )}

        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
          <button type="button" onClick={copyLink} disabled={busy} className="btn btn-ghost">
            Copy link
          </button>
          {config.email && (
            <button
              type="button"
              aria-expanded={emailing}
              onClick={() => {
                setTo((current) => current || clientEmail);
                setEmailing((open) => !open);
              }}
              className="btn btn-ghost"
            >
              Email to client
            </button>
          )}
        </div>
      </div>

      {emailing && (
        <form onSubmit={send} className="mt-3 flex flex-wrap items-center gap-2">
          <input
            type="email"
            required
            autoFocus
            aria-label="Client's email address"
            placeholder="client@example.com"
            value={to}
            onChange={(e) => setTo(e.target.value)}
            className="input min-w-0 flex-1"
          />
          <button type="submit" disabled={busy} className="btn btn-neon">
            {busy ? "Sending…" : "Send invoice"}
          </button>
        </form>
      )}

      {message && (
        <Notice tone={message.tone} className="mt-3 break-words">
          {message.text}
        </Notice>
      )}
    </div>
  );
}
