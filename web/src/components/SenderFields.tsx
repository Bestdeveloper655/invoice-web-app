"use client";

import { useRef, useState, type ReactNode } from "react";

import { Icon } from "@/components/Icon";
import type { Party } from "@/lib/invoice/types";

const MAX_LOGO_BYTES = 2 * 1024 * 1024;

/**
 * Name and address, with the rest a click away.
 *
 * Most people type only the first two. The others open by themselves when they
 * hold something, such as after the AI has filled them in.
 */
export function PartyFields({
  label,
  hint,
  idPrefix,
  party,
  onChange,
  extra,
}: {
  label: string;
  /** What to type into the first field. */
  hint: string;
  idPrefix: string;
  party: Party;
  onChange: (patch: Partial<Party>) => void;
  extra?: ReactNode;
}) {
  const [opened, setOpened] = useState(false);
  const open = opened || Boolean(party.email || party.phone || party.tax_number);

  return (
    <fieldset className="min-w-0">
      <legend className="input-label">{label}</legend>
      {extra}
      <div className="field-stack">
        <input
          className="input font-medium"
          aria-label={`${label} name`}
          placeholder={hint}
          value={party.name}
          onChange={(e) => onChange({ name: e.target.value })}
        />
        <textarea
          className="input"
          aria-label={`${label} address`}
          placeholder="Address"
          value={party.address}
          onChange={(e) => onChange({ address: e.target.value })}
        />
        {open &&
          (
            [
              ["email", "Email", "email"],
              ["phone", "Phone", "tel"],
              ["tax_number", "Tax number", "text"],
            ] as const
          ).map(([key, name, type]) => (
            <input
              key={key}
              id={`${idPrefix}-${key}`}
              className="input"
              type={type}
              aria-label={`${label} ${name.toLowerCase()}`}
              placeholder={name}
              value={party[key]}
              // Emptying the last of these must not close them mid-edit.
              onFocus={() => setOpened(true)}
              onChange={(e) => onChange({ [key]: e.target.value })}
            />
          ))}
      </div>
      {!open && (
        <button
          type="button"
          onClick={() => setOpened(true)}
          aria-label={`Add email, phone or tax number for ${label}`}
          className="text-btn mt-2 text-[13.5px]"
        >
          <Icon name="plus" className="h-3.5 w-3.5" />
          Email, phone, tax number
        </button>
      )}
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
            className="h-[112px] w-[200px] rounded-[5px] object-contain p-2"
            style={{ border: "1px solid var(--form-border)" }}
          />
          <button
            type="button"
            onClick={() => onChange(null)}
            aria-label="Remove logo"
            className="absolute -right-2 -top-2 grid h-5 w-5 place-items-center rounded-full text-[11px]"
            style={{ background: "var(--accent)", color: "var(--accent-text)" }}
          >
            <Icon name="close" className="h-3 w-3" />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => input.current?.click()}
          className="inline-flex h-[112px] w-[200px] cursor-pointer items-center justify-center gap-2 rounded-[5px] border border-border bg-surface-2 text-[16px] text-text-muted transition hover:border-border-strong hover:text-text"
        >
          <Icon name="plus" />
          Add your logo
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
