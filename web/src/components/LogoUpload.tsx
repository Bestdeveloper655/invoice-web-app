"use client";

import { useRef, useState } from "react";

import { Label } from "./Field";

const MAX_BYTES = 2 * 1024 * 1024; // 2 MB, per the spec
const ACCEPTED = ["image/png", "image/jpeg"];

/**
 * Logo upload, held as a data URI.
 *
 * Inlining the image keeps the whole invoice in one JSON blob, which is what
 * makes localStorage autosave and the PDF request work without any file
 * storage — there is no server-side bucket in the fast slice.
 */
export function LogoUpload({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (dataUri: string | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  function handleFile(file: File | undefined) {
    setError(null);
    if (!file) return;

    if (!ACCEPTED.includes(file.type)) {
      setError("Logo must be a PNG or JPG.");
      return;
    }
    if (file.size > MAX_BYTES) {
      setError("Logo must be under 2 MB.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => onChange(String(reader.result));
    reader.onerror = () => setError("Could not read that file.");
    reader.readAsDataURL(file);
  }

  return (
    <div>
      <Label>Logo</Label>
      <div className="flex items-center gap-3">
        {value && (
          /* eslint-disable-next-line @next/next/no-img-element */
          <img
            src={value}
            alt="Invoice logo"
            className="h-12 w-auto max-w-[120px] rounded border border-slate-200 object-contain p-1"
          />
        )}
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 transition hover:border-slate-400 hover:text-slate-900"
        >
          {value ? "Replace" : "Upload logo"}
        </button>
        {value && (
          <button
            type="button"
            onClick={() => {
              onChange(null);
              if (input.current) input.current.value = "";
            }}
            className="text-sm text-slate-500 underline-offset-2 hover:text-slate-900 hover:underline"
          >
            Remove
          </button>
        )}
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg"
          className="hidden"
          onChange={(e) => handleFile(e.target.files?.[0])}
        />
      </div>
      {error && <p className="mt-1.5 text-xs text-red-600">{error}</p>}
    </div>
  );
}
