"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { Notice } from "@/components/Notice";
import { SignedIn } from "@/components/SignedIn";
import {
  fetchStats,
  fetchUsers,
  setPlan,
  type AdminStats,
  type AdminUser,
} from "@/lib/admin";
import { messageFor } from "@/lib/api";

const PAGE = 25;

const FEATURES: Record<string, string> = {
  extract: "Invoice from text",
  extract_file: "Invoice from photo or PDF",
  rewrite: "Improve description",
  reminder: "Payment reminder",
};

const EVENTS: Record<string, string> = {
  signup: "Sign-ups",
  pdf_downloaded: "PDFs downloaded",
  document_saved: "Documents saved",
  document_emailed: "Documents emailed",
  link_opened: "Shared links opened",
  upgraded: "Upgrades to Pro",
};

const SUBSCRIPTIONS: Record<string, string> = {
  active: "Paying",
  trialing: "On trial",
  past_due: "Payment failed",
  paused: "Paused",
  canceled: "Cancelled",
  unpaid: "Unpaid",
  incomplete: "Not finished",
  incomplete_expired: "Not finished",
};

/** Single AI calls cost a fraction of a cent, so small sums keep more digits. */
const usd = (value: string) => {
  const digits = Number(value) > 0 && Number(value) < 1 ? 4 : 2;
  return `$${Number(value).toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;
};

/** The server checks admin rights on every request; this only picks a screen. */
export function AdminDashboard() {
  return (
    <SignedIn prompt="Sign in with an admin account.">
      {(user) =>
        user.is_admin ? (
          <div className="mx-auto max-w-[1200px] space-y-6">
            <Stats />
            <Users />
          </div>
        ) : (
          <p className="text-center text-[14px] text-text-muted">
            This page is for admins.
          </p>
        )
      }
    </SignedIn>
  );
}

function Tile({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="panel p-5">
      <div className="text-[12.5px] text-text-muted">{label}</div>
      <div className="mt-1 text-[28px] font-semibold leading-tight">{value}</div>
      <div className="mt-1 text-[12.5px] text-text-muted">{note}</div>
    </div>
  );
}

function Stats() {
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetchStats()
      .then(setStats)
      .catch((err) => setError(messageFor(err)));
  }, []);

  if (error) return <Notice tone="error">{error}</Notice>;
  if (!stats) return <p className="text-center text-[14px] text-text-muted">Loading…</p>;

  const count = (n: number) => n.toLocaleString("en-US");
  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile
          label="Users"
          value={count(stats.users)}
          note={`${count(stats.new_users_30d)} joined in the last 30 days`}
        />
        <Tile
          label="On Pro"
          value={count(stats.pro_users)}
          note={`${count(stats.paying_users)} of them paying`}
        />
        <Tile
          label="Saved invoices"
          value={count(stats.invoices)}
          note={`${count(stats.invoices_30d)} in the last 30 days`}
        />
        <Tile
          label="AI cost this month"
          value={usd(stats.ai_cost_month_usd)}
          note={`${usd(stats.ai_cost_total_usd)} since launch`}
        />
      </div>

      {stats.events_30d.length > 0 && (
        <div className="panel overflow-x-auto p-5">
          <h2 className="mb-3 text-[15px] font-semibold">Activity in the last 30 days</h2>
          <table className="w-full text-left text-[13.5px]">
            <thead className="text-[12.5px] text-text-muted">
              <tr>
                <th className="pb-2 font-medium">What</th>
                <th className="pb-2 text-right font-medium">Times</th>
                <th className="pb-2 text-right font-medium">By guests</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {stats.events_30d.map((row) => (
                <tr key={row.name} className="border-t border-border">
                  <td className="py-2">{EVENTS[row.name] ?? row.name}</td>
                  <td className="py-2 text-right">{count(row.total)}</td>
                  <td className="py-2 text-right">{count(row.guests)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {stats.ai_by_feature_month.length > 0 && (
        <div className="panel overflow-x-auto p-5">
          <h2 className="mb-3 text-[15px] font-semibold">AI use this month</h2>
          <table className="w-full text-left text-[13.5px]">
            <thead className="text-[12.5px] text-text-muted">
              <tr>
                <th className="pb-2 font-medium">Feature</th>
                <th className="pb-2 text-right font-medium">Uses</th>
                <th className="pb-2 text-right font-medium">Failed</th>
                <th className="pb-2 text-right font-medium">Cost</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {stats.ai_by_feature_month.map((row) => (
                <tr key={row.feature} className="border-t border-border">
                  <td className="py-2">{FEATURES[row.feature] ?? row.feature}</td>
                  <td className="py-2 text-right">{count(row.calls)}</td>
                  <td className="py-2 text-right">{count(row.failed)}</td>
                  <td className="py-2 text-right">{usd(row.cost_usd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

function Users() {
  const [q, setQ] = useState("");
  const [offset, setOffset] = useState(0);
  const [page, setPage] = useState<{ items: AdminUser[]; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef(0);

  const load = useCallback(async () => {
    const ticket = ++latest.current;
    try {
      const found = await fetchUsers(q, offset, PAGE);
      if (ticket === latest.current) setPage(found);
    } catch (err) {
      if (ticket === latest.current) setError(messageFor(err));
    }
  }, [q, offset]);

  useEffect(() => {
    const timer = setTimeout(load, q ? 250 : 0);
    return () => clearTimeout(timer);
  }, [load, q]);

  return (
    <div className="panel p-5">
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <h2 className="text-[15px] font-semibold">Users</h2>
        <input
          type="search"
          aria-label="Search users by email or name"
          placeholder="Search by email or name"
          className="input sm:ml-auto sm:max-w-[280px]"
          value={q}
          onChange={(e) => {
            setQ(e.target.value);
            setOffset(0);
          }}
        />
      </div>
      {error && (
        <Notice tone="error" className="mb-4">
          {error}
        </Notice>
      )}

      <div className="overflow-x-auto">
        <table className="w-full min-w-[900px] text-left text-[13.5px]">
          <thead className="text-[12.5px] text-text-muted">
            <tr>
              <th className="pb-2 font-medium">User</th>
              <th className="pb-2 font-medium">Joined</th>
              <th className="pb-2 text-right font-medium">Invoices</th>
              <th className="pb-2 text-right font-medium">AI uses</th>
              <th className="pb-2 pr-6 text-right font-medium">AI cost</th>
              <th className="pb-2 pr-6 font-medium">Subscription</th>
              <th className="pb-2 font-medium">Plan you give them</th>
            </tr>
          </thead>
          <tbody className="tabular-nums">
            {page?.items.map((user) => (
              <tr key={user.id} className="border-t border-border align-top">
                <td className="max-w-[260px] py-3 pr-4">
                  <div className="truncate font-medium">{user.email}</div>
                  <div className="truncate text-text-muted">
                    {[user.name, user.is_admin && "Admin", user.auth_provider === "google" && "Google"]
                      .filter(Boolean)
                      .join(" · ")}
                  </div>
                </td>
                <td className="py-3">{user.created_at.slice(0, 10)}</td>
                <td className="py-3 text-right">{user.invoices}</td>
                <td className="py-3 text-right">{user.ai_calls}</td>
                <td className="py-3 pr-6 text-right">{usd(user.ai_cost_usd)}</td>
                <td className="py-3 pr-6">
                  {user.subscription ? SUBSCRIPTIONS[user.subscription] : "None"}
                  {user.paid_until && (
                    <div className="text-text-muted">to {user.paid_until.slice(0, 10)}</div>
                  )}
                </td>
                <td className="py-2">
                  <PlanEditor
                    key={`${user.plan}${user.plan_expires_at}`}
                    user={user}
                    onChange={(changed) =>
                      setPage(
                        (p) =>
                          p && {
                            ...p,
                            items: p.items.map((u) => (u.id === changed.id ? changed : u)),
                          },
                      )
                    }
                    onError={setError}
                  />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {page && page.total > PAGE && (
        <div className="mt-4 flex items-center justify-center gap-4 text-[13px] text-text-muted">
          <button
            type="button"
            className="btn btn-ghost disabled:opacity-50"
            disabled={offset === 0}
            onClick={() => setOffset(Math.max(0, offset - PAGE))}
          >
            Previous
          </button>
          {offset + 1}–{Math.min(offset + PAGE, page.total)} of {page.total}
          <button
            type="button"
            className="btn btn-ghost disabled:opacity-50"
            disabled={offset + PAGE >= page.total}
            onClick={() => setOffset(offset + PAGE)}
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * Pro as a gift, with an optional end date. Saved together so neither applies by
 * accident. It is separate from a subscription: this can't cancel one.
 */
function PlanEditor({
  user,
  onChange,
  onError,
}: {
  user: AdminUser;
  onChange: (user: AdminUser) => void;
  onError: (message: string | null) => void;
}) {
  const savedUntil = user.plan_expires_at?.slice(0, 10) ?? "";
  const [plan, setDraftPlan] = useState(user.plan);
  const [until, setUntil] = useState(savedUntil);
  const [busy, setBusy] = useState(false);
  const changed = plan !== user.plan || (plan === "pro" && until !== savedUntil);

  async function save() {
    setBusy(true);
    onError(null);
    try {
      const expires = plan === "pro" && until ? `${until}T23:59:59Z` : null;
      onChange(await setPlan(user.id, plan, expires));
    } catch (err) {
      onError(messageFor(err));
      setBusy(false);
    }
  }

  return (
    <div className="flex items-center gap-2">
      <select
        aria-label={`Plan for ${user.email}`}
        className="input h-[2rem] w-auto px-2 py-0 text-[12.5px]"
        value={plan}
        onChange={(e) => setDraftPlan(e.target.value as "free" | "pro")}
      >
        <option value="free">Free</option>
        <option value="pro">Pro</option>
      </select>
      {plan === "pro" && (
        <input
          type="date"
          aria-label={`Pro until, for ${user.email}. Blank means no end date`}
          title="Pro until. Blank means no end date."
          className="input h-[2rem] w-[8.5rem] px-2 text-[12.5px]"
          value={until}
          onChange={(e) => setUntil(e.target.value)}
        />
      )}
      {changed ? (
        <button type="button" className="btn btn-ghost h-[2rem]" disabled={busy} onClick={save}>
          Save
        </button>
      ) : (
        user.plan === "pro" &&
        !user.is_pro && <span className="text-text-muted">Expired</span>
      )}
    </div>
  );
}
