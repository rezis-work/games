"use client";

import { SportsAiPredictionsPanel } from "@/components/SportsAiPredictionsPanel";
import { useI18n } from "@/lib/i18n";
import Link from "next/link";

export default function SportsPredictionsPage() {
  const { locale } = useI18n();
  const isKa = locale === "ka";

  return (
    <div className="mx-auto max-w-6xl space-y-4 px-3 pb-12 pt-3 sm:px-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/sports"
          className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-slate-900/80 px-3.5 py-2 text-xs font-black text-slate-200 transition hover:bg-slate-800 hover:text-white"
        >
          <span>←</span>
          <span>{isKa ? "დაბრუნება მატჩებზე" : "Back to Football Sportsbook"}</span>
        </Link>
        <Link
          href="/sports/bets"
          className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-3.5 py-2 text-xs font-black text-emerald-200 transition hover:bg-emerald-500/20"
        >
          <span>{isKa ? "🎟️ ყველა ბილეთი და რეიტინგი ↗" : "🎟️ All Bets & Leaderboard ↗"}</span>
        </Link>
      </div>

      <SportsAiPredictionsPanel />
    </div>
  );
}
