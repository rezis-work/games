import { JokerArena } from "@/components/JokerArena";
import { Suspense } from "react";

export const metadata = {
  title: "Georgian Joker 4P (ჯოკერი) — Neon Vault",
  description:
    "Play 4-player Georgian Joker online with friends or Smart AI Bots — Standard 24-hand & 9s Only, Dealer Restriction, High/Low Jokers, Paper Score Sheet, Premiums & ELO Leaderboard.",
};

export default function JokerPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-6xl px-4 py-12 text-center text-sm text-slate-400">
          Loading Georgian Joker 4P Arena...
        </div>
      }
    >
      <JokerArena />
    </Suspense>
  );
}
