import { BackgammonArena } from "@/components/BackgammonArena";
import type { Metadata } from "next";
import { Suspense } from "react";

export const metadata: Metadata = {
  title: "Backgammon PvP & Leaderboard",
  description:
    "Add friends, challenge them to real-time 1v1 Backgammon, agree on stakes ($50 default), rematch instantly, and climb the ELO leaderboard.",
};

export default function BackgammonPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl px-4 py-12 text-center font-mono text-xs text-slate-400">
          Loading Backgammon PvP Arena...
        </div>
      }
    >
      <BackgammonArena />
    </Suspense>
  );
}
