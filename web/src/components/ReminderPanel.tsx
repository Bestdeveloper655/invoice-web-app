"use client";

import { useState } from "react";

import { Notice } from "@/components/Notice";
import { writeReminder } from "@/lib/ai";
import { messageFor } from "@/lib/api";

/**
 * Draft a payment reminder with AI.
 *
 * It ends at the user's own email app on purpose. A message about money should
 * be read by a person before a customer gets it, and it should come from them.
 */
export function ReminderPanel({
  to,
  remaining,
  onRemaining,
  saveFirst,
}: {
  to: string;
  remaining: number;
  onRemaining: (remaining: number) => void;
  saveFirst: () => Promise<string | null>;
}) {
  const [tone, setTone] = useState<"friendly" | "firm">("friendly");
  const [draft, setDraft] = useState<{ subject: string; body: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ tone: "error" | "info"; text: string } | null>(null);

  async function write() {
    setBusy(true);
    setNote(null);
    try {
      const id = await saveFirst();
      if (!id) return;
      const { subject, body, quota_remaining } = await writeReminder(id, tone);
      setDraft({ subject, body });
      onRemaining(quota_remaining);
    } catch (err) {
      setNote({ tone: "error", text: messageFor(err) });
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!draft) return;
    try {
      await navigator.clipboard.writeText(`${draft.subject}\n\n${draft.body}`);
      setNote({ tone: "info", text: "Copied." });
    } catch {
      setNote({ tone: "error", text: "Your browser blocked copying. Select the text instead." });
    }
  }

  const mailto =
    draft &&
    `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(draft.subject)}&body=${encodeURIComponent(draft.body)}`;

  return (
    <div className="mt-3 space-y-3">
      <div className="flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="input-label">Tone</span>
          <select
            className="input w-auto"
            value={tone}
            onChange={(e) => setTone(e.target.value as "friendly" | "firm")}
          >
            <option value="friendly">Friendly</option>
            <option value="firm">Firm</option>
          </select>
        </label>
        <button
          type="button"
          onClick={write}
          disabled={busy || remaining <= 0}
          className="btn btn-primary"
        >
          {busy ? "Writing…" : draft ? "Write another" : "Write it"}
        </button>
        <span className="pb-2 text-[12px] text-text-muted">
          {remaining > 0
            ? `Uses 1 of your ${remaining} remaining AI uses.`
            : "You have no AI uses left."}
        </span>
      </div>

      {draft && mailto && (
        <>
          <label className="block">
            <span className="input-label">Subject</span>
            <input
              className="input"
              dir="auto"
              value={draft.subject}
              onChange={(e) => setDraft({ ...draft, subject: e.target.value })}
            />
          </label>
          <label className="block">
            <span className="input-label">Message</span>
            <textarea
              className="input"
              rows={9}
              dir="auto"
              value={draft.body}
              onChange={(e) => setDraft({ ...draft, body: e.target.value })}
            />
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <a href={mailto} className="btn btn-primary">
              Open in my email app
            </a>
            <button type="button" onClick={copy} className="btn btn-ghost">
              Copy
            </button>
            <span className="text-[12px] text-text-muted">
              Read it through first. Nothing is sent from here.
            </span>
          </div>
        </>
      )}
      {note && <Notice tone={note.tone}>{note.text}</Notice>}
    </div>
  );
}
