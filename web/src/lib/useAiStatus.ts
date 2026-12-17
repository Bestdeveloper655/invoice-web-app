"use client";

import { useCallback, useEffect, useState } from "react";

import { fetchAiStatus, type AiStatus } from "./ai";

/**
 * Whether AI is available and how much of it is left, shared by everything on
 * the page that spends it.
 */
export function useAiStatus(userId: string | null) {
  const [state, setState] = useState<{ userId: string; status: AiStatus } | null>(null);

  const refresh = useCallback(async () => {
    if (!userId) return;
    try {
      setState({ userId, status: await fetchAiStatus() });
    } catch {
      // An enhancement: without it the form still works, and submitting
      // reports the real problem.
    }
  }, [userId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- sets state after a fetch, not during the effect
    void refresh();
  }, [refresh]);

  /**
   * What a reply said is left. Reading an invoice and the helpers ("Improve",
   * reminders) are one allowance on Pro and two on Free.
   */
  const setRemaining = useCallback(
    (remaining: number, allowance: "reading" | "helper" = "reading") => {
      setState((s) => {
        if (!s) return s;
        const shared = s.status.quota_period === "month";
        const status = { ...s.status };
        if (shared || allowance === "reading") status.quota_remaining = remaining;
        if (shared || allowance === "helper") status.assist_remaining = remaining;
        return { ...s, status };
      });
    },
    [],
  );

  return {
    // Never the previous account's numbers.
    status: state && state.userId === userId ? state.status : null,
    refresh,
    setRemaining,
  };
}
