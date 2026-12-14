import { z } from "zod";

/** How the invoice looks. Mirrors `Style` in api/app/schemas/invoice.py. */
export const styleSchema = z.object({
  template: z.enum(["classic", "modern", "minimal"]),
  accent: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  font: z.enum(["sans", "serif", "mono"]),
});
export type Style = z.infer<typeof styleSchema>;

/** The free design. The server applies this to anyone not on Pro. */
export const DEFAULT_STYLE: Style = {
  template: "classic",
  accent: "#111113",
  font: "sans",
};

export const TEMPLATES = [
  { value: "classic", label: "Classic" },
  { value: "modern", label: "Modern" },
  { value: "minimal", label: "Minimal" },
] as const;

export const FONTS = [
  { value: "sans", label: "Sans" },
  { value: "serif", label: "Serif" },
  { value: "mono", label: "Mono" },
] as const;

/** Black or white, whichever reads on the accent. Mirrors `on_accent`. */
export function onAccent(accent: string): string {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(accent.slice(i, i + 2), 16));
  return (r * 299 + g * 587 + b * 114) / 1000 > 150 ? "#111113" : "#ffffff";
}
