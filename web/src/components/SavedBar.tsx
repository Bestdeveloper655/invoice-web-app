"use client";

import { useState } from "react";

import { useAuth } from "@/components/AuthProvider";
import { Notice } from "@/components/Notice";
import { ReminderPanel } from "@/components/ReminderPanel";
import { RepeatPanel } from "@/components/RepeatPanel";
import type { AiStatus } from "@/lib/ai";
import { messageFor } from "@/lib/api";
import {
  chosenStatus,
  KINDS,
  STATUS_LABELS,
  type DocumentStatus,
  type SettableStatus,
} from "@/lib/invoice/documents";
import type { Invoice } from "@/lib/invoice/types";
import {
  convertInvoice,
  emailInvoice,
  setInvoiceStatus,
  shareUrl,
  type SavedInvoice,
} from "@/lib/saved";

type Saved = { id: string; ownerId: string; status: DocumentStatus; shareToken: string };
type Panel = "email" | "repeat" | "remind";

/**
 * What can be done with a document once it is on the account: mark it, share
 * it, email it, repeat it, chase it, or turn it into something else.
 */
export function SavedBar({
  saved,
  invoice,
  isPro,
  ai,
  onAiRemaining,
  onConverted,
  onSaved,
  saveFirst,
  startWithEmail = false,
}: {
  saved: Saved;
  invoice: Invoice;
  isPro: boolean;
  ai: AiStatus | null;
  onAiRemaining: (remaining: number) => void;
  /** Show the new document made from this one. */
  onConverted: (made: SavedInvoice) => void;
  onSaved: (saved: Saved) => void;
  /** Save any edits, so what goes out is what is on screen. */
  saveFirst: () => Promise<Saved | null>;
  /** Open with the email form showing. */
  startWithEmail?: boolean;
}) {
  const { config } = useAuth();
  const [busy, setBusy] = useState(false);
  const [panel, setPanel] = useState<Panel | null>(
    startWithEmail && config.email ? "email" : null,
  );
  const [to, setTo] = useState(startWithEmail ? invoice.client.email : "");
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

  const kind = KINDS[invoice.type];
  const isInvoice = invoice.type === "invoice";
  const toggle = (which: Panel) => {
    setMessage(null);
    setPanel((current) => (current === which ? null : which));
  };

  const convert = () =>
    run(async () => {
      const current = await saveFirst();
      if (!current || !kind.convert) return null;
      onConverted(await convertInvoice(current.id, kind.convert.to));
      return null;
    });

  const changeStatus = (status: SettableStatus) =>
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
        return "Link copied. Anyone who has it can view this document.";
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
      setPanel(null);
      return `Sent to ${to.trim()}. ${remaining} ${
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
            value={chosenStatus(saved.status)}
            disabled={busy}
            onChange={(e) => changeStatus(e.target.value as SettableStatus)}
            className="input h-[2.25rem] w-auto text-[13px]"
          >
            {kind.statuses.map((status) => (
              <option key={status} value={status}>
                {STATUS_LABELS[status]}
              </option>
            ))}
          </select>
        </label>
        {saved.status === "overdue" && (
          <span style={{ color: "var(--danger)" }}>Past its due date</span>
        )}
        {saved.status === "expired" && (
          <span style={{ color: "var(--danger)" }}>No longer valid</span>
        )}

        <div className="flex flex-wrap items-center gap-2 sm:ml-auto">
          {kind.convert && (
            <button type="button" onClick={convert} disabled={busy} className="btn btn-ghost">
              {kind.convert.label}
            </button>
          )}
          {isInvoice && isPro && (
            <button
              type="button"
              aria-expanded={panel === "repeat"}
              onClick={() => toggle("repeat")}
              className="btn btn-ghost"
            >
              Repeat
            </button>
          )}
          {isInvoice && ai?.configured && saved.status !== "paid" && (
            <button
              type="button"
              aria-expanded={panel === "remind"}
              onClick={() => toggle("remind")}
              className="btn btn-ghost"
            >
              Write reminder
            </button>
          )}
          <button type="button" onClick={copyLink} disabled={busy} className="btn btn-ghost">
            Copy link
          </button>
          {config.email && (
            <button
              type="button"
              aria-expanded={panel === "email"}
              onClick={() => {
                setTo((current) => current || invoice.client.email);
                toggle("email");
              }}
              className="btn btn-ghost"
            >
              Email to client
            </button>
          )}
        </div>
      </div>

      {panel === "repeat" && (
        <RepeatPanel
          invoice={invoice}
          saveFirst={async () => (await saveFirst())?.id ?? null}
        />
      )}
      {panel === "remind" && (
        <ReminderPanel
          to={invoice.client.email}
          remaining={ai?.assist_remaining ?? 0}
          onRemaining={onAiRemaining}
          saveFirst={async () => (await saveFirst())?.id ?? null}
        />
      )}
      {panel === "email" && (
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
          <button type="submit" disabled={busy} className="btn btn-primary">
            {busy ? "Sending…" : `Send ${kind.label.toLowerCase()}`}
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
