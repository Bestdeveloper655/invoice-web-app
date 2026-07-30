/**
 * The page backdrop: five drifting forms plus a masked grid, fixed behind
 * everything so the whole page shares one continuous background.
 *
 * Sizing, placement and appearance all live in CSS (`.b1`–`.b5`) rather than
 * inline styles, because the two themes want genuinely different compositions —
 * large sculptural chrome forms in light, broad neon washes in dark — and an
 * inline style cannot be overridden by a theme rule.
 *
 * `--blob-tone` is the one per-blob value the CSS needs from here; the dark
 * theme reads it for each blob's colour, and the light theme ignores it in
 * favour of its shared conic-gradient metal.
 */
const TONES = [
  "var(--tone-1)",
  "var(--tone-2)",
  "var(--tone-3)",
  "var(--tone-4)",
  "var(--tone-2)",
] as const;

export function Aurora() {
  return (
    <>
      <div className="aurora" aria-hidden>
        {TONES.map((tone, i) => (
          <div
            key={i}
            className={`aurora-blob b${i + 1}`}
            style={{ ["--blob-tone" as string]: tone }}
          />
        ))}
      </div>
      <div className="grid-overlay" aria-hidden />
    </>
  );
}
