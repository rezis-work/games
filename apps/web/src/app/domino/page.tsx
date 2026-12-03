import { DominoArena } from "@/components/DominoArena";
import type { Metadata } from "next";
import { Suspense } from "react";

export const metadata: Metadata = {
  title: "Dominoes Arena (დომინო) — Neon Vault",
  description:
    "Play Double-Six Draw & Block Dominoes online 1v1 with friends, shareable play links, or 3-tier NPC bots — smooth 60fps snake chain table, 100/150 pt matches & ELO leaderboard.",
};

export default function DominoPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl px-4 py-12 text-center text-sm text-slate-400">
          Loading Dominoes Arena...
        </div>
      }
    >
      <DominoArena />
    </Suspense>
  );
}
