import type { Metadata } from "next";
import { Archivo, Inter } from "next/font/google";
import "./globals.css";

import { Analytics } from "@/components/Analytics";
import { AuthProvider } from "@/components/AuthProvider";
import { CookieBanner } from "@/components/CookieConsent";
import { SITE_NAME, SITE_URL } from "@/lib/site";
import { THEME_INIT_SCRIPT } from "@/lib/useTheme";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

// Display face for the wordmark and headings — wide-tracked and geometric,
// which is what carries the neon treatment.
const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin"],
  weight: ["500", "600", "700", "800"],
});

const DESCRIPTION =
  "Describe the job or upload a photo, and get a professional PDF invoice in under a minute. Free, no signup, multi-currency.";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${SITE_NAME} — Create and download a PDF invoice free`,
    template: `%s — ${SITE_NAME}`,
  },
  description: DESCRIPTION,
  openGraph: { type: "website", siteName: SITE_NAME, description: DESCRIPTION },
  twitter: { card: "summary_large_image" },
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
      <body className={`${inter.variable} ${archivo.variable} antialiased`}>
        <AuthProvider>
          {children}
          <CookieBanner />
          <Analytics />
        </AuthProvider>
      </body>
    </html>
  );
}
