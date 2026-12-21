"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { useAuth } from "@/components/AuthProvider";
import { Notice } from "@/components/Notice";
import { ScheduleFields } from "@/components/ScheduleFields";
import { SignedIn } from "@/components/SignedIn";
import { messageFor } from "@/lib/api";
import { formatAmount } from "@/lib/invoice/money";
import {
  deleteSchedule,
  FREQUENCIES,
  listSchedules,
  setScheduleActive,
  updateSchedule,
  type Schedule,
  type ScheduleBody,
} from "@/lib/saved";

export function Recurring() {
  return (
    <SignedIn prompt="Recurring invoices need an account.">
      {(user) =>
        user.plan === "pro" ? (
          <ScheduleList />
        ) : (
          <p className="panel mx-auto max-w-[560px] p-10 text-center text-[14px] text-text-muted">
            Recurring invoices are part of{" "}
            <Link href="/pricing" className="underline underline-offset-2">
              Pro
            </Link>
            . On a free account you can duplicate a past
            invoice from your history.
          </p>
        )
      }
    </SignedIn>
  );
}

function ScheduleList() {
  const [list, setList] = useState<Schedule[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listSchedules()
      .then((found) => !cancelled && setList(found))
      .catch((err) => !cancelled && setError(messageFor(err)));
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) {
    return (
      <Notice tone="error" className="mx-auto max-w-[560px] text-center">
        {error}
      </Notice>
    );
  }
  if (!list) return <p className="text-center text-[14px] text-text-muted">Loading…</p>;
  if (!list.length) {
    return (
      <div className="panel mx-auto max-w-[560px] p-10 text-center text-[14px] text-text-muted">
        Nothing repeats yet. Open an invoice from your history and choose Repeat.
        <div className="mt-5">
          <Link href="/history" className="btn btn-primary">
            Go to history
          </Link>
        </div>
      </div>
    );
  }
  return (
    <ul className="panel mx-auto max-w-[860px] divide-y divide-border">
      {list.map((schedule) => (
        <Row
          key={schedule.id}
          schedule={schedule}
          onChange={(changed) =>
            setList((all) => all && all.map((s) => (s.id === changed.id ? changed : s)))
          }
          onRemoved={() => setList((all) => all && all.filter((s) => s.id !== schedule.id))}
        />
      ))}
    </ul>
  );
}

function Row({
  schedule,
  onChange,
  onRemoved,
}: {
  schedule: Schedule;
  onChange: (schedule: Schedule) => void;
  onRemoved: () => void;
}) {
  const { config } = useAuth();
  const [editing, setEditing] = useState<ScheduleBody | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const frequency = FREQUENCIES.find((f) => f.value === schedule.frequency)?.label;

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="p-4 text-[13.5px]">
      <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
        <div className="min-w-0 flex-1 basis-[240px]">
          <Link
            href={`/?invoice=${schedule.invoice_id}`}
            className="block truncate font-semibold hover:underline"
          >
            {schedule.client_name || "No client name"} · {schedule.currency}{" "}
            {formatAmount(schedule.total_minor, schedule.currency)}
          </Link>
          <p className="text-text-muted">
            {frequency}, copied from {schedule.number}
          </p>
          <p className="text-text-muted">
            {schedule.active ? `Next on ${schedule.next_run_at}` : "Paused"}
            {schedule.email_to && ` · emailed to ${schedule.email_to}`}
          </p>
        </div>
        <div className="flex gap-1">
          <button
            type="button"
            className="row-btn"
            disabled={busy}
            onClick={() =>
              setEditing((open) =>
                open
                  ? null
                  : {
                      frequency: schedule.frequency,
                      starts_on: schedule.next_run_at,
                      email_to: schedule.email_to || null,
                    },
              )
            }
          >
            {editing ? "Cancel" : "Edit"}
          </button>
          <button
            type="button"
            className="row-btn"
            disabled={busy}
            onClick={() =>
              run(async () => onChange(await setScheduleActive(schedule.id, !schedule.active)))
            }
          >
            {schedule.active ? "Pause" : "Resume"}
          </button>
          <button
            type="button"
            className="row-btn"
            disabled={busy}
            onClick={() => {
              if (window.confirm("Stop repeating this? Invoices already made are kept.")) {
                void run(async () => {
                  await deleteSchedule(schedule.id);
                  onRemoved();
                });
              }
            }}
          >
            Delete
          </button>
        </div>
      </div>

      {editing && (
        <form
          className="mt-3 space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              onChange(await updateSchedule(schedule.id, editing));
              setEditing(null);
            });
          }}
        >
          <ScheduleFields value={editing} onChange={setEditing} canEmail={config.email} />
          <button type="submit" disabled={busy} className="btn btn-primary">
            Save changes
          </button>
        </form>
      )}
      {(error ?? schedule.last_error) && (
        <Notice tone="error" className="mt-3">
          {error ?? schedule.last_error}
        </Notice>
      )}
    </li>
  );
}
