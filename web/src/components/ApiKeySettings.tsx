"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { Notice } from "@/components/Notice";
import { messageFor } from "@/lib/api";
import { createKey, deleteKey, listKeys, type ApiKey } from "@/lib/team";

export function ApiKeySettings({ isPro }: { isPro: boolean }) {
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [name, setName] = useState("");
  const [created, setCreated] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    listKeys()
      .then((found) => !cancelled && setKeys(found))
      .catch((err) => !cancelled && setError(messageFor(err)));
    return () => {
      cancelled = true;
    };
  }, []);

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      setKeys(await listKeys());
    } catch (err) {
      setError(messageFor(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <p className="mb-4 text-[13.5px]" style={{ color: "var(--form-label)" }}>
        Make PDFs from your own software.{" "}
        <Link href="/developers" className="underline underline-offset-2">
          How it works
        </Link>
        {!isPro && (
          <>
            . The API is part of{" "}
            <Link href="/pricing" className="underline underline-offset-2">
              Pro
            </Link>
            .
          </>
        )}
      </p>

      {keys.length > 0 && (
        <ul className="mb-4 divide-y divide-border text-[13.5px]">
          {keys.map((k) => (
            <li key={k.id} className="flex items-center gap-3 py-2">
              <span className="min-w-0 flex-1 truncate">
                {k.name} <code className="text-text-muted">{k.prefix}…</code>{" "}
                <span style={{ color: "var(--form-label)" }}>
                  ·{" "}
                  {k.last_used_at ? `last used ${k.last_used_at.slice(0, 10)}` : "never used"}
                </span>
              </span>
              <button
                type="button"
                className="row-btn"
                disabled={busy}
                aria-label={`Delete the key ${k.name}`}
                onClick={() => {
                  if (
                    window.confirm(
                      `Delete the key "${k.name}"? Anything using it stops working straight away.`,
                    )
                  ) {
                    void run(() => deleteKey(k.id));
                  }
                }}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      )}

      {error && (
        <Notice tone="error" className="mb-4">
          {error}
        </Notice>
      )}
      {created && (
        <Notice tone="info" className="mb-4 break-words">
          Copy this key now. It won&apos;t be shown again.
          <br />
          <code>{created}</code>
        </Notice>
      )}

      {isPro && (
        <form
          className="flex flex-wrap gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void run(async () => {
              setCreated((await createKey(name.trim())).key);
              setName("");
            });
          }}
        >
          <input
            required
            maxLength={80}
            aria-label="Name for the new key"
            placeholder="What it's for, such as My shop"
            className="input min-w-0 flex-1"
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
          <button type="submit" className="btn btn-primary" disabled={busy || !name.trim()}>
            Create key
          </button>
        </form>
      )}
    </>
  );
}
