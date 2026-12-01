import { DurakArena } from "@/components/DurakArena";
import type { Metadata } from "next";
import { Suspense } from "react";

export const metadata: Metadata = {
  title: "Durak PvP Arena & ELO Leaderboard",
  description:
    "Play 1v1 Multiplayer Durak (36-card Podkidnoy & Perevodnoy) with friends at Neon Vault. Agree on stakes ($50 default, 0% rake), rematch anytime, and climb the ELO leaderboard.",
};

export default function DurakPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl px-4 py-12 text-center text-sm text-slate-400">
          Loading Durak PvP Arena...
        </div>
      }
    >
      <DurakArena />
    </Suspense>
  );
}
