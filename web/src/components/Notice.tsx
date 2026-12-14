import type { ReactNode } from "react";

/** A message about something that just happened. Errors interrupt a screen
 *  reader; the rest wait their turn. */
export function Notice({
  tone,
  children,
  className = "",
}: {
  tone: "error" | "info";
  children: ReactNode;
  className?: string;
}) {
  const error = tone === "error";
  return (
    <div
      role={error ? "alert" : "status"}
      className={`rounded-xl border px-4 py-2.5 text-[13px] ${className}`}
      style={{
        background: error ? "var(--danger-soft)" : "var(--surface)",
        borderColor: error ? "var(--danger)" : "var(--border-strong)",
        color: error ? "var(--danger)" : "var(--text)",
      }}
    >
      {children}
    </div>
  );
}
