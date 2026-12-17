"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import {
  recognitionClass,
  speechErrorMessage,
  transcriptOf,
  type Recognition,
} from "./speech";

const noSubscription = () => () => {};

/**
 * Listen until the person presses Done or goes quiet, then hand over what was
 * said. `onFinish` is not called after an error or a cancel, so a failed attempt
 * never spends an AI use.
 */
export function useSpeech(onFinish: (spoken: string) => void) {
  const supported = useSyncExternalStore(
    noSubscription,
    () => recognitionClass() !== null,
    () => false,
  );
  const [listening, setListening] = useState(false);
  const [heard, setHeard] = useState("");
  const [error, setError] = useState<string | null>(null);

  const recognition = useRef<Recognition | null>(null);
  const heardSoFar = useRef("");
  const failed = useRef(false);
  const cancelled = useRef(false);
  const finish = useRef(onFinish);

  useEffect(() => {
    finish.current = onFinish;
  }, [onFinish]);

  // Leaving the page mid-sentence turns the microphone off.
  useEffect(() => () => recognition.current?.abort(), []);

  const start = useCallback((locale: string) => {
    const Recognizer = recognitionClass();
    if (!Recognizer || recognition.current) return;

    const r = new Recognizer();
    r.lang = locale;
    r.continuous = true;
    r.interimResults = true;
    heardSoFar.current = "";
    failed.current = false;
    cancelled.current = false;
    setHeard("");
    setError(null);

    r.onresult = (event) => {
      heardSoFar.current = transcriptOf(event.results);
      setHeard(heardSoFar.current);
    };
    r.onerror = (event) => {
      const message = speechErrorMessage(event.error);
      if (message) {
        failed.current = true;
        setError(message);
      }
    };
    r.onend = () => {
      recognition.current = null;
      setListening(false);
      setHeard("");
      if (failed.current || cancelled.current) return;
      if (heardSoFar.current) finish.current(heardSoFar.current);
      else setError(speechErrorMessage("no-speech"));
    };

    recognition.current = r;
    try {
      r.start();
      setListening(true);
    } catch {
      recognition.current = null;
      setError(speechErrorMessage("start-failed"));
    }
  }, []);

  /** Stop listening and use what was heard. */
  const stop = useCallback(() => recognition.current?.stop(), []);

  /** Stop listening and throw away what was heard. */
  const cancel = useCallback(() => {
    cancelled.current = true;
    recognition.current?.abort();
  }, []);

  const clearError = useCallback(() => setError(null), []);

  return { supported, listening, heard, error, start, stop, cancel, clearError };
}
