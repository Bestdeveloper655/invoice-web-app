"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";

import {
  fetchConfig,
  fetchMe,
  logout as apiLogout,
  type ServerConfig,
  type User,
} from "@/lib/auth";
import { clearLocalDraft } from "@/lib/useInvoice";

type AuthState = {
  user: User | null;
  /** True until the first /auth/me has resolved. */
  loading: boolean;
  isPro: boolean;
  /** Optional features the server can offer. All off until it has answered. */
  config: ServerConfig;
  setUser: (user: User | null) => void;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthState | null>(null);

/**
 * Holds the signed-in user for the whole app.
 *
 * The session lives in an httpOnly cookie, which JavaScript deliberately cannot
 * read — so "am I signed in?" can only be answered by asking the server. That
 * happens once on mount; `loading` exists so the header can avoid flashing
 * "Sign in" at someone who is already signed in.
 */
export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [config, setConfig] = useState<ServerConfig>({ google: false, email: false });

  useEffect(() => {
    let cancelled = false;
    fetchMe()
      // Server unreachable — treat as signed out rather than blocking the app.
      .catch(() => null)
      .then((found) => {
        if (cancelled) return;
        setUser(found);
        setLoading(false);
      });
    fetchConfig()
      .then((found) => !cancelled && setConfig(found))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  const signOut = useCallback(async () => {
    try {
      await apiLogout();
    } finally {
      // Leave nothing of this account behind for the next person at the
      // keyboard. A full load drops what is in memory as well.
      clearLocalDraft();
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination -- the reload is the point
      window.location.assign("/");
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, loading, isPro: user?.plan === "pro", config, setUser, signOut }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside <AuthProvider>");
  return ctx;
}
