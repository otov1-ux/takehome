import type { Metadata, Viewport } from "next";
import "./globals.css";

const site = process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "http://localhost:3000";

export const metadata: Metadata = {
  metadataBase: new URL(site),
  openGraph: { title: "Sellable", description: "How much of your Solana wallet could you actually sell?", type: "website" },
  twitter: { card: "summary_large_image" },
  title: "Sellable — what your Solana wallet is really worth",
  description: "See the paper value of a Solana wallet next to what you could actually sell it for, using live liquidity data.",
};

export const viewport: Viewport = { themeColor: "#0b0d10", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="flex min-h-full flex-col">{children}</body>
    </html>
  );
}
