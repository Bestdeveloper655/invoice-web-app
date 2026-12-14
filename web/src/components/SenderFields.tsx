"use client";

import { useRef, useState, type ReactNode } from "react";

import type { Party } from "@/lib/invoice/types";

const MAX_LOGO_BYTES = 2 * 1024 * 1024;

export function PartyFields({
  label,
  idPrefix,
  party,
  onChange,
  extra,
}: {
  label: string;
  idPrefix: string;
  party: Party;
  onChange: (patch: Partial<Party>) => void;
  extra?: ReactNode;
}) {
  return (
    <fieldset className="min-w-0">
      <legend className="input-label">{label}</legend>
      {extra}
      <input
        className="input"
        aria-label={`${label} name`}
        placeholder="Name"
        value={party.name}
        onChange={(e) => onChange({ name: e.target.value })}
      />
      <div className="mt-2.5">
        <textarea
          className="input"
          aria-label={`${label} address`}
          placeholder="Address"
          value={party.address}
          onChange={(e) => onChange({ address: e.target.value })}
        />
      </div>
      <div className="mt-2.5 grid gap-2.5 sm:grid-cols-2">
        <input
          className="input sm:col-span-2"
          type="email"
          id={`${idPrefix}-email`}
          aria-label={`${label} email`}
          placeholder="Email"
          value={party.email}
          onChange={(e) => onChange({ email: e.target.value })}
        />
        <input
          className="input"
          aria-label={`${label} phone`}
          placeholder="Phone"
          value={party.phone}
          onChange={(e) => onChange({ phone: e.target.value })}
        />
        <input
          className="input"
          aria-label={`${label} tax number`}
          placeholder="Tax / NTN"
          value={party.tax_number}
          onChange={(e) => onChange({ tax_number: e.target.value })}
        />
      </div>
    </fieldset>
  );
}

export function LogoField({
  value,
  onChange,
}: {
  value: string | null;
  onChange: (v: string | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string | null>(null);

  return (
    <div>
      {value ? (
        <div className="group relative inline-block">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={value}
            alt="Invoice logo"
            className="h-[86px] w-[180px] rounded-[10px] object-contain p-2"
            style={{ border: "1px solid var(--form-border)" }}
          />
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label="Remove logo"
            className="absolute -right-2 -top-2 grid h-5 w-5 place-items-center rounded-full text-[11px]"
            style={{ background: "var(--form-focus)", color: "#fff" }}
          >
            ×
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="dashed-btn h-[86px] w-[180px] text-[13px]"
        >
          + Add your logo
        </button>
      )}
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          // Cleared so that picking the same file again still fires.
          e.target.value = "";
          if (!file) return;
          if (!["image/png", "image/jpeg"].includes(file.type)) {
            setError("Choose a PNG or JPG image.");
            return;
          }
          if (file.size > MAX_LOGO_BYTES) {
            setError("Logo must be under 2 MB.");
            return;
          }
          setError(null);
          const reader = new FileReader();
          reader.onload = () => onChange(String(reader.result));
          reader.readAsDataURL(file);
        }}
      />
      {error && (
        <p role="alert" className="mt-1.5 text-[12px]" style={{ color: "var(--danger)" }}>
          {error}
        </p>
      )}
    </div>
  );
}
