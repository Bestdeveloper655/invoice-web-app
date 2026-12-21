"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { useAuth } from "@/components/AuthProvider";
import { Notice } from "@/components/Notice";
import { ADS_ON } from "@/lib/ads";
import { count } from "@/lib/analytics";
import { messageFor } from "@/lib/api";
import { fetchMe } from "@/lib/auth";
import {
  CheckoutBlocked,
  fetchPlans,
  openCheckout,
  type Interval,
  type Plans,
} from "@/lib/billing";
import { withSymbol } from "@/lib/invoice/currencies";
import { formatAmount } from "@/lib/invoice/money";

type Outcome = "waiting" | "done" | "slow";

export function Pricing() {
  const router = useRouter();
  const { user, loading, isPro, setUser } = useAuth();
  const [plans, setPlans] = useState<Plans | null>(null);
  const [interval, setInterval] = useState<Interval>("year");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);

  useEffect(() => {
    let cancelled = false;
    fetchPlans()
      .then((found) => !cancelled && setPlans(found))
      .catch((err) => !cancelled && setError(messageFor(err)));
    return () => {
      cancelled = true;
    };
  }, []);

  /** Payment has gone through. Pro starts when the provider tells the server,
   *  which is usually within seconds. */
  async function waitForPro() {
    count("Upgrade", window.location.origin + "/pricing");
    setOutcome("waiting");
    for (let attempt = 0; attempt < 30; attempt++) {
      const me = await fetchMe().catch(() => null);
      if (me?.plan === "pro") {
        setUser(me);
        setOutcome("done");
        return;
      }
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
    setOutcome("slow");
  }

  // Back from Stripe's page. Only a message to wait: having this in the address
  // gives nobody anything.
  const waitRef = useRef(waitForPro);
  useEffect(() => {
    waitRef.current = waitForPro;
  });
  const returned = useRef(false);
  useEffect(() => {
    if (loading || returned.current) return;
    if (!new URLSearchParams(window.location.search).has("paid")) return;
    returned.current = true;
    router.replace("/pricing", { scroll: false });
    if (user) void waitRef.current();
  }, [loading, user, router]);

  async function buy() {
    setBusy(true);
    setError(null);
    try {
      await openCheckout(interval, () => void waitForPro());
    } catch (err) {
      setError(
        err instanceof CheckoutBlocked
          ? "The checkout couldn't load. If you use an ad blocker, allow paddle.com and try again."
          : messageFor(err),
      );
    } finally {
      setBusy(false);
    }
  }

  if (!plans) {
    return error ? (
      <Notice tone="error" className="mx-auto max-w-[560px] text-center">
        {error}
      </Notice>
    ) : (
      <p className="text-center text-[14px] text-text-muted">Loading…</p>
    );
  }

  const { prices, limits } = plans;
  const price = prices?.[interval];
  const money = (minor: number, currency: string) =>
    withSymbol(formatAmount(minor, currency).replace(/\.00$/, ""), currency);
  const saving =
    prices && prices.month.currency === prices.year.currency
      ? Math.round((1 - prices.year.amount_minor / (prices.month.amount_minor * 12)) * 100)
      : 0;

  const rows: Array<[string, string, string, string]> = [
    ...(ADS_ON ? [["Ads", "Yes", "Yes", "None"] as [string, string, string, string]] : []),
    ["PDF downloads", "Unlimited", "Unlimited", "Unlimited"],
    ["Quotes, credit notes, purchase orders", "Yes", "Yes", "Yes"],
    ["Saved documents", "None", `Latest ${limits.free_history}`, "Unlimited"],
    [
      "AI invoice readings (text, voice, photo, PDF)",
      "None",
      `${limits.free_ai} in total`,
      `${limits.pro_ai} a month, shared`,
    ],
    ["AI Improve and reminders", "None", `${limits.free_assist} a month`, "Included above"],
    [
      "Emails to clients",
      "None",
      `${limits.free_emails} a month`,
      `${limits.pro_emails} a month`,
    ],
    ["Designs, colours and fonts", "Standard", "Standard", "All"],
    ["Saved clients", "No", "No", "Yes"],
    ["Recurring invoices", "No", "No", "Yes"],
    ["Team", "No", "No", `You and ${limits.team_members} others`],
    ["API", "No", "No", "Yes"],
    ["“Made with” line on PDFs", "Yes", "Yes", "Removed"],
  ];

  return (
    <div className="mx-auto max-w-[860px] space-y-6">
      {outcome === "waiting" && (
        <Notice tone="info" className="text-center">
          Payment received. Turning on Pro…
        </Notice>
      )}
      {outcome === "done" && (
        <Notice tone="info" className="text-center">
          You&apos;re on Pro. Thank you!{" "}
          <Link href="/?new=1" className="font-semibold underline underline-offset-2">
            Make an invoice
          </Link>
        </Notice>
      )}
      {outcome === "slow" && (
        <Notice tone="info" className="text-center">
          Your payment went through, but Pro is taking longer than usual to turn on. It will
          switch on by itself, so check back in a few minutes. Please don&apos;t pay again.
        </Notice>
      )}
      {error && (
        <Notice tone="error" className="text-center">
          {error}
        </Notice>
      )}

      <section className="panel p-6 text-center sm:p-8">
        <h2 className="text-[22px] font-extrabold">Pro</h2>
        <p className="mt-1 text-[14px] text-text-muted">
          {ADS_ON ? "No ads, no limits, and your own design." : "No limits, and your own design."}
        </p>
        {prices && price ? (
          <>
            <div className="seg mt-4" role="group" aria-label="How often to pay">
              {(["month", "year"] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  aria-pressed={interval === value}
                  onClick={() => setInterval(value)}
                  className="px-4! py-1.5! text-[13px]!"
                >
                  {value === "month" ? "Monthly" : "Yearly"}
                  {value === "year" && saving > 0 && ` (save ${saving}%)`}
                </button>
              ))}
            </div>
            <p className="mt-4 text-[32px] font-bold leading-tight">
              {money(price.amount_minor, price.currency)}
              <span className="text-[15px] font-normal text-text-muted">
                {" "}
                a {interval}
              </span>
            </p>
            <p className="mt-1 text-[13px] text-text-muted">
              {price.tax === "included" && "Tax included. "}
              {price.tax === "may_be_added" &&
                "Tax may be added at checkout, depending on your country. "}
              Renews until you cancel.
            </p>
            <div className="mt-5">
              {loading || outcome === "waiting" || outcome === "slow" ? null : isPro ? (
                <Link href="/settings" className="btn btn-ghost">
                  You have Pro. Manage it in Settings
                </Link>
              ) : user ? (
                <button type="button" onClick={buy} disabled={busy} className="btn btn-primary">
                  {busy ? "Opening checkout…" : ADS_ON ? "Remove ads with Pro" : "Get Pro"}
                </button>
              ) : (
                <Link href="/signup?next=pricing" className="btn btn-primary">
                  Create an account to get Pro
                </Link>
              )}
            </div>
            <p className="mt-4 text-[12.5px] text-text-muted">
              Cancel any time in Settings and keep Pro until the end of what you paid for.
              Payment is handled by {plans.provider === "paddle" ? "Paddle" : "Stripe"}.
            </p>
          </>
        ) : (
          <p className="mt-3 text-[14px] text-text-muted">
            Pro isn&apos;t on sale yet. Everything in the free plan works today.
          </p>
        )}
      </section>

      <section className="panel overflow-x-auto p-4 sm:p-6">
        <table className="w-full text-left text-[13.5px]">
          <thead className="text-[12.5px] text-text-muted">
            <tr>
              <th className="pb-2 font-medium">
                <span className="sr-only">What you get</span>
              </th>
              {/* Left out on a phone, where three columns would push Pro off-screen. */}
              <th className="hidden pb-2 font-medium sm:table-cell">No account</th>
              <th className="pb-2 font-medium">Free account</th>
              <th className="pb-2 font-medium">Pro</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([name, guest, free, pro]) => (
              <tr key={name} className="border-t border-border">
                <th scope="row" className="py-2.5 pr-4 font-medium">
                  {name}
                </th>
                <td className="hidden py-2.5 pr-4 text-text-muted sm:table-cell">{guest}</td>
                <td className="py-2.5 pr-4 text-text-muted">{free}</td>
                <td className="py-2.5 font-medium">{pro}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
