"use client";

import Link from "next/link";
import { useCallback, useRef, useState } from "react";

import { useAuth } from "@/components/AuthProvider";
import { messageFor } from "@/lib/api";
import {
  extractFromFile,
  extractFromText,
  type AiStatus,
  type ExtractResult,
} from "@/lib/ai";
import { LANGUAGES } from "@/lib/invoice/documents";
import { SPEECH_LOCALES, combine, defaultSpeechLanguage } from "@/lib/speech";
import { useSpeech } from "@/lib/useSpeech";

type Props = {
  status: AiStatus | null;
  onRemaining: (remaining: number) => void;
  /** Ask the server again, after a failure that may or may not have counted. */
  onRefresh: () => void;
  onExtracted: (result: ExtractResult) => void;
};

const ACCEPT = "image/jpeg,image/png,image/gif,image/webp,application/pdf";

/**
 * Describe a job (typed or spoken), or upload a receipt, and get a filled-in
 * invoice.
 *
 * The result is presented as a draft throughout — "review the figures", the
 * model's own confidence, and anything it was unsure about. An extraction
 * rendered as finished is the failure this design guards against: the numbers
 * look equally authoritative whether or not they were read correctly, and the
 * user has no way to tell without being told where to look.
 */
export function AiPanel({ status, onRemaining, onRefresh, onExtracted }: Props) {
  const { user, loading: authLoading } = useAuth();

  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ExtractResult | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const [speechLanguage, setSpeechLanguage] = useState(() =>
    typeof navigator === "undefined" ? "en" : defaultSpeechLanguage(navigator.languages),
  );

  const exhausted = status?.quota_remaining === 0;
  const canSubmit = !busy && (file !== null || text.trim().length > 0);

  async function run(input: string) {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const extracted = file
        ? await extractFromFile(file, input)
        : await extractFromText(input.trim());
      setResult(extracted);
      onExtracted(extracted);
      onRemaining(extracted.quota_remaining);
      // Left in place, this would be sent as context with whatever comes next.
      setText("");
      clearFile();
    } catch (err) {
      setError(messageFor(err));
      onRefresh();
    } finally {
      setBusy(false);
    }
  }

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (canSubmit) void run(text);
  }

  // Saying "done" is the same as typing it and pressing the button. What was
  // said stays in the box, so it can be corrected and sent again.
  const speech = useSpeech(
    useCallback(
      (spoken: string) => {
        const full = combine(text, spoken, status?.max_text_chars);
        setText(full);
        if (!busy && !exhausted && (file || full)) void run(full);
      },
      // eslint-disable-next-line react-hooks/exhaustive-deps -- run reads the same state
      [text, status?.max_text_chars, busy, exhausted, file],
    ),
  );

  function chooseFile(chosen: File | null) {
    const limit = status?.max_upload_mb;
    if (chosen && limit && chosen.size > limit * 1024 * 1024) {
      clearFile();
      setError(`That file is over ${limit} MB.`);
      return;
    }
    setError(null);
    setFile(chosen);
  }

  function clearFile() {
    setFile(null);
    if (fileInput.current) fileInput.current.value = "";
  }

  if (authLoading) return <div className="form-card h-[92px] p-6" aria-busy="true" />;

  if (!user) {
    return (
      <div className="form-card p-6">
        <Header />
        <p className="mt-2 text-[13.5px]" style={{ color: "var(--form-label)" }}>
          Describe a job or upload a receipt and we&apos;ll fill in the invoice.{" "}
          <Link
            href="/signup"
            className="font-semibold underline-offset-2 hover:underline"
            style={{ color: "var(--form-focus)" }}
          >
            Create a free account
          </Link>{" "}
          to use it.
        </p>
      </div>
    );
  }

  if (status && !status.configured) {
    return (
      <div className="form-card p-6">
        <Header />
        <p className="mt-2 text-[13.5px]" style={{ color: "var(--form-label)" }}>
          AI features aren&apos;t switched on for this server yet. Everything else
          works as normal.
        </p>
      </div>
    );
  }

  const shown = speech.listening ? combine(text, speech.heard, status?.max_text_chars) : text;
  const problem = error ?? speech.error;

  return (
    <div className="form-card p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <Header />
        {status?.quota_remaining != null && (
          <span className="text-[12px]" style={{ color: "var(--form-label)" }}>
            {status.quota_remaining} of {status.quota}{" "}
            {status.quota_period === "month" ? "left this month" : "free uses left"}
          </span>
        )}
      </div>

      <form onSubmit={handleSubmit} className="mt-4">
        <label className="input-label" htmlFor="ai-text">
          {file
            ? "Anything else we should know? (optional)"
            : speech.supported
              ? "Describe the work, or press Speak and say it"
              : "Describe the work"}
        </label>
        <textarea
          id="ai-text"
          rows={3}
          maxLength={status?.max_text_chars}
          className="input resize-y"
          placeholder={
            file
              ? "e.g. ignore the second page, bill this to Malik Traders"
              : "e.g. 3 hours consulting at $150/hr for Malik Traders, plus $200 for materials, due in 30 days"
          }
          value={shown}
          readOnly={speech.listening}
          aria-describedby={speech.listening ? "ai-listening" : undefined}
          onChange={(e) => setText(e.target.value)}
        />

        {speech.listening && (
          <p
            id="ai-listening"
            role="status"
            className="mt-2 flex items-center gap-2 text-[12.5px] font-semibold"
            style={{ color: "var(--danger)" }}
          >
            <span
              aria-hidden
              className="inline-block h-2 w-2 animate-pulse rounded-full"
              style={{ background: "var(--danger)" }}
            />
            Listening… press Done when you have finished.
          </p>
        )}

        <div className="mt-3 flex flex-wrap items-center gap-3">
          <input
            ref={fileInput}
            id="ai-file"
            type="file"
            accept={ACCEPT}
            className="sr-only"
            onChange={(e) => chooseFile(e.target.files?.[0] ?? null)}
          />
          <label htmlFor="ai-file" className="dashed-btn cursor-pointer px-3.5 py-2 text-[13px]">
            {file ? "Choose a different file" : "Upload a receipt or PDF"}
          </label>

          {speech.supported && (
            <span className="inline-flex items-center gap-2">
              {speech.listening ? (
                <>
                  <button
                    type="button"
                    onClick={speech.stop}
                    className="dashed-btn px-3.5 py-2 text-[13px] font-semibold"
                    style={{ color: "var(--danger)", borderColor: "var(--danger)" }}
                  >
                    Done
                  </button>
                  <button
                    type="button"
                    onClick={speech.cancel}
                    className="text-[12.5px] font-semibold underline underline-offset-2"
                    style={{ color: "var(--form-label)" }}
                  >
                    cancel
                  </button>
                </>
              ) : (
                <>
                  <button
                    type="button"
                    disabled={busy || exhausted}
                    onClick={() => {
                      setError(null);
                      speech.clearError();
                      speech.start(SPEECH_LOCALES[speechLanguage] ?? "en-US");
                    }}
                    className="dashed-btn px-3.5 py-2 text-[13px] disabled:opacity-50"
                  >
                    <span aria-hidden>🎤 </span>Speak
                  </button>
                  <label className="sr-only" htmlFor="ai-speech-language">
                    Language you will speak
                  </label>
                  <select
                    id="ai-speech-language"
                    value={speechLanguage}
                    onChange={(e) => setSpeechLanguage(e.target.value)}
                    className="input h-9 w-auto py-0 text-[12.5px]"
                    title="Language you will speak"
                  >
                    {LANGUAGES.map((language) => (
                      <option key={language.code} value={language.code}>
                        {language.name}
                      </option>
                    ))}
                  </select>
                </>
              )}
            </span>
          )}

          {file && (
            <span
              className="inline-flex items-center gap-2 text-[12.5px]"
              style={{ color: "var(--form-label)" }}
            >
              {file.name}
              <button
                type="button"
                onClick={clearFile}
                aria-label={`Remove ${file.name}`}
                className="font-semibold underline underline-offset-2"
                style={{ color: "var(--form-focus)" }}
              >
                remove
              </button>
            </span>
          )}

          <button
            type="submit"
            disabled={!canSubmit || exhausted || speech.listening}
            className="btn btn-neon ml-auto h-10 px-5 text-[13.5px]"
          >
            {busy ? "Reading…" : "Fill in the invoice"}
          </button>
        </div>

        {status?.max_upload_mb != null && (
          <p className="mt-2 text-[12px] text-text-faint">
            Photos and PDFs up to {status.max_upload_mb} MB.
          </p>
        )}
      </form>

      {exhausted && (
        <p className="mt-3 text-[13px]" style={{ color: "var(--danger)" }}>
          {status?.quota_period === "month"
            ? `You've used all ${status.quota} AI uses this month. The limit resets on the 1st.`
            : `You've used all ${status?.quota} free AI invoice readings. You can still fill in the invoice yourself.`}{" "}
          {status?.quota_period === "lifetime" && (
            <Link href="/pricing" className="font-semibold underline underline-offset-2">
              Get more with Pro
            </Link>
          )}
        </p>
      )}

      {problem && (
        <div
          role="alert"
          className="mt-4 rounded-lg border px-3.5 py-2.5 text-[13px]"
          style={{
            background: "var(--danger-soft)",
            borderColor: "var(--danger)",
            color: "var(--danger)",
          }}
        >
          {problem}
        </div>
      )}

      {result && <ResultNotice result={result} />}
    </div>
  );
}

function Header() {
  return (
    <h2 className="display text-[17px] font-extrabold tracking-[-0.01em]">
      Start with AI
    </h2>
  );
}

/**
 * What came back, framed as something to check rather than something done.
 * Low confidence gets the danger treatment because that is the case where the
 * user most needs to slow down.
 */
function ResultNotice({ result }: { result: ExtractResult }) {
  const uncertain = result.confidence === "low";
  const tone = uncertain ? "var(--danger)" : "var(--form-focus)";

  return (
    <div
      role="status"
      className="mt-4 rounded-lg border px-3.5 py-3 text-[13px]"
      style={{ borderColor: tone, color: "var(--form-label)" }}
    >
      <p style={{ color: tone }} className="font-semibold">
        {uncertain
          ? "Filled in, but the source was hard to read — check every figure."
          : "Filled in below. Review the figures before you send it."}
      </p>

      {result.warnings.length > 0 && (
        <ul className="mt-2 list-disc space-y-1 pl-5">
          {result.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
