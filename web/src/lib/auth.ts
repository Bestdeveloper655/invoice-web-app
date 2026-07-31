import { ApiError } from "./api";
import type { Party } from "./invoice/types";

// Same-origin by default: /api is proxied to the API by next.config.ts.
const API_BASE = process.env.NEXT_PUBLIC_API_BASE ?? "/api";

export type User = {
  id: string;
  email: string;
  name: string;
  plan: string;
  is_admin: boolean;
  ai_quota_used: number;
  logo_data_uri: string | null;
  sender: Party;
};

/**
 * The session is an httpOnly cookie, so every call has to carry credentials.
 *
 * Through the default /api proxy these are same-origin and the browser would
 * send it anyway. It is set explicitly because NEXT_PUBLIC_API_BASE can point
 * at the API's own origin, and there fetch drops cookies unless asked — which
 * fails quietly: login succeeds, then every later request is anonymous.
 */
async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`${API_BASE}${path}`, {
    ...init,
    credentials: "include",
    headers: { "Content-Type": "application/json", ...init?.headers },
  });

  if (!response.ok) {
    throw new ApiError(await describe(response), response.status);
  }
  return response.status === 204 ? (undefined as T) : response.json();
}

export function signup(body: {
  email: string;
  password: string;
  name: string;
}): Promise<User> {
  return request<User>("/auth/signup", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function login(body: { email: string; password: string }): Promise<User> {
  return request<User>("/auth/login", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export function logout(): Promise<void> {
  return request<void>("/auth/logout", { method: "POST" });
}

/**
 * Ask for a reset link.
 *
 * Succeeds whether or not the address has an account — the server refuses to
 * say, so that this can't be used to test which addresses are registered. The
 * UI must show the same confirmation either way.
 */
export function forgotPassword(body: { email: string }): Promise<{ detail: string }> {
  return request("/auth/forgot-password", {
    method: "POST",
    body: JSON.stringify(body),
  });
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
  return request<User>("/auth/reset-password", {
    method: "POST",
    body: JSON.stringify(body),
  });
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

async function describe(response: Response): Promise<string> {
  try {
    const body = await response.json();
    if (typeof body?.detail === "string") return body.detail;
    if (Array.isArray(body?.detail)) {
      // FastAPI validation errors — surface the first failing field.
      const first = body.detail[0];
      const field = first?.loc?.slice(1).join(".") ?? "request";
      return `${field}: ${first?.msg ?? "invalid"}`;
    }
  } catch {
    // fall through
  }
  if (response.status === 0) return "Could not reach the server.";
  return `Something went wrong (${response.status}).`;
}
