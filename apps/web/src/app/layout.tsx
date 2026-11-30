import { AuthModal } from "@/components/AuthModal";
import { CasinoProvider } from "@/components/CasinoProvider";
import { Navbar } from "@/components/Navbar";
import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Neon Vault — Online Casino",
  description:
    "Play 10 fast-paced casino originals, video slots, and classic Vegas table games with live leaderboards and instant gameplay.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="flex min-h-screen flex-col bg-[#070b14] text-slate-100 antialiased selection:bg-emerald-500/30">
        <CasinoProvider>
          <Navbar />
          <main className="flex-1">{children}</main>
          <footer className="border-t border-slate-800/80 bg-[#0b1120] py-6 text-center text-xs text-slate-500">
            Neon Vault Casino • Virtual Play-Money Entertainment
          </footer>
          <AuthModal />
        </CasinoProvider>
      </body>
    </html>
  );
}
