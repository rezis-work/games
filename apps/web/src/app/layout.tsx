import { AuthModal } from "@/components/AuthModal";
import { NeonVaultLogo } from "@/components/BrandLogo";
import { CasinoProvider } from "@/components/CasinoProvider";
import { ChallengeToast } from "@/components/ChallengeToast";
import { Navbar } from "@/components/Navbar";
import type { Metadata, Viewport } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(
    process.env.NEXT_PUBLIC_SITE_URL ??
      (process.env.VERCEL_PROJECT_PRODUCTION_URL
        ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
        : "http://localhost:3000"),
  ),
  title: {
    default: "Neon Vault — Online Casino",
    template: "%s | Neon Vault Casino",
  },
  description:
    "Play 21 luxury casino originals, cascading & retro video slots, and classic VIP table games with 60fps gameplay and instant virtual play-money payouts.",
  applicationName: "Neon Vault Casino",
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icon.svg", type: "image/svg+xml" },
      { url: "/favicon-32x32.png", sizes: "32x32", type: "image/png" },
      { url: "/favicon-16x16.png", sizes: "16x16", type: "image/png" },
    ],
    apple: [{ url: "/apple-icon.png", sizes: "180x180", type: "image/png" }],
  },
  openGraph: {
    type: "website",
    siteName: "Neon Vault Casino",
    title: "Neon Vault — 21 Casino Originals, Slots & VIP Tables",
    description:
      "Play 21 fast-paced casino originals, 6×5 cascading & 3×3 retro slots, and classic Vegas VIP table games in one sleek vault.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Neon Vault — Online Casino",
    description:
      "21 casino originals, video slots, and classic VIP tables powered by 60fps PixiJS.",
  },
};

export const viewport: Viewport = {
  themeColor: "#070b14",
  colorScheme: "dark",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="flex min-h-screen flex-col bg-[#070b14] text-slate-100 antialiased selection:bg-emerald-500/30">
        <CasinoProvider>
          <Navbar />
          <main className="flex-1">{children}</main>
          <footer className="border-t border-slate-800/80 bg-[#0b1120] py-8">
            <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-4 sm:flex-row sm:px-6">
              <Link href="/" className="transition hover:opacity-90">
                <NeonVaultLogo size="sm" />
              </Link>
              <div className="text-center text-xs text-slate-500 sm:text-right">
                <div>Neon Vault Casino • 21 Live Games • Virtual Play-Money Entertainment</div>
              </div>
            </div>
          </footer>
          <AuthModal />
          <ChallengeToast />
        </CasinoProvider>
      </body>
    </html>
  );
}
