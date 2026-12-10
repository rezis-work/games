"use client";

import {
  type MistakeCategory,
  type SportsAiLearningResponse,
  type SportsAiPostmortemView,
  sportsApi,
} from "@/lib/apiTransport";
import { useI18n } from "@/lib/i18n";
import { formatMoney } from "@casino/game-sdk";
import { useCallback, useEffect, useState } from "react";
import { useCasino } from "./CasinoProvider";
import { GlassSegmentedTabs, SpotlightCard, TweakButton } from "./TweakUi";

const MISTAKE_LABELS: Record<MistakeCategory, { en: string; ka: string; emoji: string }> = {
  none: { en: "Clean Hit (No Mistake)", ka: "ზუსტი პროგნოზი", emoji: "✅" },
  overconfident_favorite: {
    en: "Overconfident Favorite",
    ka: "ფავორიტის გადაფასება",
    emoji: "⚠️",
  },
  underestimated_fatigue: {
    en: "Underestimated Fatigue",
    ka: "გადაღლილობის შეუფასებლობა",
    emoji: "🔋",
  },
  missed_injury_impact: {
    en: "Missed Injury Impact",
    ka: "ტრავმების გავლენა",
    emoji: "🚑",
  },
  draw_underestimated: {
    en: "Draw Underestimated",
    ka: "ფრის დაბალი შეფასება",
    emoji: "🤝",
  },
  goals_overestimated: {
    en: "Goals Overestimated",
    ka: "გოლების გადაჭარბებული პროგნოზი",
    emoji: "📉",
  },
  goals_underestimated: {
    en: "Goals Underestimated",
    ka: "გოლების შეუფასებლობა",
    emoji: "📈",
  },
  home_bias: {
    en: "Home Advantage Bias",
    ka: "მასპინძლის გადაფასება",
    emoji: "🏟️",
  },
  away_upset: {
    en: "Away Upset",
    ka: "სტუმრის სენსაცია",
    emoji: "⚡",
  },
  market_selection_error: {
    en: "Market Selection Error",
    ka: "ბაზრის არასწორი არჩევანი",
    emoji: "🎯",
  },
  tactical_misread: {
    en: "Tactical Misread",
    ka: "ტაქტიკური აცდენა",
    emoji: "📋",
  },
};

const MARKET_LABELS: Record<string, { en: string; ka: string }> = {
  h2h: { en: "1X2 Match Winner", ka: "1X2 ძირითადი შედეგი" },
  double_chance: { en: "Double Chance", ka: "ორმაგი შანსი" },
  totals: { en: "Over / Under 2.5", ka: "მეტი / ნაკლები 2.5" },
  btts: { en: "Both Teams To Score", ka: "ორივე გაიტანს (BTTS)" },
  dnb: { en: "Draw No Bet", ka: "ფრის გარეშე (DNB)" },
};

function formatDateCompact(iso: string, locale: "en" | "ka"): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString(locale === "ka" ? "ka-GE" : "en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function ClubMini({ src, name }: { src: string | null; name: string }) {
  if (!src) {
    return (
      <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-white/15 bg-slate-800 font-mono text-[8px] font-black text-emerald-300">
        {name.slice(0, 2).toUpperCase()}
      </span>
    );
  }
  return <img src={src} alt={name} className="h-5 w-5 shrink-0 object-contain drop-shadow" />;
}

export interface SportsAiLearningPanelProps {
  readonly leagueScope: "ALL" | "PL" | "CL";
}

export function SportsAiLearningPanel({ leagueScope }: SportsAiLearningPanelProps) {
  const { locale } = useI18n();
  const isKa = locale === "ka";
  const { subscribeRealtime } = useCasino();

  const [resultFilter, setResultFilter] = useState<"all" | "won" | "lost">("all");
  const [mistakeFilter, setMistakeFilter] = useState<string>("all");
  const [page, setPage] = useState(1);
  const [prevLeague, setPrevLeague] = useState(leagueScope);
  if (prevLeague !== leagueScope) {
    setPrevLeague(leagueScope);
    setPage(1);
  }
  const [data, setData] = useState<SportsAiLearningResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [runningAudit, setRunningAudit] = useState(false);
  const [banner, setBanner] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadLearning = useCallback(async () => {
    try {
      const res = await sportsApi.getLearning({
        league: leagueScope,
        result: resultFilter,
        mistake: mistakeFilter,
        page,
        pageSize: 8,
      });
      setData(res);
      setError(null);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isKa
            ? "თვითსწავლების მონაცემების ჩატვირთვა ვერ მოხერხდა"
            : "Failed to load AI self-learning audit",
      );
    } finally {
      setLoading(false);
    }
  }, [leagueScope, resultFilter, mistakeFilter, page, isKa]);

  useEffect(() => {
    void loadLearning();
  }, [loadLearning]);

  useEffect(() => {
    return subscribeRealtime((ev) => {
      if (ev.type === "sports:ai_improved" || ev.type === "sports:settled") {
        void loadLearning();
      }
    });
  }, [subscribeRealtime, loadLearning]);

  // Live 3s polling while a background self-improvement audit batch is actively running
  const isCronRunning = Boolean(data?.cronStatus.running);
  useEffect(() => {
    if (!isCronRunning) return;
    const id = window.setInterval(() => {
      void loadLearning();
    }, 3000);
    return () => window.clearInterval(id);
  }, [isCronRunning, loadLearning]);

  const handleRunAudit = async () => {
    setRunningAudit(true);
    setError(null);
    setBanner(null);
    try {
      const res = await sportsApi.runSelfImprovement({ async: true, maxMatches: 12 });
      if (res.skippedAlreadyRunning) {
        setBanner(
          isKa
            ? "AI აუდიტი უკვე მიმდინარეობს ფონურ რეჟიმში — შედეგი ავტომატურად გამოჩნდება."
            : "Self-improvement audit is already running in the background — results stream in live.",
        );
      } else if (res.async && res.started) {
        const count = res.pendingReviews ?? 0;
        setBanner(
          count > 0
            ? isKa
              ? `დაიწყო ${count} დასრულებული მატჩის ფონური AI აუდიტი — შედეგები ლაივში გამოჩნდება!`
              : `Background AI audit started for ${count} finished match${count === 1 ? "" : "es"} — updating live!`
            : isKa
              ? "ყველა დასრულებული AI პროგნოზი უკვე შეფასებულია."
              : "All finished AI predictions are already audited.",
        );
      } else if (res.reviewedCount > 0) {
        setBanner(
          isKa
            ? `შემოწმდა ${res.reviewedCount} დასრულებული მატჩი • Playbook განახლდა v${res.playbookVersion}-მდე!`
            : `Audited ${res.reviewedCount} finished match${res.reviewedCount === 1 ? "" : "es"} • Playbook evolved to v${res.playbookVersion}!`,
        );
      } else {
        setBanner(
          isKa
            ? `ყველა დასრულებული AI პროგნოზი უკვე შეფასებულია (Playbook v${res.playbookVersion}).`
            : `All finished AI predictions are already audited (Playbook v${res.playbookVersion}).`,
        );
      }
      await loadLearning();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : isKa
            ? "თვითსწავლების გაშვება ვერ მოხერხდა"
            : "Could not run self-improvement audit",
      );
    } finally {
      setRunningAudit(false);
    }
  };

  if (loading) {
    return (
      <div className="rounded-3xl border border-white/10 bg-slate-950/70 p-10 text-center text-sm text-slate-400">
        {isKa
          ? "იტვირთება AI თვითსწავლებისა და შეცდომების ანალიზი…"
          : "Loading AI self-learning playbook & post-mortem audit…"}
      </div>
    );
  }

  const pb = data?.playbook;
  const followed = data?.userFollowedStats;
  const cron = data?.cronStatus;
  const postmortems = data?.postmortems ?? [];
  const totalMistakesCount = (pb?.mistakeBreakdown ?? []).reduce((acc, m) => acc + m.count, 0);

  return (
    <div className="space-y-5">
      {/* Top Self-Learning Command Banner */}
      <SpotlightCard className="relative overflow-hidden rounded-3xl border border-emerald-400/30 bg-gradient-to-br from-[#071c19] via-[#0a1326] to-[#150e28] p-5 shadow-xl">
        <div className="pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full bg-emerald-500/15 blur-3xl" />
        <div className="relative z-10 flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-400/40 bg-emerald-500/20 px-3 py-1 text-[11px] font-black text-emerald-200">
                <span>🧠</span>
                <span>
                  {isKa ? `AI მეხსიერება v${pb?.version ?? 1}` : `Playbook v${pb?.version ?? 1}`}
                </span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/35 bg-cyan-500/15 px-3 py-1 text-[11px] font-bold text-cyan-200">
                <span>⏱</span>
                <span>
                  {(cron?.intervalMinutes ?? 1440) >= 1440
                    ? isKa
                      ? "ავტო-აუდიტი: დღეში ერთხელ (24 სთ)"
                      : "Auto-Cron: Daily (24h)"
                    : isKa
                      ? `ავტო-აუდიტი ყოველ ${cron?.intervalMinutes} წუთში`
                      : `Auto-Cron Every ${cron?.intervalMinutes}m`}
                </span>
              </span>
              {(cron?.pendingReviews ?? 0) > 0 && (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-500/20 px-3 py-1 text-[11px] font-black text-amber-200">
                  <span>●</span>
                  <span>
                    {isKa
                      ? `${cron?.pendingReviews} დასრულებული მატჩი ელოდება შეფასებას`
                      : `${cron?.pendingReviews} finished match${cron?.pendingReviews === 1 ? "" : "es"} queued for review`}
                  </span>
                </span>
              )}
            </div>

            <h3 className="text-lg font-black text-white sm:text-xl">
              {isKa
                ? "AI თვითსწავლება, მწვანე/წითელი აუდიტი და შეცდომების გამოსწორება"
                : "Closed-Loop Self-Improvement & Post-Mortem Audit"}
            </h3>
            <p className="max-w-3xl text-xs leading-relaxed text-slate-300">
              {isKa
                ? pb?.promptDirectiveKa ||
                  "ფონური კრონ-ჯობი ავტომატურად ამოწმებს დასრულებულ მატჩებს და AI-ზე დადებულ ფსონებს, პოულობს შეცდომების ზუსტ მიზეზს და შეჰყავს გაკვეთილები Qdrant მეხსიერებაში შემდეგი პროგნოზებისთვის."
                : pb?.promptDirective ||
                  "Background cron automatically audits finished matches and user-followed AI bets, diagnoses why picks went Green or Red, indexes lessons into Qdrant memory, and injects updated rules into every future GPT-6 Luna prediction."}
            </p>
          </div>

          <div className="flex shrink-0 flex-col items-stretch gap-2 sm:items-end">
            <TweakButton
              variant="spark"
              status={runningAudit || cron?.running ? "loading" : "idle"}
              loadingLabel={isKa ? "მიმდინარეობს აუდიტი…" : "Auditing Matches…"}
              onClick={handleRunAudit}
              className="rounded-2xl px-4 py-2.5 text-xs"
            >
              <span className="tk-spark-icon">🧠</span>
              <span>{isKa ? "შეამოწმე და ისწავლე ახლა" : "Run Self-Review Now"}</span>
            </TweakButton>
            {cron?.lastRunAt && (
              <span className="text-[10px] text-slate-400">
                {isKa ? "ბოლო აუდიტი: " : "Last audit: "}
                {formatDateCompact(cron.lastRunAt, locale)}
              </span>
            )}
          </div>
        </div>

        {/* 4 KPI Cards */}
        <div className="relative mt-5 grid grid-cols-2 gap-2.5 lg:grid-cols-4">
          <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-3.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {isKa ? "მწვანე / წითელი შედეგი" : "AI Green vs Red"}
            </p>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-lg font-black text-emerald-300">
                {pb?.greenPicks ?? 0}W
              </span>
              <span className="text-xs text-slate-500">-</span>
              <span className="font-mono text-lg font-black text-rose-300">
                {pb?.redPicks ?? 0}L
              </span>
              <span className="ml-auto rounded-full bg-white/10 px-2 py-0.5 font-mono text-[11px] font-black text-white">
                {pb && pb.greenPicks + pb.redPicks > 0 ? `${pb.hitRate}%` : "—"}
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-3.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {isKa ? "AI რჩევით დადებული ფსონები" : "User-Followed AI Bets"}
            </p>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-lg font-black text-cyan-300">
                {followed?.totalLegs ?? 0}
              </span>
              <span className="text-[11px] text-slate-400">
                ({followed?.wonLegs ?? 0}W / {followed?.lostLegs ?? 0}L
                {(followed?.pendingLegs ?? 0) > 0
                  ? ` • ${followed?.pendingLegs} ${isKa ? "მიმდ." : "live"}`
                  : ""}
                )
              </span>
            </div>
            {(followed?.totalStaked ?? 0) > 0 && (
              <p
                className={`mt-0.5 font-mono text-[10px] font-bold ${
                  (followed?.netProfit ?? 0) >= 0 ? "text-emerald-400" : "text-rose-400"
                }`}
              >
                {isKa ? "მოგება/ზარალი: " : "Net P&L: "}
                {(followed?.netProfit ?? 0) >= 0 ? "+" : "-"}
                {formatMoney(Math.abs(followed?.netProfit ?? 0))}
              </p>
            )}
          </div>

          <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-3.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {isKa ? "კალიბრაცია (Brier)" : "Calibration (Brier)"}
            </p>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-lg font-black text-violet-300">
                {pb?.avgBrierScore !== null && pb?.avgBrierScore !== undefined
                  ? pb.avgBrierScore.toFixed(3)
                  : "—"}
              </span>
              <span className="text-[10px] text-slate-400">
                {pb?.avgBrierScore !== null && pb?.avgBrierScore !== undefined
                  ? pb.avgBrierScore <= 0.55
                    ? isKa
                      ? "მაღალი სიზუსტე"
                      : "Sharp"
                    : pb.avgBrierScore <= 0.68
                      ? isKa
                        ? "კარგი"
                        : "Solid"
                      : isKa
                        ? "იხვეწება"
                        : "Calibrating"
                  : isKa
                    ? "ნაკლები = უკეთესი"
                    : "Lower = sharper"}
              </span>
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-3.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              {isKa ? "აქტიური წესები მეხსიერებაში" : "Active Learned Rules"}
            </p>
            <div className="mt-1 flex items-baseline gap-2">
              <span className="font-mono text-lg font-black text-amber-300">
                {pb?.activeRules.length ?? 0}
              </span>
              <span className="text-[11px] text-slate-400">
                {isKa
                  ? `${pb?.matchesReviewed ?? 0} აუდიტიდან`
                  : `from ${pb?.matchesReviewed ?? 0} audits`}
              </span>
            </div>
          </div>
        </div>
      </SpotlightCard>

      {banner && (
        <div className="rounded-2xl border border-emerald-400/35 bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-200">
          ✓ {banner}
        </div>
      )}
      {error && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-950/40 px-4 py-2.5 text-xs font-semibold text-rose-200">
          ⚠ {error}
        </div>
      )}

      {/* Market Accuracy + Mistake Breakdown */}
      <div className="grid gap-4 lg:grid-cols-2">
        {/* Market Accuracy */}
        <div className="space-y-3 rounded-3xl border border-white/10 bg-slate-950/70 p-4">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-300">
              📊 {isKa ? "სიზუსტე ბაზრების მიხედვით" : "Accuracy by Betting Market"}
            </h4>
            <span className="text-[10px] text-slate-500">
              {isKa ? "მოგება % და ROI" : "Hit Rate & Flat-Stake ROI"}
            </span>
          </div>

          {!pb || pb.marketAccuracy.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              {isKa
                ? "ბაზრების სტატისტიკა შეივსება პირველი დასრულებული მატჩების შემოწმების შემდეგ."
                : "Market accuracy bars will populate after the first finished matches are audited."}
            </p>
          ) : (
            <div className="space-y-2.5">
              {pb.marketAccuracy.map((m) => {
                const label = MARKET_LABELS[m.market];
                return (
                  <div
                    key={m.market}
                    className="rounded-xl border border-white/5 bg-slate-900/70 p-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-white">
                        {label ? (isKa ? label.ka : label.en) : m.market}
                      </span>
                      <div className="flex items-center gap-2 font-mono text-[11px]">
                        <span className="text-slate-300">
                          {m.won}W-{m.lost}L
                        </span>
                        <span className="font-black text-emerald-300">{m.hitRate}%</span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-black ${
                            m.simulatedRoiPct >= 0
                              ? "bg-emerald-500/20 text-emerald-300"
                              : "bg-rose-500/20 text-rose-300"
                          }`}
                        >
                          ROI {m.simulatedRoiPct >= 0 ? "+" : ""}
                          {m.simulatedRoiPct}%
                        </span>
                      </div>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-800">
                      <div
                        className={`h-full rounded-full ${
                          m.hitRate >= 60
                            ? "bg-gradient-to-r from-emerald-400 to-cyan-400"
                            : m.hitRate >= 45
                              ? "bg-gradient-to-r from-amber-400 to-orange-400"
                              : "bg-gradient-to-r from-rose-500 to-red-500"
                        }`}
                        style={{ width: `${Math.max(5, m.hitRate)}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Mistake Taxonomy Breakdown */}
        <div className="space-y-3 rounded-3xl border border-white/10 bg-slate-950/70 p-4">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-black uppercase tracking-wider text-slate-300">
              🔍 {isKa ? "სად შეცდა AI (შეცდომების ტიპები)" : "Where AI Missed (Mistake Breakdown)"}
            </h4>
            {mistakeFilter !== "all" && (
              <button
                type="button"
                onClick={() => {
                  setMistakeFilter("all");
                  setPage(1);
                }}
                className="text-[11px] font-bold text-cyan-300 hover:underline"
              >
                {isKa ? "ფილტრის გასუფთავება" : "Clear filter"}
              </button>
            )}
          </div>

          {!pb || pb.mistakeBreakdown.length === 0 ? (
            <p className="py-6 text-center text-xs text-slate-500">
              {isKa
                ? "წითელი პროგნოზის შემთხვევაში აქ გამოჩნდება შეცდომის ზუსტი კატეგორიები."
                : "Whenever a prediction misses, exact mistake categories are diagnosed and tracked here."}
            </p>
          ) : (
            <div className="space-y-2">
              {pb.mistakeBreakdown.map((item) => {
                const meta = MISTAKE_LABELS[item.category] ?? MISTAKE_LABELS.tactical_misread;
                const pct =
                  totalMistakesCount > 0 ? Math.round((item.count / totalMistakesCount) * 100) : 0;
                const active = mistakeFilter === item.category;
                return (
                  <button
                    key={item.category}
                    type="button"
                    onClick={() => {
                      setMistakeFilter(active ? "all" : item.category);
                      setPage(1);
                    }}
                    className={`w-full rounded-xl border p-2.5 text-left transition ${
                      active
                        ? "border-rose-400/60 bg-rose-500/15"
                        : "border-white/5 bg-slate-900/70 hover:border-white/20"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-bold text-slate-100">
                        {meta.emoji} {isKa ? meta.ka : meta.en}
                      </span>
                      <span className="font-mono text-[11px] font-black text-rose-300">
                        {item.count}x ({pct}%)
                      </span>
                    </div>
                    <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-rose-500 to-amber-400"
                        style={{ width: `${Math.max(8, pct)}%` }}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Active Learned Rules fed into future GPT-6 Luna prompts */}
      {pb && pb.activeRules.length > 0 && (
        <div className="space-y-3 rounded-3xl border border-violet-400/25 bg-violet-950/15 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h4 className="text-xs font-black uppercase tracking-wider text-violet-200">
              ⚡{" "}
              {isKa
                ? `აქტიური თვითნასწავლი წესები (${pb.activeRules.length}) — ავტომატურად გამოიყენება შემდეგ პროგნოზებში`
                : `Active Self-Learned Rules (${pb.activeRules.length}) — Automatically Applied to Future Predictions`}
            </h4>
          </div>
          <div className="grid gap-2.5 md:grid-cols-2">
            {pb.activeRules.map((r, idx) => (
              <div
                key={`${r.appliesTo}-${idx}`}
                className="rounded-2xl border border-white/10 bg-slate-950/75 p-3"
              >
                <div className="flex items-center justify-between gap-2 text-[10px]">
                  <span className="font-bold text-cyan-300">{r.appliesTo}</span>
                  <span
                    className={`rounded-full px-2 py-0.5 font-black uppercase ${
                      r.weight === "high"
                        ? "bg-rose-500/20 text-rose-300"
                        : r.weight === "medium"
                          ? "bg-amber-500/20 text-amber-200"
                          : "bg-slate-700 text-slate-300"
                    }`}
                  >
                    {r.weight}
                  </span>
                </div>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-200">
                  {isKa ? r.ruleKa || r.rule : r.rule}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Match-by-Match Post-Mortem Audit Log */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-black uppercase tracking-wider text-slate-200">
            🧾{" "}
            {isKa
              ? `დასრულებული მატჩების AI აუდიტი (${data?.pagination.totalItems ?? 0})`
              : `Match-by-Match Post-Mortem Audit Log (${data?.pagination.totalItems ?? 0})`}
          </h4>
          <GlassSegmentedTabs
            size="sm"
            value={resultFilter}
            onChange={(next) => {
              setResultFilter(next);
              setPage(1);
            }}
            options={[
              { id: "all", label: isKa ? "ყველა" : "All", accent: "cyan" },
              { id: "won", label: isKa ? "✅ მწვანე" : "✅ Green Only", accent: "emerald" },
              { id: "lost", label: isKa ? "❌ წითელი" : "❌ Red Only", accent: "rose" },
            ]}
          />
        </div>

        {postmortems.length === 0 ? (
          <div className="rounded-3xl border border-white/10 bg-slate-950/60 p-8 text-center">
            <p className="text-sm font-bold text-white">
              {isKa
                ? "აუდიტირებული მატჩები ჯერ არ არის"
                : "No post-mortem match audits recorded yet"}
            </p>
            <p className="mt-1 text-xs text-slate-400">
              {isKa
                ? "როგორც კი AI-ით გაანალიზებული მატჩი დასრულდება, დღიური კრონ-ჯობი (ან ხელით გაშვება) ავტომატურად შეამოწმებს შედეგს, გამოავლენს შეცდომებს და გააუმჯობესებს მოდელს."
                : "Once any AI-predicted fixture finishes, the daily cron (or clicking Run Self-Review Now) will audit what went right/wrong and update the Playbook."}
            </p>
          </div>
        ) : (
          <div className="space-y-3">
            {postmortems.map((pm: SportsAiPostmortemView) => {
              const isGreen = pm.pickResult === "won";
              const isVoid = pm.pickResult === "void";
              const mistakeMeta =
                MISTAKE_LABELS[pm.mistakeCategory] ?? MISTAKE_LABELS.tactical_misread;
              const rights =
                isKa && pm.whatWentRightKa.length ? pm.whatWentRightKa : pm.whatWentRight;
              const wrongs =
                isKa && pm.whatWentWrongKa.length ? pm.whatWentWrongKa : pm.whatWentWrong;
              const pickLabel = isKa
                ? (pm.recommendedLabelKa ?? pm.recommendedLabel)
                : pm.recommendedLabel;

              return (
                <div
                  key={pm.id}
                  className={`rounded-2xl border p-4 ${
                    isGreen
                      ? "border-emerald-400/30 bg-emerald-950/15"
                      : isVoid
                        ? "border-amber-400/30 bg-amber-950/15"
                        : "border-rose-400/30 bg-rose-950/15"
                  }`}
                >
                  {/* Card Header */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span
                        className={`rounded-full px-2.5 py-0.5 text-[10px] font-black uppercase ${
                          isGreen
                            ? "bg-emerald-500/25 text-emerald-200"
                            : isVoid
                              ? "bg-amber-500/25 text-amber-200"
                              : "bg-rose-500/25 text-rose-200"
                        }`}
                      >
                        {isGreen
                          ? isKa
                            ? "✅ მწვანე (გავიდა)"
                            : "✅ GREEN (HIT)"
                          : isVoid
                            ? isKa
                              ? "⚪ დაბრუნდა (VOID)"
                              : "⚪ VOID (PUSH)"
                            : isKa
                              ? "❌ წითელი (ვერ გავიდა)"
                              : "❌ RED (MISS)"}
                      </span>
                      <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-slate-200">
                        {pm.leagueCode === "CL" ? "🇪🇺 UCL" : "🏴󠁧󠁢󠁥󠁮󠁧󠁿 PL"}
                      </span>
                      <div className="flex items-center gap-1.5 text-xs font-black text-white">
                        <ClubMini src={pm.homeCrest} name={pm.homeShortName} />
                        <span>{pm.homeShortName}</span>
                        <span className="rounded bg-slate-900 px-2 py-0.5 font-mono text-emerald-300">
                          {pm.actualScore}
                        </span>
                        <span>{pm.awayShortName}</span>
                        <ClubMini src={pm.awayCrest} name={pm.awayShortName} />
                      </div>
                      {pm.predictedScore && (
                        <span className="text-[11px] text-slate-400">
                          ({isKa ? "პროგნოზი" : "Pred"}: {pm.predictedScore})
                        </span>
                      )}
                      {pm.exactScoreCorrect && (
                        <span className="rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-bold text-amber-200">
                          🎯 {isKa ? "ზუსტი ანგარიში" : "Exact Score"}
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                      {pm.userBetsCount > 0 && (
                        <span className="rounded-full border border-cyan-400/35 bg-cyan-500/15 px-2.5 py-0.5 font-bold text-cyan-200">
                          🎟️ {pm.userBetsCount} {isKa ? "მომხმარებლის ფსონი" : "User Bet(s)"} (
                          {pm.userBetsWon}W/{pm.userBetsLost}L)
                        </span>
                      )}
                      {pm.qdrantIndexed && (
                        <span className="rounded-full border border-violet-400/35 bg-violet-500/15 px-2 py-0.5 font-mono font-bold text-violet-200">
                          ● Qdrant Memory
                        </span>
                      )}
                      <span className="text-slate-500">
                        {formatDateCompact(pm.commenceTime, locale)}
                      </span>
                    </div>
                  </div>

                  {/* Pick & Mistake Row */}
                  <div className="mt-2.5 flex flex-wrap items-center gap-2 text-xs">
                    {pickLabel && (
                      <span className="rounded-lg border border-white/10 bg-slate-950/75 px-2.5 py-1 font-bold text-white">
                        {isKa ? "AI არჩევანი: " : "AI Pick: "}
                        <span className={isGreen ? "text-emerald-300" : "text-rose-300"}>
                          {pickLabel}
                        </span>
                        {pm.recommendedOdds ? ` @ ${pm.recommendedOdds.toFixed(2)}` : ""}
                      </span>
                    )}
                    {pm.confidenceAtPrediction !== null && (
                      <span className="rounded-lg border border-white/10 bg-slate-950/75 px-2.5 py-1 font-mono text-[11px] text-slate-300">
                        {isKa ? "სანდოობა" : "Conf"}: {pm.confidenceAtPrediction}%
                      </span>
                    )}
                    {pm.brierScore !== null && (
                      <span className="rounded-lg border border-white/10 bg-slate-950/75 px-2.5 py-1 font-mono text-[11px] text-slate-300">
                        Brier: {pm.brierScore.toFixed(3)}
                      </span>
                    )}
                    {!isGreen && pm.mistakeCategory !== "none" && (
                      <span className="rounded-lg border border-rose-400/40 bg-rose-500/20 px-2.5 py-1 text-[11px] font-bold text-rose-200">
                        {mistakeMeta.emoji} {isKa ? mistakeMeta.ka : mistakeMeta.en}
                      </span>
                    )}
                  </div>

                  {/* Verdict */}
                  <p className="mt-2.5 text-xs leading-relaxed text-slate-200">
                    {isKa ? pm.verdictSummaryKa || pm.verdictSummary : pm.verdictSummary}
                  </p>

                  {/* Right vs Wrong columns */}
                  <div className="mt-3 grid gap-3 sm:grid-cols-2">
                    <div className="rounded-xl border border-emerald-400/20 bg-slate-950/60 p-3">
                      <p className="text-[10px] font-black uppercase tracking-wider text-emerald-300">
                        ✓ {isKa ? "რა იყო სწორი" : "What Went Right"}
                      </p>
                      <ul className="mt-1.5 space-y-1 text-[11px] text-slate-300">
                        {rights.length > 0 ? (
                          rights.map((r) => <li key={r}>• {r}</li>)
                        ) : (
                          <li className="text-slate-500">—</li>
                        )}
                      </ul>
                    </div>

                    <div className="rounded-xl border border-rose-400/20 bg-slate-950/60 p-3">
                      <p className="text-[10px] font-black uppercase tracking-wider text-rose-300">
                        ✕ {isKa ? "სად იყო შეცდომა" : "What Went Wrong"}
                      </p>
                      <ul className="mt-1.5 space-y-1 text-[11px] text-slate-300">
                        {wrongs.length > 0 ? (
                          wrongs.map((w) => <li key={w}>• {w}</li>)
                        ) : (
                          <li className="text-emerald-300/80">
                            {isKa
                              ? "შეცდომა არ დაფიქსირებულა."
                              : "No material modeling errors detected."}
                          </li>
                        )}
                      </ul>
                    </div>
                  </div>

                  {/* Lessons Learned & Calibration */}
                  {pm.lessonsLearned.length > 0 && (
                    <div className="mt-3 rounded-xl border border-violet-400/25 bg-violet-950/25 p-3">
                      <p className="text-[10px] font-black uppercase tracking-wider text-violet-200">
                        🧠{" "}
                        {isKa
                          ? "შემდეგი მატჩებისთვის დამახსოვრებული გაკვეთილები"
                          : "Lessons Saved for Future Predictions"}
                      </p>
                      <div className="mt-1.5 space-y-1">
                        {pm.lessonsLearned.map((l, idx) => (
                          <p key={`${l.appliesTo}-${idx}`} className="text-[11px] text-violet-100">
                            • {isKa ? l.ruleKa || l.rule : l.rule}
                          </p>
                        ))}
                      </div>
                      {pm.calibrationAdjustment && (
                        <p className="mt-1.5 border-t border-white/10 pt-1.5 font-mono text-[10px] text-cyan-200">
                          {isKa
                            ? pm.calibrationAdjustment.noteKa || pm.calibrationAdjustment.note
                            : pm.calibrationAdjustment.note}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {data && data.pagination.totalPages > 1 && (
          <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-slate-900/60 px-4 py-3 text-xs text-slate-400">
            <span>
              {isKa
                ? `გვერდი ${data.pagination.page} / ${data.pagination.totalPages}`
                : `Page ${data.pagination.page} of ${data.pagination.totalPages}`}
            </span>
            <div className="flex gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="rounded-lg border border-white/10 bg-slate-950 px-3 py-1 font-semibold text-white disabled:opacity-40"
              >
                {isKa ? "წინა" : "Prev"}
              </button>
              <button
                type="button"
                disabled={page >= data.pagination.totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="rounded-lg border border-white/10 bg-slate-950 px-3 py-1 font-semibold text-white disabled:opacity-40"
              >
                {isKa ? "შემდეგი" : "Next"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
