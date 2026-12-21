"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { useAuth } from "@/components/AuthProvider";
import { Notice } from "@/components/Notice";
import { messageFor } from "@/lib/api";
import { fetchMe } from "@/lib/auth";
import {
  cancelPlan,
  fetchBilling,
  keepPlan,
  portalLink,
  type BillingStatus,
} from "@/lib/billing";

/** Which plan they are on, and changing it. */
export function PlanSettings() {
  const { setUser } = useAuth();
  const [billing, setBilling] = useState<BillingStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchBilling()
      .then((found) => !cancelled && setBilling(found))
      .catch((err) => !cancelled && setError(messageFor(err)));
    return () => {
      cancelled = true;
    };
  }, []);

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

  const change = (action: () => Promise<BillingStatus>) =>
    run(async () => {
      setBilling(await action());
      // Cancelling an unpaid plan ends Pro there and then.
      const me = await fetchMe();
      if (me) setUser(me);
    });

  if (!billing) {
    return error ? (
      <Notice tone="error">{error}</Notice>
    ) : (
      <p className="text-[13.5px]">Loading…</p>
    );
  }

  const paying = ["active", "ending", "past_due"].includes(billing.state);
  return (
    <>
      <p className="mb-4 text-[13.5px]" style={{ color: "var(--form-label)" }}>
        {describe(billing)}
      </p>
      {error && (
        <Notice tone="error" className="mb-4">
          {error}
        </Notice>
      )}
      <div className="flex flex-wrap gap-2">
        {billing.state === "none" && (
          <Link href="/pricing" className="btn btn-primary">
            See Pro
          </Link>
        )}
        {paying && (
          <button
            type="button"
            className={`btn ${billing.state === "past_due" ? "btn-primary" : "btn-ghost"}`}
            disabled={busy}
            onClick={() =>
              run(async () => {
                window.location.assign((await portalLink()).url);
              })
            }
          >
            {billing.state === "past_due" ? "Update my card" : "Card and receipts"}
          </button>
        )}
        {billing.state === "ending" && (
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => change(keepPlan)}
          >
            Keep Pro
          </button>
        )}
        {(billing.state === "active" || billing.state === "past_due") && (
          <button
            type="button"
            className="btn btn-quiet"
            disabled={busy}
            onClick={() => {
              const question =
                billing.state === "past_due"
                  ? "Cancel Pro? It ends straight away, because the last payment didn't go through."
                  : `Cancel Pro? You keep it until ${day(billing.date)}, and won't be charged again.`;
              if (window.confirm(question)) void change(cancelPlan);
            }}
          >
            Cancel Pro
          </button>
        )}
      </div>
    </>
  );
}

const day = (date: string | null) =>
  date
    ? new Date(date).toLocaleDateString(undefined, {
        day: "numeric",
        month: "long",
        year: "numeric",
      })
    : "the end of the period";

function describe({ state, interval, date }: BillingStatus): string {
  switch (state) {
    case "active":
      return `You're on Pro, paid ${interval === "year" ? "yearly" : "monthly"}. It renews on ${day(date)}.`;
    case "ending":
      return `You've cancelled. Pro stays on until ${day(date)}, and you won't be charged again.`;
    case "past_due":
      return `Your last payment didn't go through. Update your card by ${day(date)} to keep Pro.`;
    case "granted":
      return date
        ? `You have Pro, free of charge, until ${day(date)}.`
        : "You have Pro, free of charge.";
    case "none":
      return "You're on the free plan.";
  }
}
