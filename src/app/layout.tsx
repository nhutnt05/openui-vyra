import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin", "vietnamese"] });

export const metadata: Metadata = {
  title: "Vyra — money, answered with screens",
  description: "A personal finance app where every question opens the right screen. Built with OpenUI.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0f0d1a" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={inter.className}>{children}</body>
    </html>
  );
}
