import type { Metadata, Viewport } from "next";
import "@fontsource-variable/public-sans";
import "@fontsource-variable/bodoni-moda";
import "@fontsource/ibm-plex-mono/400.css";
import "@fontsource/ibm-plex-mono/600.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Vyra — money, answered with screens",
  description: "A personal finance app where every question opens the right screen. Built with OpenUI.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#14332d" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
