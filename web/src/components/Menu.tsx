"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";

/** A button that opens a panel of links. */
export function Menu({
  label,
  button,
  buttonClass,
  children,
}: {
  label: string;
  button: ReactNode;
  buttonClass: string;
  children: (close: () => void) => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const wrap = useRef<HTMLDivElement>(null);

  // Close on outside click and on Escape — a menu you can only dismiss by
  // clicking the trigger again is a common and avoidable annoyance.
  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (wrap.current && !wrap.current.contains(e.target as Node)) setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div className="relative" ref={wrap}>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-label={label}
        className={buttonClass}
      >
        {button}
      </button>
      {open && (
        <div
          className="panel absolute right-0 top-[calc(100%+8px)] w-[220px] overflow-hidden p-1.5"
          style={{ background: "var(--surface-solid)" }}
        >
          {children(() => setOpen(false))}
        </div>
      )}
    </div>
  );
}

const ITEM =
  "block w-full rounded-md px-2.5 py-2 text-left text-[13px] text-text-muted transition hover:bg-surface-2 hover:text-text";

export function MenuLink({
  href,
  onSelect,
  children,
}: {
  href: string;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <Link href={href} onClick={onSelect} className={ITEM}>
      {children}
    </Link>
  );
}

export function MenuButton({
  onSelect,
  children,
}: {
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <button type="button" onClick={onSelect} className={ITEM}>
      {children}
    </button>
  );
}
