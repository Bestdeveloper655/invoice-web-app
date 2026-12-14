import { ImageResponse } from "next/og";

import { SITE_NAME } from "@/lib/site";

export const alt = SITE_NAME;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The card shown when the site is linked in chat or on social media. */
export default function OpenGraphImage() {
  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "center",
        padding: 90,
        background: "#efefef",
        color: "#111113",
      }}
    >
      <div style={{ fontSize: 92, fontWeight: 800, letterSpacing: -3 }}>{SITE_NAME}</div>
      <div style={{ fontSize: 38, marginTop: 24, color: "#4a4a4f" }}>
        Create and download a PDF invoice. Free, no signup.
      </div>
    </div>,
    size,
  );
}
