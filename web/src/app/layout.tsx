import type { Metadata } from "next";
import { Archivo, Inter } from "next/font/google";
import "./globals.css";

import { AuthProvider } from "@/components/AuthProvider";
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

export const metadata: Metadata = {
  title: "AI Invoice Generator — Create and download a PDF invoice free",
  description:
    "Describe the job or upload a photo, and get a professional PDF invoice in under a minute. Free, no signup, multi-currency.",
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
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
