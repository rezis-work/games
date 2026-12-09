import { AuthModal } from "@/components/AuthModal";
import { CasinoProvider } from "@/components/CasinoProvider";
import { ChallengeToast } from "@/components/ChallengeToast";
import { Navbar } from "@/components/Navbar";
import { PwaProvider } from "@/components/PwaInstallPrompt";
import { SiteFooter } from "@/components/SiteFooter";
import { I18nProvider } from "@/lib/i18n";
import type { Metadata, Viewport } from "next";
import { Noto_Sans_Georgian } from "next/font/google";
import type { ReactNode } from "react";
import "./globals.css";

const notoGeorgian = Noto_Sans_Georgian({
  subsets: ["georgian", "latin"],
  weight: ["400", "500", "600", "700", "800", "900"],
  variable: "--font-georgian",
  display: "swap",
});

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
    "Play 1v1 Multiplayer Durak & Backgammon plus 21 luxury casino originals, cascading & retro video slots, and classic VIP table games.",
  applicationName: "Neon Vault",
  appleWebApp: {
    capable: true,
    title: "Neon Vault",
    statusBarStyle: "black-translucent",
  },
  formatDetection: {
    telephone: false,
  },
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
    title: "Neon Vault — 1v1 Durak, Backgammon & 21 Casino Games",
    description:
      "Play 1v1 Multiplayer Durak & Backgammon with friends plus 21 fast-paced casino originals, video slots, and VIP tables.",
  },
  twitter: {
    card: "summary_large_image",
    title: "Neon Vault — Online Casino",
    description:
      "1v1 Durak & Backgammon PvP + 21 casino originals, video slots, and classic VIP tables powered by 60fps PixiJS.",
  },
};

export const viewport: Viewport = {
  themeColor: "#070b14",
  colorScheme: "dark",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`dark ${notoGeorgian.variable}`}>
      <body
        className="flex min-h-[100dvh] flex-col bg-[#070b14] text-slate-100 antialiased selection:bg-emerald-500/30"
        style={{ fontFamily: "var(--font-georgian), Inter, ui-sans-serif, system-ui, sans-serif" }}
      >
        <I18nProvider>
          <PwaProvider>
            <CasinoProvider>
              <Navbar />
              <main className="px-safe flex-1">{children}</main>
              <SiteFooter />
              <AuthModal />
              <ChallengeToast />
            </CasinoProvider>
          </PwaProvider>
        </I18nProvider>
      </body>
    </html>
  );
}
