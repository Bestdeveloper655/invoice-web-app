/**
 * The page backdrop: five blurred colour fields plus a masked grid.
 *
 * Fixed rather than scrolling, and behind everything, so the whole page shares
 * one continuous background. That is what removes the seams the earlier
 * band-based design had to blend away.
 *
 * Sizes are in `vw` so the composition holds its proportions across viewports
 * instead of the blobs bunching up on a phone.
 */
const BLOBS = [
  { color: "var(--neon-pink)", size: 60, top: -20, right: -15, delay: 0 },
  { color: "var(--neon-violet)", size: 50, top: -5, right: 2, delay: -6 },
  { color: "var(--neon-cyan)", size: 48, bottom: -12, left: -14, delay: -12 },
  { color: "var(--neon-mint)", size: 34, bottom: 6, left: 16, delay: -3, opacity: 0.85 },
  { color: "var(--neon-violet)", size: 36, top: 30, left: 35, delay: -9, opacity: 0.6 },
] as const;

export function Aurora() {
  return (
    <>
      <div className="aurora" aria-hidden>
        {BLOBS.map((blob, i) => (
          <div
            key={i}
            className="aurora-blob"
            style={{
              width: `${blob.size}vw`,
              height: `${blob.size}vw`,
              top: "top" in blob ? `${blob.top}vw` : undefined,
              bottom: "bottom" in blob ? `${blob.bottom}vw` : undefined,
              left: "left" in blob ? `${blob.left}vw` : undefined,
              right: "right" in blob ? `${blob.right}vw` : undefined,
              opacity: "opacity" in blob ? blob.opacity : undefined,
              animationDelay: `${blob.delay}s`,
              background: `radial-gradient(circle at 50% 50%, ${blob.color}, transparent 70%)`,
            }}
          />
        ))}
      </div>
      <div className="grid-overlay" aria-hidden />
    </>
  );
}
