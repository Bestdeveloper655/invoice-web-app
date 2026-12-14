import { ApiError, download, request } from "./api";
import type { Party } from "./invoice/types";

export type User = {
  id: string;
  email: string;
  name: string;
  /** What they are entitled to right now, worked out by the server. */
  plan: "free" | "pro";
  is_admin: boolean;
  /** False for an account that only signs in with Google. */
  has_password: boolean;
  logo_data_uri: string | null;
  sender: Party;
  /** For a team member, whose account they are working in. */
  team_owner: string | null;
};

export function signup(body: {
  email: string;
  password: string;
  name: string;
}): Promise<User> {
  return request("/auth/signup", "POST", body);
}

export function login(body: { email: string; password: string }): Promise<User> {
  return request("/auth/login", "POST", body);
}

export function logout(): Promise<void> {
  return request("/auth/logout", "POST");
}

/**
 * Ask for a reset link.
 *
 * Succeeds whether or not the address has an account — the server refuses to
 * say, so that this can't be used to test which addresses are registered. The
 * UI must show the same confirmation either way.
 */
export function forgotPassword(body: { email: string }): Promise<{ detail: string }> {
  return request("/auth/forgot-password", "POST", body);
}

/** Whether a reset link is still usable, checked before showing the form. */
export function checkResetToken(token: string): Promise<{ valid: boolean }> {
  return request(`/auth/reset-password?token=${encodeURIComponent(token)}`);
}

/** Set the new password. Returns the user — the server signs them in. */
export function resetPassword(body: {
  token: string;
  password: string;
}): Promise<User> {
  return request("/auth/reset-password", "POST", body);
}

/** The signed-in user, or null. A 401 here is the expected guest case. */
export async function fetchMe(): Promise<User | null> {
  try {
    return await request<User>("/auth/me");
  } catch (err) {
    if (err instanceof ApiError && err.status === 401) return null;
    throw err;
  }
}

export function updateMe(body: {
  name?: string;
  sender?: Party;
  logo_data_uri?: string | null;
}): Promise<User> {
  return request("/auth/me", "PATCH", body);
}

export function exportData(): Promise<void> {
  return download("/account/export", "my-invoice-data.json");
}

/** `confirm` is the password, or the email address if there is no password. */
export function deleteAccount(confirm: string): Promise<void> {
  return request("/account/delete", "POST", { confirm });
}

/** Which optional features the server has credentials for. */
export type ServerConfig = { google: boolean; email: boolean };

export function fetchConfig(): Promise<ServerConfig> {
  return request("/config");
}
