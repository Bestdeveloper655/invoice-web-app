"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

import { useAuth } from "@/components/AuthProvider";
import { ApiError } from "@/lib/api";
import {
  extractFromFile,
  extractFromText,
  fetchAiStatus,
  type AiStatus,
  type ExtractResult,
} from "@/lib/ai";

type Props = {
  onExtracted: (result: ExtractResult) => void;
};

const ACCEPT = "image/jpeg,image/png,image/gif,image/webp,application/pdf";

/**
 * Describe a job, or upload a receipt, and get a filled-in invoice.
 *
 * The result is presented as a draft throughout — "review the figures", the
 * model's own confidence, and anything it was unsure about. An extraction
 * rendered as finished is the failure this design guards against: the numbers
 * look equally authoritative whether or not they were read correctly, and the
 * user has no way to tell without being told where to look.
 */
export function AiPanel({ onExtracted }: Props) {
  const { user, loading: authLoading } = useAuth();

  const [status, setStatus] = useState<AiStatus | null>(null);
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ExtractResult | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!user) {
      setStatus(null);
      return;
    }
    let cancelled = false;
    fetchAiStatus()
      .then((s) => {
        if (!cancelled) setStatus(s);
      })
      .catch(() => {
        // Status is an enhancement — if it fails the form still works and the
        // submit will report the real problem.
      });
    return () => {
      cancelled = true;
    };
  }, [user]);

  const canSubmit = !busy && (file !== null || text.trim().length > 0);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const extracted = file
        ? await extractFromFile(file, text)
        : await extractFromText(text.trim());
      setResult(extracted);
      onExtracted(extracted);
      setStatus((s) =>
        s ? { ...s, quota_remaining: extracted.quota_remaining } : s,
      );
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Could not reach the server. Is the API running?",
      );
      // A failed attempt still spends quota — the server counts attempts, not
      // successes, so retries are bounded too. Re-read it rather than assuming
      // a decrement: the request may have failed before it was ever counted.
      fetchAiStatus()
        .then((s) => s && setStatus(s))
        .catch(() => {});
    } finally {
      setBusy(false);
    }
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

  const exhausted = status?.quota_remaining === 0;

  return (
    <div className="form-card p-6">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <Header />
        {status?.quota_remaining != null && (
          <span className="text-[12px]" style={{ color: "var(--form-label)" }}>
            {status.quota_remaining} of {status.monthly_quota} left this month
          </span>
        )}
      </div>

      <form onSubmit={handleSubmit} className="mt-4">
        <label className="input-label" htmlFor="ai-text">
          {file ? "Anything else we should know? (optional)" : "Describe the work"}
        </label>
        <textarea
          id="ai-text"
          rows={3}
          className="input resize-y"
          placeholder={
            file
              ? "e.g. ignore the second page, bill this to Malik Traders"
              : "e.g. 3 hours consulting at $150/hr for Malik Traders, plus $200 for materials, due in 30 days"
          }
          value={text}
          onChange={(e) => setText(e.target.value)}
        />

        <div className="mt-3 flex flex-wrap items-center gap-3">
          <input
            ref={fileInput}
            id="ai-file"
            type="file"
            accept={ACCEPT}
            className="sr-only"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          <label htmlFor="ai-file" className="dashed-btn cursor-pointer">
            {file ? "Choose a different file" : "Upload a receipt or PDF"}
          </label>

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
            disabled={!canSubmit || exhausted}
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
          You&apos;ve used all {status?.monthly_quota} AI extractions this month.
          Your quota resets on the 1st.
        </p>
      )}

      {error && (
        <div
          role="alert"
          className="mt-4 rounded-lg border px-3.5 py-2.5 text-[13px]"
          style={{
            background: "var(--danger-soft)",
            borderColor: "var(--danger)",
            color: "var(--danger)",
          }}
        >
          {error}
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
