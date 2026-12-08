"use client";

import { SportsCommunityPanel } from "@/components/SportsCommunityPanel";
import { useI18n } from "@/lib/i18n";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";

function SportsBetsHubInner() {
  const { locale } = useI18n();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const userParam = searchParams.get("user") ?? "";
  const betParam = searchParams.get("bet") ?? undefined;

  const [view, setView] = useState<"all-bets" | "leaderboard">(
    tabParam === "leaderboard" ? "leaderboard" : "all-bets",
  );

  useEffect(() => {
    if (tabParam === "leaderboard") setView("leaderboard");
    else if (tabParam === "all-bets") setView("all-bets");
  }, [tabParam]);

  return (
    <div className="mx-auto max-w-6xl space-y-4 px-3 pb-12 pt-3 sm:px-4">
      <div className="relative overflow-hidden rounded-3xl border border-emerald-400/30 bg-gradient-to-br from-[#072320] via-[#0c1426] to-[#11152c] p-5 shadow-2xl sm:p-6">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-3 py-1 text-[11px] font-black uppercase tracking-widest text-emerald-200">
              ⚽ Public Sportsbook Ledger
            </div>
            <h1 className="mt-2 text-2xl font-black text-white sm:text-3xl">
              {locale === "ka"
                ? "ყველა მომხმარებლის ბილეთები და რეიტინგი"
                : "All Users' Bets & Top Bettors"}
            </h1>
            <p className="mt-1 text-xs text-slate-300 sm:text-sm">
              {locale === "ka"
                ? "დაათვალიერე ყველა დადებული ბილეთი, ნახე სრული დეტალები მოდალში და ადევნე თვალი საუკეთესო ბეთერებს."
                : "Browse every football ticket placed across Neon Vault, inspect full leg-by-leg details, and track top bettors."}
            </p>
          </div>
          <Link
            href="/sports"
            className="inline-flex items-center justify-center rounded-xl bg-gradient-to-r from-emerald-400 to-cyan-400 px-4 py-2.5 text-xs font-black text-slate-950 shadow-lg hover:brightness-110"
          >
            ← {locale === "ka" ? "დაბრუნება მატჩებზე" : "Back to Football Odds"}
          </Link>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setView("all-bets")}
            className={`cursor-pointer rounded-xl px-4 py-2 text-xs font-black transition sm:text-sm ${
              view === "all-bets"
                ? "bg-emerald-500 text-slate-950 shadow-md"
                : "border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10"
            }`}
          >
            🎟️ {locale === "ka" ? "ყველა ბილეთი" : "All Users' Bets"}
          </button>
          <button
            type="button"
            onClick={() => setView("leaderboard")}
            className={`cursor-pointer rounded-xl px-4 py-2 text-xs font-black transition sm:text-sm ${
              view === "leaderboard"
                ? "bg-amber-400 text-slate-950 shadow-md"
                : "border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10"
            }`}
          >
            🏆 {locale === "ka" ? "საუკეთესო ბეთერები" : "Top Bettors Leaderboard"}
          </button>
        </div>
      </div>

      <SportsCommunityPanel
        view={view}
        locale={locale}
        initialUsername={userParam}
        initialBetId={betParam}
        onSwitchView={setView}
      />
    </div>
  );
}

export default function SportsBetsPage() {
  return (
    <Suspense
      fallback={
        <div className="mx-auto max-w-5xl px-4 py-12 text-center text-sm font-bold text-slate-400">
          Loading Community Bets &amp; Leaderboard…
        </div>
      }
    >
      <SportsBetsHubInner />
    </Suspense>
  );
}
