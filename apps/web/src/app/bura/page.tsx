import { BuraArena } from "@/components/BuraArena";
import type { Metadata } from "next";
import { Suspense } from "react";

export const metadata: Metadata = {
  title: "3-Card Bura (3 კარტა ბურა) — Neon Vault",
  description:
    "Play authentic 20-card Georgian 3-Card Bura (J, Q, K, 10, A) online 1v1 with friends, shareable play links, or 3-tier NPC bots — Davi–Shash doubling cube, memory-based 31 claims & ELO leaderboard.",
};

export default function BuraPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl px-4 py-12 text-center text-sm text-slate-400">
          Loading 3-Card Bura Arena...
        </div>
      }
    >
      <BuraArena />
    </Suspense>
  );
}
