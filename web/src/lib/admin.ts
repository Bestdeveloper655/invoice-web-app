import { request } from "./api";

export type AdminStats = {
  users: number;
  pro_users: number;
  paying_users: number;
  new_users_30d: number;
  invoices: number;
  invoices_30d: number;
  ai_calls_month: number;
  ai_cost_month_usd: string;
  ai_cost_total_usd: string;
  /** `guests` is how many were by people without an account. */
  events_30d: Array<{ name: string; total: number; guests: number }>;
  ai_by_feature_month: Array<{
    feature: string;
    calls: number;
    failed: number;
    cost_usd: string;
  }>;
};

export type AdminUser = {
  id: string;
  email: string;
  name: string;
  auth_provider: string;
  plan: "free" | "pro";
  plan_expires_at: string | null;
  is_pro: boolean;
  /** The subscription's status, if there is or was one. */
  subscription: string | null;
  paid_until: string | null;
  is_admin: boolean;
  invoices: number;
  ai_calls: number;
  ai_cost_usd: string;
  created_at: string;
};

export const fetchStats = (): Promise<AdminStats> => request("/admin/stats");

export const fetchUsers = (
  q: string,
  offset: number,
  limit: number,
): Promise<{ items: AdminUser[]; total: number }> =>
  request(
    `/admin/users?${new URLSearchParams({ q, offset: String(offset), limit: String(limit) })}`,
  );

export const setPlan = (
  id: string,
  plan: "free" | "pro",
  expires: string | null,
): Promise<AdminUser> =>
  request(`/admin/users/${id}/plan`, "PUT", { plan, plan_expires_at: expires });
