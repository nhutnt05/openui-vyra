import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "./globals.css";

export const metadata: Metadata = {
  title: "Vyra — money, answered with screens",
  description: "A personal finance app where every question opens the right screen. Built with OpenUI.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0f0d1a" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>{children}</body>
    </html>
  );
}
