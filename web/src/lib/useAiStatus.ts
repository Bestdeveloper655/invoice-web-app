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

  const setRemaining = useCallback((quota_remaining: number) => {
    setState((s) => (s ? { ...s, status: { ...s.status, quota_remaining } } : s));
  }, []);

  return {
    // Never the previous account's numbers.
    status: state && state.userId === userId ? state.status : null,
    refresh,
    setRemaining,
  };
}
