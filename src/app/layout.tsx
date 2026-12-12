import type { Metadata, Viewport } from "next";
import "./globals.css";
import { APP_NAME } from "@/lib/brand";

const site = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(site),
  openGraph: { title: APP_NAME, description: "How much of your Solana wallet could you actually sell?", type: "website" },
  twitter: { card: "summary_large_image" },
  title: `${APP_NAME}: how much of your Solana wallet could you actually sell?`,
  description: "Paste a Solana wallet address and see its paper value next to an estimate of what the market could really pay today. Read-only.",
};

export const viewport: Viewport = { themeColor: "#0b0d10", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
