"use client";

import Link from "next/link";
import { useState } from "react";

import { useAuth } from "@/components/AuthProvider";
import { Notice } from "@/components/Notice";
import { ScheduleFields } from "@/components/ScheduleFields";
import { messageFor } from "@/lib/api";
import { localDate } from "@/lib/invoice/defaults";
import type { Invoice } from "@/lib/invoice/types";
import { createSchedule, type Schedule, type ScheduleBody } from "@/lib/saved";

/** Set an invoice to be made again on a schedule. */
export function RepeatPanel({
  invoice,
  saveFirst,
}: {
  invoice: Invoice;
  saveFirst: () => Promise<string | null>;
}) {
  const { config } = useAuth();
  const [body, setBody] = useState<ScheduleBody>({
    frequency: "monthly",
    // This one is already made, so the first copy is next month's.
    starts_on: localDate({ months: 1 }),
    email_to: (config.email && invoice.client.email) || null,
  });
  const [made, setMade] = useState<Schedule | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (made) {
    return (
      <Notice tone="info" className="mt-3">
        The next invoice will be made on {made.next_run_at}
        {made.email_to ? ` and emailed to ${made.email_to}` : ""}.{" "}
        <Link href="/recurring" className="font-semibold underline underline-offset-2">
          See all recurring invoices
        </Link>
      </Notice>
    );
  }

  return (
    <form
      className="mt-3 space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setBusy(true);
        setError(null);
        try {
          const id = await saveFirst();
          if (id) setMade(await createSchedule(id, body));
        } catch (err) {
          setError(messageFor(err));
        } finally {
          setBusy(false);
        }
      }}
    >
      <ScheduleFields value={body} onChange={setBody} canEmail={config.email} />
      {error && <Notice tone="error">{error}</Notice>}
      <button type="submit" disabled={busy} className="btn btn-primary">
        {busy ? "Saving…" : "Start repeating"}
      </button>
    </form>
  );
}
