import type { Metadata } from "next";
import { IBM_Plex_Sans } from "next/font/google";
import "./globals.css";

import { Analytics } from "@/components/Analytics";
import { AuthProvider } from "@/components/AuthProvider";
import { CookieBanner } from "@/components/CookieConsent";
import { AD_CLIENT } from "@/lib/ads";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import { THEME_INIT_SCRIPT } from "@/lib/useTheme";

// Drawn for business documents, with figures of equal width, so that columns
// of money line up.
const plex = IBM_Plex_Sans({
  variable: "--font-plex",
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700"],
});

const DESCRIPTION =
  "Describe the job, say it out loud or upload a receipt, and AI fills in a professional PDF invoice for you to check.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${SITE_NAME} — Free AI invoice generator`,
    template: `%s — ${SITE_NAME}`,
  },
  description: DESCRIPTION,
  openGraph: { type: "website", siteName: SITE_NAME, description: DESCRIPTION },
  twitter: { card: "summary_large_image" },
  // How AdSense checks that the site is ours, without loading any ad code.
  ...(AD_CLIENT && { other: { "google-adsense-account": AD_CLIENT } }),
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Applies the theme class before first paint. Without this the page
            renders in the default theme and then flips, which is worse than no
            toggle at all. */}
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className={`${plex.variable} antialiased`}>
        <AuthProvider>
          {children}
          <CookieBanner />
          <Analytics />
        </AuthProvider>
      </body>
    </html>
  );
}
