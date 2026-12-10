import type { Metadata, Viewport } from "next";
import Script from "next/script";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import { Providers } from "@/components/providers";
import { APPEARANCE_BOOT } from "@/lib/client/appearance";
import "./globals.css";

export const metadata: Metadata = {
  title: "TON FILE — your private workspace for client work",
  description: "Deliver work, collect revisions, get approved and paid — all through one secure link inside Telegram.",
  icons: { icon: "/icon-32.png", apple: "/icon-180.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  userScalable: false,
  viewportFit: "cover",
  themeColor: "#09090d",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="violet" data-motion="on" suppressHydrationWarning className={`${GeistSans.variable} ${GeistMono.variable} dark`}>
      <head>
        {/* Applies the saved accent theme before first paint (no colour flash) */}
        <script dangerouslySetInnerHTML={{ __html: APPEARANCE_BOOT }} />
        {/* Official Telegram Mini Apps SDK — must load before app code */}
        <Script src="https://telegram.org/js/telegram-web-app.js" strategy="beforeInteractive" />
      </head>
      <body className="font-sans">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
