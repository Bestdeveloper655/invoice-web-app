"use client";

import { useState } from "react";

/** Kept in step with PASSWORD_MIN_LENGTH in the API's auth schemas. */
export const MIN_PASSWORD = 8;

/**
 * Password input with a show/hide toggle.
 *
 * The toggle matters more than it looks: without it people pick shorter,
 * simpler passwords because they can't check what they typed. It is a plain
 * button, not a submit, so pressing Enter in the field still submits the form.
 */
export function PasswordField({
  id,
  label,
  value,
  onChange,
  autoComplete,
  placeholder,
  enforceMinimum = false,
}: {
  id: string;
  label: string;
  value: string;
  onChange: (value: string) => void;
  autoComplete: "current-password" | "new-password";
  placeholder?: string;
  /** Show the length hint and mark the field invalid while it is too short. */
  enforceMinimum?: boolean;
}) {
  const [visible, setVisible] = useState(false);
  const tooShort = enforceMinimum && value.length > 0 && value.length < MIN_PASSWORD;
  const hintId = `${id}-hint`;

  return (
    <div>
      <label className="input-label" htmlFor={id}>
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type={visible ? "text" : "password"}
          required
          minLength={enforceMinimum ? MIN_PASSWORD : undefined}
          autoComplete={autoComplete}
          className="input pr-14"
          placeholder={placeholder ?? `At least ${MIN_PASSWORD} characters`}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-describedby={tooShort ? hintId : undefined}
          aria-invalid={tooShort || undefined}
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? "Hide password" : "Show password"}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[11.5px] font-medium"
          style={{ color: "var(--form-label)" }}
        >
          {visible ? "Hide" : "Show"}
        </button>
      </div>
      {tooShort && (
        <p id={hintId} className="mt-1.5 text-[12px]" style={{ color: "var(--danger)" }}>
          Use at least {MIN_PASSWORD} characters.
        </p>
      )}
    </div>
  );
}

/** True when the value is present but not yet long enough to submit. */
export function isTooShort(value: string): boolean {
  return value.length > 0 && value.length < MIN_PASSWORD;
}
