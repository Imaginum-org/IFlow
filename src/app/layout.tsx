import type { Metadata, Viewport } from "next";
import { Figtree, JetBrains_Mono, Parkinsans, Shantell_Sans } from "next/font/google";
import "./globals.css";

// Everything people read and click, on the website and in the app.
const figtree = Figtree({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

// Headings only.
const parkinsans = Parkinsans({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
  adjustFontFallback: false, // Next has no metrics for it
  fallback: ["Figtree", "system-ui", "sans-serif"],
});

// The marker: a few hand-written notes next to the drawings, never interface text.
const shantell = Shantell_Sans({
  subsets: ["latin"],
  weight: ["500"],
  variable: "--font-marker",
  display: "swap",
  preload: false,
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
});

export const metadata: Metadata = {
  metadataBase: process.env.APP_URL ? new URL(process.env.APP_URL) : undefined,
  title: "IFlow",
  description: "Boards, page-by-page delivery tracking, meetings and a team wiki in one workspace.",
  icons: {
    icon: "/logo.png",
    shortcut: "/logo.png",
    apple: "/logo-large.png",
  },
  applicationName: "IFlow",
  // "Add to Home Screen" opens full-screen like a native app on iOS.
  appleWebApp: { capable: true, title: "IFlow", statusBarStyle: "black-translucent" },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Let content extend under the notch / home indicator; the shell pads with safe-area insets.
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#0b3440" },
    { media: "(prefers-color-scheme: dark)", color: "#06161a" },
  ],
};

import { Providers } from "@/components/Providers";

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={`${figtree.variable} ${parkinsans.variable} ${shantell.variable} ${jetbrainsMono.variable} font-sans antialiased`}>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
