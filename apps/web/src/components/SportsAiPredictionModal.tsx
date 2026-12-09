"use client";

import type {
  FootballMarket,
  FootballSelection,
  PredictionStage,
  SportsAiPredictionView,
  TeamFatigueProfile,
} from "@/lib/apiTransport";
import { useI18n } from "@/lib/i18n";
import { useEffect } from "react";

const STAGE_STEPS: ReadonlyArray<{
  readonly key: PredictionStage;
  readonly shortEn: string;
  readonly shortKa: string;
}> = [
  { key: "gathering_data", shortEn: "Stats", shortKa: "სტატისტიკა" },
  { key: "ingesting_news", shortEn: "News", shortKa: "სიახლეები" },
  { key: "rag_retrieval", shortEn: "Qdrant RAG", shortKa: "Qdrant RAG" },
  { key: "analyzing_form", shortEn: "Tactics", shortKa: "ტაქტიკა" },
  { key: "synthesizing", shortEn: "Verdict", shortKa: "პროგნოზი" },
  { key: "translating_ka", shortEn: "KA / EN", shortKa: "ქართული" },
];

function stageIndex(stage: PredictionStage): number {
  const idx = STAGE_STEPS.findIndex((s) => s.key === stage);
  if (stage === "completed") return STAGE_STEPS.length;
  return idx >= 0 ? idx : 0;
}

function formatDateTime(iso: string, locale: "en" | "ka"): string {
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

function riskLabel(risk: "low" | "medium" | "high", isKa: boolean): string {
  if (!isKa) return `${risk} Risk`;
  if (risk === "low") return "დაბალი რისკი";
  if (risk === "medium") return "საშუალო რისკი";
  return "მაღალი რისკი";
}

function severityLabel(sev: "low" | "moderate" | "severe", isKa: boolean): string {
  if (!isKa) return sev;
  if (sev === "low") return "დაბალი";
  if (sev === "moderate") return "საშუალო";
  return "მაღალი";
}

function fatigueLevelLabel(
  level: TeamFatigueProfile["fatigueLevel"],
  isKa: boolean,
): { text: string; cls: string; bar: string } {
  if (level === "red_zone") {
    return {
      text: isKa ? "კრიტიკული გადაღლა" : "Red Zone",
      cls: "bg-rose-500/20 text-rose-300 border-rose-400/40",
      bar: "from-rose-500 to-red-600",
    };
  }
  if (level === "tired") {
    return {
      text: isKa ? "გადაღლილი" : "Tired",
      cls: "bg-amber-500/20 text-amber-200 border-amber-400/40",
      bar: "from-amber-400 to-orange-500",
    };
  }
  if (level === "moderate") {
    return {
      text: isKa ? "საშუალო დატვირთვა" : "Moderate",
      cls: "bg-cyan-500/15 text-cyan-200 border-cyan-400/35",
      bar: "from-cyan-400 to-sky-500",
    };
  }
  return {
    text: isKa ? "დასვენებული" : "Fresh",
    cls: "bg-emerald-500/20 text-emerald-300 border-emerald-400/40",
    bar: "from-emerald-400 to-teal-500",
  };
}

function rotationLabel(risk: "low" | "medium" | "high", isKa: boolean): string {
  if (!isKa) return `${risk} rotation`;
  if (risk === "high") return "მაღალი როტაციის რისკი";
  if (risk === "medium") return "საშუალო როტაცია";
  return "დაბალი როტაცია";
}

function FatigueCard({
  teamName,
  fatigue,
  accent,
  isKa,
}: {
  teamName: string;
  fatigue: TeamFatigueProfile;
  accent: "emerald" | "cyan";
  isKa: boolean;
}) {
  const badge = fatigueLevelLabel(fatigue.fatigueLevel, isKa);
  const zoneText = isKa
    ? (fatigue.qualificationZoneKa ?? fatigue.qualificationZone)
    : fatigue.qualificationZone;
  return (
    <div className="space-y-2.5 rounded-xl border border-white/10 bg-slate-950/65 p-3.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span
          className={`text-xs font-black ${accent === "emerald" ? "text-emerald-300" : "text-cyan-300"}`}
        >
          {teamName}
        </span>
        <span className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${badge.cls}`}>
          {badge.text} ({fatigue.fatigueScore}/100)
        </span>
      </div>

      <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
        <div
          className={`h-full rounded-full bg-gradient-to-r ${badge.bar}`}
          style={{ width: `${Math.min(100, Math.max(8, fatigue.fatigueScore))}%` }}
        />
      </div>

      <div className="grid grid-cols-3 gap-1.5 text-center">
        <div className="rounded-lg border border-white/5 bg-slate-900/70 px-2 py-1.5">
          <div className="text-[9px] uppercase text-slate-400">{isKa ? "დასვენება" : "Rest"}</div>
          <div className="font-mono text-xs font-black text-white">
            {fatigue.restDays !== null ? `${fatigue.restDays}${isKa ? " დღე" : "d"}` : "—"}
          </div>
        </div>
        <div className="rounded-lg border border-white/5 bg-slate-900/70 px-2 py-1.5">
          <div className="text-[9px] uppercase text-slate-400">
            {isKa ? "14 დღეში" : "Last 14d"}
          </div>
          <div className="font-mono text-xs font-black text-white">
            {fatigue.matchesLast14d} {isKa ? "მატჩი" : "gms"}
          </div>
        </div>
        <div className="rounded-lg border border-white/5 bg-slate-900/70 px-2 py-1.5">
          <div className="text-[9px] uppercase text-slate-400">
            {isKa ? "გასვლა (3)" : "Away (3)"}
          </div>
          <div className="font-mono text-xs font-black text-white">{fatigue.awayTripsLast3}/3</div>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px]">
        <span className="rounded bg-white/5 px-2 py-0.5 font-semibold text-slate-300">
          {rotationLabel(fatigue.rotationRisk, isKa)}
        </span>
        {zoneText && (
          <span className="rounded bg-violet-500/15 px-2 py-0.5 font-bold text-violet-200">
            {zoneText}
          </span>
        )}
      </div>

      {fatigue.lastMatchSummary && (
        <p className="truncate text-[10px] text-slate-400">
          {isKa ? "ბოლო მატჩი: " : "Last match: "}
          {fatigue.lastMatchSummary}
        </p>
      )}
    </div>
  );
}

function Crest({
  src,
  name,
  size = "md",
}: {
  src: string | null;
  name: string;
  size?: "sm" | "md" | "lg";
}) {
  const dim =
    size === "lg"
      ? "h-12 w-12 text-xs"
      : size === "sm"
        ? "h-6 w-6 text-[9px]"
        : "h-9 w-9 text-[10px]";
  if (!src) {
    return (
      <span
        className={`inline-flex ${dim} shrink-0 items-center justify-center rounded-full border border-white/15 bg-slate-800 font-mono font-black text-emerald-300`}
      >
        {name.slice(0, 2).toUpperCase()}
      </span>
    );
  }
  return <img src={src} alt={name} className={`${dim} shrink-0 object-contain drop-shadow`} />;
}

function RatingBar({
  label,
  homeVal,
  awayVal,
  max = 100,
  suffix = "",
}: {
  label: string;
  homeVal: number;
  awayVal: number;
  max?: number;
  suffix?: string;
}) {
  const hPct = Math.min(100, Math.max(4, Math.round((homeVal / max) * 100)));
  const aPct = Math.min(100, Math.max(4, Math.round((awayVal / max) * 100)));
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between text-xs">
        <span className="font-mono font-bold text-emerald-300">
          {homeVal}
          {suffix}
        </span>
        <span className="text-[11px] font-semibold uppercase tracking-wider text-slate-400">
          {label}
        </span>
        <span className="font-mono font-bold text-cyan-300">
          {awayVal}
          {suffix}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div className="flex h-2 justify-end overflow-hidden rounded-full bg-slate-800/90">
          <div
            className="h-full rounded-full bg-gradient-to-l from-emerald-400 to-emerald-600 transition-all duration-500"
            style={{ width: `${hPct}%` }}
          />
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-slate-800/90">
          <div
            className="h-full rounded-full bg-gradient-to-r from-cyan-400 to-violet-500 transition-all duration-500"
            style={{ width: `${aPct}%` }}
          />
        </div>
      </div>
    </div>
  );
}

function FormPills({ form }: { form: string | null }) {
  if (!form) return null;
  const chars = form
    .replace(/[^WDL]/gi, "")
    .slice(-5)
    .toUpperCase()
    .split("");
  if (chars.length === 0) return null;
  const slots = chars.map((c, pos) => ({ slotKey: `${c}-slot-${pos}`, c }));
  return (
    <div className="flex items-center gap-1">
      {slots.map((slot) => (
        <span
          key={slot.slotKey}
          className={`inline-flex h-5 w-5 items-center justify-center rounded text-[10px] font-black ${
            slot.c === "W"
              ? "border border-emerald-400/40 bg-emerald-500/20 text-emerald-300"
              : slot.c === "D"
                ? "border border-amber-400/40 bg-amber-500/20 text-amber-300"
                : "border border-rose-400/40 bg-rose-500/20 text-rose-300"
          }`}
        >
          {slot.c}
        </span>
      ))}
    </div>
  );
}

export interface SportsAiPredictionModalProps {
  readonly prediction: SportsAiPredictionView;
  readonly onClose: () => void;
  readonly onRefresh?: (eventId: string) => void;
  readonly refreshing?: boolean;
  readonly onAddPickToSlip?: (pick: {
    eventId: string;
    aiPredictionId?: string;
    leagueCode?: string;
    homeTeam: string;
    awayTeam: string;
    commenceTime: string;
    market: FootballMarket;
    selection: FootballSelection;
    selectionLabel: string;
    odds: number;
  }) => void;
}

export function SportsAiPredictionModal({
  prediction,
  onClose,
  onRefresh,
  refreshing = false,
  onAddPickToSlip,
}: SportsAiPredictionModalProps) {
  const { locale, setLocale } = useI18n();
  const isKa = locale === "ka";

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const isRunning = prediction.status === "queued" || prediction.status === "processing";
  const isStaleRunning =
    isRunning && Date.now() - new Date(prediction.updatedAt).getTime() > 45_000;
  const analysis = prediction.analysis;
  const ka = analysis?.ka;
  const currentStep = stageIndex(prediction.stage);

  const isUcl = prediction.leagueCode === "CL";
  const compBadgeText = isUcl
    ? isKa
      ? "🇪🇺 ჩემპიონთა ლიგა"
      : "🇪🇺 Champions League"
    : isKa
      ? "🏴󠁧󠁢󠁥󠁮󠁧󠁿 პრემიერ ლიგა"
      : "🏴󠁧󠁢󠁥󠁮󠁧󠁿 Premier League";
  const compShortTag = isUcl ? "UCL" : "PL";
  const displayFatigueSummary = isKa
    ? (ka?.fatigueImpactSummary ?? analysis?.fatigueImpactSummary)
    : analysis?.fatigueImpactSummary;
  const displayStakesSummary = isKa
    ? (ka?.stakesSummary ?? analysis?.stakesSummary)
    : analysis?.stakesSummary;

  const displayHeadline = isKa ? (ka?.headline ?? prediction.headline) : prediction.headline;
  const displayRecommendedLabel = isKa
    ? (prediction.recommendedLabelKa ?? ka?.recommendedLabel ?? prediction.recommendedLabel)
    : prediction.recommendedLabel;
  const displayExecSummary = isKa
    ? (ka?.executiveSummary ?? analysis?.executiveSummary)
    : analysis?.executiveSummary;
  const displayFormSummary = isKa
    ? (ka?.formSummary ?? analysis?.formSummary)
    : analysis?.formSummary;
  const displayInjurySummary = isKa
    ? (ka?.injuryImpactSummary ?? analysis?.injuryImpactSummary)
    : analysis?.injuryImpactSummary;
  const displayTactical = isKa
    ? (ka?.tacticalBreakdown ?? analysis?.tacticalBreakdown)
    : analysis?.tacticalBreakdown;
  const displayHomeStrengths =
    isKa && ka?.homeStrengths.length ? ka.homeStrengths : (analysis?.homeStrengths ?? []);
  const displayAwayStrengths =
    isKa && ka?.awayStrengths.length ? ka.awayStrengths : (analysis?.awayStrengths ?? []);
  const displayRiskWarnings =
    isKa && ka?.riskWarnings.length ? ka.riskWarnings : (analysis?.riskWarnings ?? []);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-3 pt-[max(0.75rem,env(safe-area-inset-top,0px))] pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] sm:p-5">
      <button
        type="button"
        aria-label={isKa ? "დახურვა" : "Close AI prediction dossier"}
        onClick={onClose}
        className="fixed inset-0 bg-black/80 backdrop-blur-md"
      />
      <div className="relative z-10 flex max-h-[calc(92dvh-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] w-full max-w-4xl flex-col overflow-hidden rounded-3xl border border-violet-400/30 bg-[#070d1a] shadow-[0_24px_80px_rgba(0,0,0,0.75)]">
        {/* Top Ambient Glow */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-32 bg-gradient-to-b from-violet-600/20 via-cyan-500/10 to-transparent" />

        {/* Modal Header */}
        <div className="relative flex flex-wrap items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/40 bg-violet-500/15 px-2.5 py-1 text-[11px] font-bold text-violet-200">
              <span>✨</span>
              <span>{prediction.model}</span>
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-1 text-[11px] font-semibold text-cyan-200">
              <span>{compBadgeText}</span>
            </span>
            {analysis?.retrievalMode === "qdrant" && (
              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/35 bg-emerald-500/10 px-2.5 py-1 text-[11px] font-semibold text-emerald-300">
                <span>●</span>
                <span>
                  Qdrant RAG ({analysis.ragDocsUsed} {isKa ? "წყარო" : "docs"})
                </span>
              </span>
            )}
            {analysis?.playbookVersion && analysis.playbookVersion > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/35 bg-amber-500/10 px-2.5 py-1 text-[11px] font-semibold text-amber-200">
                <span>🧠</span>
                <span>
                  {isKa
                    ? `მეხსიერება v${analysis.playbookVersion}`
                    : `Playbook v${analysis.playbookVersion}`}
                  {analysis.lessonsAppliedCount ? ` • ${analysis.lessonsAppliedCount}` : ""}
                </span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {/* Quick Georgian / English switcher */}
            <div className="inline-flex rounded-xl border border-white/15 bg-slate-900/90 p-0.5 text-[11px] font-bold">
              <button
                type="button"
                onClick={() => setLocale("ka")}
                className={`rounded-lg px-2 py-1 transition ${
                  isKa ? "bg-emerald-500 text-slate-950" : "text-slate-300 hover:text-white"
                }`}
              >
                🇬🇪 ქარ
              </button>
              <button
                type="button"
                onClick={() => setLocale("en")}
                className={`rounded-lg px-2 py-1 transition ${
                  !isKa ? "bg-emerald-500 text-slate-950" : "text-slate-300 hover:text-white"
                }`}
              >
                🇬🇧 EN
              </button>
            </div>

            {onRefresh && (!isRunning || isStaleRunning) && (
              <button
                type="button"
                disabled={refreshing}
                onClick={() => onRefresh(prediction.eventId)}
                className="rounded-xl border border-violet-400/35 bg-violet-500/15 px-3 py-1.5 text-xs font-semibold text-violet-200 transition hover:bg-violet-500/25 disabled:opacity-50"
              >
                {refreshing
                  ? isKa
                    ? "რიგშია…"
                    : "Queueing…"
                  : isStaleRunning
                    ? isKa
                      ? "↻ თავიდან ცდა"
                      : "↻ Retry Now"
                    : isKa
                      ? "↻ ხელახალი ანალიზი"
                      : "↻ Re-Analyze"}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 transition hover:bg-white/10 hover:text-white"
              aria-label={isKa ? "დახურვა" : "Close dossier"}
            >
              ✕
            </button>
          </div>
        </div>

        {/* Scrollable Body */}
        <div className="relative flex-1 space-y-5 overflow-y-auto px-5 py-5">
          {/* Prompt if older prediction lacks Georgian AI translation */}
          {isKa && prediction.status === "completed" && analysis && !ka && onRefresh && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-400/35 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200">
              <span>
                ეს პროგნოზი ქართული თარგმანის დამატებამდეა შექმნილი — განაახლე სრული ქართული AI
                ანალიზისთვის.
              </span>
              <button
                type="button"
                disabled={refreshing}
                onClick={() => onRefresh(prediction.eventId)}
                className="rounded-lg bg-amber-400 px-3 py-1 text-[11px] font-black text-slate-950 hover:brightness-110"
              >
                ↻ ქართულად განახლება
              </button>
            </div>
          )}

          {/* Matchup Hero */}
          <div className="rounded-2xl border border-white/10 bg-gradient-to-br from-slate-900/90 via-[#0d1629] to-slate-900/90 p-5">
            <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-3">
              <div className="flex flex-col items-center gap-2 text-center sm:flex-row sm:text-left">
                <Crest src={prediction.homeCrest} name={prediction.homeShortName} size="lg" />
                <div>
                  <p className="text-base font-black text-white sm:text-lg">
                    {prediction.homeShortName}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {analysis?.homeRating.standingsRank
                      ? `#${analysis.homeRating.standingsRank} ${compShortTag} • ${analysis.homeRating.standingsPoints ?? 0} ${isKa ? "ქულა" : "pts"}`
                      : isKa
                        ? "მასპინძელი"
                        : "Home"}
                  </p>
                  <div className="mt-1 flex justify-center sm:justify-start">
                    <FormPills form={analysis?.homeRating.recentForm ?? null} />
                  </div>
                </div>
              </div>

              <div className="flex flex-col items-center justify-center px-2 text-center">
                {prediction.status === "completed" &&
                prediction.predictedHomeGoals !== null &&
                prediction.predictedAwayGoals !== null ? (
                  <>
                    <span className="text-[10px] font-bold uppercase tracking-widest text-violet-300">
                      {isKa ? "AI პროგნოზირებული ანგარიში" : "AI Projected Score"}
                    </span>
                    <div className="mt-1 rounded-2xl border border-violet-400/40 bg-violet-500/15 px-4 py-1.5 font-mono text-2xl font-black tracking-wider text-white sm:text-3xl">
                      {prediction.predictedHomeGoals} — {prediction.predictedAwayGoals}
                    </div>
                  </>
                ) : (
                  <span className="font-mono text-lg font-black text-slate-500">VS</span>
                )}
                <span className="mt-1.5 text-[11px] text-slate-400">
                  {formatDateTime(prediction.commenceTime, locale)}
                </span>
                {prediction.eventStatus === "finished" &&
                  prediction.homeScore !== null &&
                  prediction.awayScore !== null && (
                    <span className="mt-1 rounded-full border border-white/15 bg-white/10 px-2.5 py-0.5 font-mono text-[11px] font-bold text-slate-200">
                      {isKa ? "საბოლოო" : "FT"}: {prediction.homeScore}-{prediction.awayScore}
                    </span>
                  )}
              </div>

              <div className="flex flex-col items-center gap-2 text-center sm:flex-row-reverse sm:text-right">
                <Crest src={prediction.awayCrest} name={prediction.awayShortName} size="lg" />
                <div>
                  <p className="text-base font-black text-white sm:text-lg">
                    {prediction.awayShortName}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {analysis?.awayRating.standingsRank
                      ? `#${analysis.awayRating.standingsRank} ${compShortTag} • ${analysis.awayRating.standingsPoints ?? 0} ${isKa ? "ქულა" : "pts"}`
                      : isKa
                        ? "სტუმარი"
                        : "Away"}
                  </p>
                  <div className="mt-1 flex justify-center sm:justify-end">
                    <FormPills form={analysis?.awayRating.recentForm ?? null} />
                  </div>
                </div>
              </div>
            </div>

            {/* 1-X-2 Probability Bar */}
            {prediction.status === "completed" &&
              prediction.homeWinProb !== null &&
              prediction.drawProb !== null &&
              prediction.awayWinProb !== null && (
                <div className="mt-5 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-emerald-300">
                      1 • {prediction.homeShortName} {prediction.homeWinProb}%
                    </span>
                    <span className="text-amber-300">
                      X • {isKa ? "ფრე" : "Draw"} {prediction.drawProb}%
                    </span>
                    <span className="text-cyan-300">
                      2 • {prediction.awayShortName} {prediction.awayWinProb}%
                    </span>
                  </div>
                  <div className="flex h-3 overflow-hidden rounded-full bg-slate-800 p-0.5">
                    <div
                      className="rounded-l-full bg-gradient-to-r from-emerald-500 to-emerald-400"
                      style={{ width: `${prediction.homeWinProb}%` }}
                    />
                    <div className="bg-amber-400/90" style={{ width: `${prediction.drawProb}%` }} />
                    <div
                      className="rounded-r-full bg-gradient-to-r from-cyan-400 to-violet-500"
                      style={{ width: `${prediction.awayWinProb}%` }}
                    />
                  </div>
                </div>
              )}
          </div>

          {/* Active Background Job Stepper */}
          {isRunning && (
            <div className="rounded-2xl border border-violet-400/35 bg-violet-950/25 p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2.5">
                  <span className="inline-block h-3 w-3 animate-ping rounded-full bg-violet-400" />
                  <p className="text-sm font-bold text-white">
                    {isKa
                      ? "LangGraph AI აგენტი ფონურ რეჟიმში მუშაობს…"
                      : "LangGraph AI Agent Running in Background…"}
                  </p>
                </div>
                <span className="font-mono text-sm font-black text-violet-300">
                  {prediction.progress}%
                </span>
              </div>
              <div className="mt-3 h-2 overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full rounded-full bg-gradient-to-r from-violet-500 via-cyan-400 to-emerald-400 transition-all duration-500"
                  style={{ width: `${Math.max(8, prediction.progress)}%` }}
                />
              </div>
              <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-6">
                {STAGE_STEPS.map((step, i) => {
                  const done = i < currentStep;
                  const active = i === currentStep;
                  return (
                    <div
                      key={step.key}
                      className={`rounded-xl border px-2 py-2 text-center text-[11px] font-semibold transition ${
                        done
                          ? "border-emerald-400/40 bg-emerald-500/15 text-emerald-200"
                          : active
                            ? "border-violet-400/60 bg-violet-500/20 text-white shadow-[0_0_16px_rgba(139,92,246,0.3)]"
                            : "border-white/10 bg-slate-900/50 text-slate-500"
                      }`}
                    >
                      <div>{done ? "✓" : active ? "◌" : `${i + 1}.`}</div>
                      <div className="mt-0.5">{isKa ? step.shortKa : step.shortEn}</div>
                    </div>
                  );
                })}
              </div>
              {isStaleRunning && onRefresh && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
                  <span>
                    {isKa
                      ? "ანალიზი ჩვეულებრივზე მეტხანს გრძელდება (შესაძლოა სერვერის განახლების გამო)."
                      : "Taking longer than usual (possibly interrupted during a deploy)."}
                  </span>
                  <button
                    type="button"
                    disabled={refreshing}
                    onClick={() => onRefresh(prediction.eventId)}
                    className="rounded-lg bg-amber-400 px-3 py-1 text-[11px] font-black text-slate-950 hover:brightness-110 disabled:opacity-50"
                  >
                    {isKa ? "↻ თავიდან გაშვება" : "↻ Retry Now"}
                  </button>
                </div>
              )}
            </div>
          )}

          {/* Failed State */}
          {prediction.status === "failed" && (
            <div className="rounded-2xl border border-rose-500/40 bg-rose-950/30 p-4 text-sm text-rose-200">
              <p className="font-bold">
                {isKa ? "პროგნოზის გენერაცია ვერ დასრულდა" : "Prediction job failed"}
              </p>
              <p className="mt-1 text-xs text-rose-300/90">
                {prediction.errorMessage ??
                  (isKa
                    ? "მოხდა მოულოდნელი შეცდომა LangGraph პროცესში."
                    : "Unexpected error while running the LangGraph pipeline.")}
              </p>
            </div>
          )}

          {/* Completed Dossier */}
          {prediction.status === "completed" && analysis && (
            <>
              {/* Best Pick + Headline Banner */}
              <div className="rounded-2xl border border-emerald-400/35 bg-gradient-to-r from-emerald-950/45 via-slate-900/90 to-cyan-950/35 p-5">
                <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 text-[10px] font-black uppercase tracking-wider text-emerald-300">
                        {isKa ? "მთავარი AI რეკომენდაცია" : "Top AI Value Pick"}
                      </span>
                      {prediction.valueEdgePct !== null && (
                        <span
                          className={`rounded-md px-2 py-0.5 font-mono text-[11px] font-black ${
                            prediction.valueEdgePct > 0
                              ? "bg-cyan-500/20 text-cyan-200"
                              : "bg-slate-700/70 text-slate-300"
                          }`}
                        >
                          {prediction.valueEdgePct > 0 ? "+" : ""}
                          {prediction.valueEdgePct}% {isKa ? "უპირატესობა" : "Edge vs Bookie"}
                        </span>
                      )}
                      {prediction.confidence !== null && (
                        <span className="rounded-md bg-violet-500/20 px-2 py-0.5 font-mono text-[11px] font-bold text-violet-200">
                          {prediction.confidence}% {isKa ? "სანდოობა" : "Confidence"}
                        </span>
                      )}
                      {prediction.riskLevel && (
                        <span
                          className={`rounded-md px-2 py-0.5 text-[10px] font-bold uppercase ${
                            prediction.riskLevel === "low"
                              ? "bg-emerald-500/15 text-emerald-300"
                              : prediction.riskLevel === "medium"
                                ? "bg-amber-500/15 text-amber-300"
                                : "bg-rose-500/15 text-rose-300"
                          }`}
                        >
                          {riskLabel(prediction.riskLevel, isKa)}
                        </span>
                      )}
                    </div>
                    <h3 className="text-base font-black text-white sm:text-lg">
                      {displayHeadline}
                    </h3>
                    <p className="text-xs leading-relaxed text-slate-300">{displayExecSummary}</p>
                  </div>

                  {prediction.recommendedMarket &&
                    prediction.recommendedSelection &&
                    displayRecommendedLabel &&
                    prediction.recommendedOdds && (
                      <div className="flex shrink-0 flex-col items-stretch gap-2 sm:items-end">
                        <div className="rounded-xl border border-emerald-400/35 bg-slate-950/70 px-4 py-2.5 text-center">
                          <div className="text-[11px] font-semibold text-slate-400">
                            {displayRecommendedLabel}
                          </div>
                          <div className="font-mono text-xl font-black text-emerald-300">
                            {prediction.recommendedOdds.toFixed(2)}
                          </div>
                        </div>
                        {onAddPickToSlip && prediction.canBet && (
                          <button
                            type="button"
                            onClick={() => {
                              onAddPickToSlip({
                                eventId: prediction.eventId,
                                aiPredictionId: prediction.id,
                                leagueCode: prediction.leagueCode,
                                homeTeam: prediction.homeShortName,
                                awayTeam: prediction.awayShortName,
                                commenceTime: prediction.commenceTime,
                                market: prediction.recommendedMarket!,
                                selection: prediction.recommendedSelection!,
                                selectionLabel: displayRecommendedLabel,
                                odds: prediction.recommendedOdds!,
                              });
                              onClose();
                            }}
                            className="rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 px-4 py-2 text-xs font-black text-slate-950 shadow-lg shadow-emerald-500/25 transition hover:brightness-110"
                          >
                            {isKa ? "+ დამატება ბილეთში" : "+ Add AI Pick to Betslip"}
                          </button>
                        )}
                      </div>
                    )}
                </div>

                {/* Settlement Grading Badges if Match Finished */}
                {prediction.outcomeCorrect !== null && (
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/10 pt-3 text-xs font-bold">
                    <span
                      className={`rounded-full px-2.5 py-0.5 ${
                        prediction.outcomeCorrect
                          ? "bg-emerald-500/20 text-emerald-300"
                          : "bg-rose-500/20 text-rose-300"
                      }`}
                    >
                      {prediction.outcomeCorrect
                        ? isKa
                          ? "✓ 1X2 შედეგი გამოცნობილია"
                          : "✓ 1X2 Outcome Correct"
                        : isKa
                          ? "✕ 1X2 შედეგი აცდა"
                          : "✕ 1X2 Outcome Missed"}
                    </span>
                    {prediction.pickWon !== null && (
                      <span
                        className={`rounded-full px-2.5 py-0.5 ${
                          prediction.pickWon
                            ? "bg-emerald-500/20 text-emerald-300"
                            : "bg-rose-500/20 text-rose-300"
                        }`}
                      >
                        {prediction.pickWon
                          ? isKa
                            ? "✓ მთავარი AI არჩევანი მოიგო"
                            : "✓ Top AI Pick WON"
                          : isKa
                            ? "✕ მთავარი AI არჩევანი წააგო"
                            : "✕ Top AI Pick Lost"}
                      </span>
                    )}
                    {prediction.exactScoreCorrect && (
                      <span className="rounded-full bg-amber-500/25 px-2.5 py-0.5 text-amber-200">
                        {isKa ? "🎯 ზუსტი ანგარიში გამოცნობილია!" : "🎯 Exact Score Nailed!"}
                      </span>
                    )}
                  </div>
                )}
              </div>

              {/* Quantitative Model Comparison + Secondary Picks */}
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="space-y-4 rounded-2xl border border-white/10 bg-slate-900/60 p-4">
                  <div className="flex items-center justify-between">
                    <h4 className="text-xs font-black uppercase tracking-wider text-slate-300">
                      {isKa
                        ? "გუნდების ძალა და მოსალოდნელი გოლები (xG)"
                        : "Team Power & Expected Goals (xG)"}
                    </h4>
                    <span className="font-mono text-[10px] text-slate-500">
                      {(analysis.latencyMs / 1000).toFixed(1)}s
                    </span>
                  </div>
                  <RatingBar
                    label={isKa ? "მოსალოდნელი გოლები (xG)" : "Expected Goals (xG)"}
                    homeVal={analysis.homeRating.expectedGoals}
                    awayVal={analysis.awayRating.expectedGoals}
                    max={3.5}
                  />
                  <RatingBar
                    label={isKa ? "ფორმის ინდექსი" : "Form Index"}
                    homeVal={analysis.homeRating.formRating}
                    awayVal={analysis.awayRating.formRating}
                  />
                  <RatingBar
                    label={isKa ? "შეტევის ძალა" : "Attack Power"}
                    homeVal={analysis.homeRating.attackRating}
                    awayVal={analysis.awayRating.attackRating}
                  />
                  <RatingBar
                    label={isKa ? "დაცვის სიმყარე" : "Defensive Solidity"}
                    homeVal={analysis.homeRating.defenseRating}
                    awayVal={analysis.awayRating.defenseRating}
                  />
                  <p className="border-t border-white/10 pt-3 text-xs leading-relaxed text-slate-300">
                    {displayFormSummary}
                  </p>
                </div>

                {/* Secondary Betting Angles */}
                <div className="space-y-3 rounded-2xl border border-white/10 bg-slate-900/60 p-4">
                  <h4 className="text-xs font-black uppercase tracking-wider text-slate-300">
                    {isKa ? "დამატებითი ფსონების ვარიანტები" : "Secondary Market Angles"}
                  </h4>
                  <div className="space-y-2.5">
                    {analysis.secondaryPicks.map((sp, i) => {
                      const spKa = ka?.secondaryPicks[i];
                      const spLabel = isKa && spKa?.label ? spKa.label : sp.label;
                      const spReason = isKa && spKa?.reasoning ? spKa.reasoning : sp.reasoning;
                      return (
                        <div
                          key={`${sp.market}-${sp.selection}`}
                          className="rounded-xl border border-white/10 bg-slate-950/60 p-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <p className="text-xs font-bold text-white">{spLabel}</p>
                              <p className="mt-0.5 text-[11px] text-slate-400">{spReason}</p>
                            </div>
                            <div className="flex shrink-0 items-center gap-2">
                              <div className="text-right">
                                <div className="font-mono text-xs font-black text-emerald-300">
                                  {sp.marketOdds.toFixed(2)}
                                </div>
                                <div className="font-mono text-[10px] text-slate-400">
                                  {sp.probability}% • {sp.valueEdgePct > 0 ? "+" : ""}
                                  {sp.valueEdgePct}%
                                </div>
                              </div>
                              {onAddPickToSlip && prediction.canBet && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    onAddPickToSlip({
                                      eventId: prediction.eventId,
                                      aiPredictionId: prediction.id,
                                      leagueCode: prediction.leagueCode,
                                      homeTeam: prediction.homeShortName,
                                      awayTeam: prediction.awayShortName,
                                      commenceTime: prediction.commenceTime,
                                      market: sp.market,
                                      selection: sp.selection,
                                      selectionLabel: spLabel,
                                      odds: sp.marketOdds,
                                    });
                                    onClose();
                                  }}
                                  className="rounded-lg border border-emerald-400/35 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300 hover:bg-emerald-500/25"
                                >
                                  {isKa ? "+ ბილეთი" : "+ Slip"}
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Squad Fatigue, Schedule Congestion & Qualification Stakes */}
              {(analysis.homeFatigue ||
                analysis.awayFatigue ||
                displayFatigueSummary ||
                displayStakesSummary) && (
                <div className="space-y-3 rounded-2xl border border-cyan-400/25 bg-cyan-950/15 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-black uppercase tracking-wider text-cyan-200">
                      🔋{" "}
                      {isKa
                        ? "გადაღლილობა, დასვენების დღეები და სატურნირო პოზიციები"
                        : "Squad Fatigue, Rest Days & Qualification Stakes"}
                    </h4>
                    <span className="rounded-full border border-cyan-400/30 bg-cyan-500/10 px-2.5 py-0.5 text-[10px] font-bold text-cyan-200">
                      {compBadgeText}
                    </span>
                  </div>

                  {analysis.homeFatigue && analysis.awayFatigue && (
                    <div className="grid gap-3 sm:grid-cols-2">
                      <FatigueCard
                        teamName={prediction.homeShortName}
                        fatigue={analysis.homeFatigue}
                        accent="emerald"
                        isKa={isKa}
                      />
                      <FatigueCard
                        teamName={prediction.awayShortName}
                        fatigue={analysis.awayFatigue}
                        accent="cyan"
                        isKa={isKa}
                      />
                    </div>
                  )}

                  {displayFatigueSummary && (
                    <div className="rounded-xl border border-white/10 bg-slate-950/55 p-3 text-xs leading-relaxed text-slate-300">
                      <span className="font-bold text-cyan-200">
                        {isKa ? "დატვირთვა და როტაცია: " : "Fatigue & Rotation: "}
                      </span>
                      {displayFatigueSummary}
                    </div>
                  )}
                  {displayStakesSummary && (
                    <div className="rounded-xl border border-white/10 bg-slate-950/55 p-3 text-xs leading-relaxed text-slate-300">
                      <span className="font-bold text-violet-200">
                        {isKa ? "ცხრილის პოზიცია და მოტივაცია: " : "Standings & Stakes: "}
                      </span>
                      {displayStakesSummary}
                    </div>
                  )}
                </div>
              )}

              {/* Injury & Squad Fitness Intelligence */}
              <div className="rounded-2xl border border-amber-400/25 bg-amber-950/15 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-xs font-black uppercase tracking-wider text-amber-200">
                    🚑 {isKa ? "ტრავმები და შემადგენლობის გავლენა" : "Injury & Team News Impact"}
                  </h4>
                  <div className="flex items-center gap-2 text-[11px]">
                    <span className="rounded-full border border-white/10 bg-slate-900/70 px-2.5 py-0.5 text-slate-300">
                      {prediction.homeShortName}:{" "}
                      <strong className="uppercase text-amber-300">
                        {severityLabel(analysis.homeRating.injurySeverity, isKa)}
                      </strong>
                    </span>
                    <span className="rounded-full border border-white/10 bg-slate-900/70 px-2.5 py-0.5 text-slate-300">
                      {prediction.awayShortName}:{" "}
                      <strong className="uppercase text-amber-300">
                        {severityLabel(analysis.awayRating.injurySeverity, isKa)}
                      </strong>
                    </span>
                  </div>
                </div>
                <p className="mt-2 text-xs leading-relaxed text-slate-300">
                  {displayInjurySummary}
                </p>
                {analysis.injuries.length > 0 && (
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {analysis.injuries.map((inj, i) => {
                      const injKa = ka?.injuries[i];
                      return (
                        <div
                          key={`${inj.player}-${inj.team}`}
                          className="rounded-xl border border-white/10 bg-slate-950/60 px-3 py-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-white">
                              {inj.player}{" "}
                              <span className="font-normal text-slate-400">({inj.teamName})</span>
                            </span>
                            <span
                              className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                                inj.impact === "high"
                                  ? "bg-rose-500/20 text-rose-300"
                                  : "bg-amber-500/20 text-amber-300"
                              }`}
                            >
                              {isKa && injKa?.status ? injKa.status : inj.status}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-slate-400">
                            {isKa && injKa?.note ? injKa.note : inj.note}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Tactical Breakdown & Key Factors */}
              <div className="grid gap-4 lg:grid-cols-2">
                <div className="space-y-3 rounded-2xl border border-white/10 bg-slate-900/60 p-4">
                  <h4 className="text-xs font-black uppercase tracking-wider text-slate-300">
                    🎯 {isKa ? "ტაქტიკური ანალიზი" : "Tactical Breakdown"}
                  </h4>
                  <p className="text-xs leading-relaxed text-slate-300">{displayTactical}</p>
                  <div className="grid gap-3 pt-1 sm:grid-cols-2">
                    <div>
                      <p className="text-[11px] font-bold text-emerald-300">
                        {prediction.homeShortName} {isKa ? "— ძლიერი მხარეები" : "Edges"}
                      </p>
                      <ul className="mt-1 space-y-1 text-[11px] text-slate-300">
                        {displayHomeStrengths.map((s) => (
                          <li key={s}>• {s}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <p className="text-[11px] font-bold text-cyan-300">
                        {prediction.awayShortName} {isKa ? "— ძლიერი მხარეები" : "Edges"}
                      </p>
                      <ul className="mt-1 space-y-1 text-[11px] text-slate-300">
                        {displayAwayStrengths.map((s) => (
                          <li key={s}>• {s}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                  {analysis.h2hSummary && (
                    <div className="rounded-xl border border-white/10 bg-slate-950/60 p-2.5 text-[11px] text-slate-300">
                      <span className="font-bold text-slate-200">
                        {isKa ? "ურთიერთშეხვედრები (H2H): " : "Recent H2H: "}
                      </span>
                      {analysis.h2hSummary}
                    </div>
                  )}
                </div>

                <div className="space-y-3 rounded-2xl border border-white/10 bg-slate-900/60 p-4">
                  <h4 className="text-xs font-black uppercase tracking-wider text-slate-300">
                    ⚡ {isKa ? "გადამწყვეტი ფაქტორები" : "Decisive Match Factors"}
                  </h4>
                  <div className="space-y-2">
                    {analysis.keyFactors.map((kf, i) => {
                      const kfKa = ka?.keyFactors[i];
                      const kfTitle = isKa && kfKa?.title ? kfKa.title : kf.title;
                      const kfDetail = isKa && kfKa?.detail ? kfKa.detail : kf.detail;
                      return (
                        <div
                          key={kf.title}
                          className="rounded-xl border border-white/10 bg-slate-950/60 p-2.5"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-bold text-white">{kfTitle}</span>
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-bold uppercase ${
                                kf.favors === "home"
                                  ? "bg-emerald-500/20 text-emerald-300"
                                  : kf.favors === "away"
                                    ? "bg-cyan-500/20 text-cyan-300"
                                    : "bg-slate-700 text-slate-300"
                              }`}
                            >
                              {kf.favors === "home"
                                ? prediction.homeShortName
                                : kf.favors === "away"
                                  ? prediction.awayShortName
                                  : isKa
                                    ? "თანაბარი"
                                    : "Balanced"}
                            </span>
                          </div>
                          <p className="mt-1 text-[11px] text-slate-400">{kfDetail}</p>
                        </div>
                      );
                    })}
                  </div>
                  {displayRiskWarnings.length > 0 && (
                    <div className="rounded-xl border border-rose-500/25 bg-rose-950/20 p-3">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-rose-300">
                        ⚠ {isKa ? "რისკის გაფრთხილებები" : "Risk Warnings"}
                      </p>
                      <ul className="mt-1 space-y-1 text-[11px] text-rose-200/90">
                        {displayRiskWarnings.map((w) => (
                          <li key={w}>• {w}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </div>

              {/* Self-Learning Memory Applied to This Prediction */}
              {analysis.lessonsApplied && analysis.lessonsApplied.length > 0 && (
                <div className="rounded-2xl border border-amber-400/25 bg-amber-950/15 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-black uppercase tracking-wider text-amber-200">
                      🧠{" "}
                      {isKa
                        ? `გამოყენებული თვითსწავლების გაკვეთილები (${analysis.lessonsApplied.length})`
                        : `Self-Learning Past Lessons Applied (${analysis.lessonsApplied.length})`}
                    </h4>
                    {analysis.playbookVersion && (
                      <span className="rounded-full border border-amber-400/35 bg-amber-500/15 px-2.5 py-0.5 font-mono text-[10px] font-bold text-amber-200">
                        Playbook v{analysis.playbookVersion}
                      </span>
                    )}
                  </div>
                  <div className="mt-3 grid gap-2 sm:grid-cols-2">
                    {analysis.lessonsApplied.map((lesson) => (
                      <div
                        key={lesson.postmortemId}
                        className="rounded-xl border border-white/10 bg-slate-950/70 p-2.5"
                      >
                        <div className="flex items-center justify-between gap-2 text-[10px]">
                          <span className="font-bold text-slate-200">{lesson.matchLabel}</span>
                          <span
                            className={`rounded px-1.5 py-0.5 font-black uppercase ${
                              lesson.pickResult === "won"
                                ? "bg-emerald-500/20 text-emerald-300"
                                : "bg-rose-500/20 text-rose-300"
                            }`}
                          >
                            {lesson.pickResult === "won"
                              ? isKa
                                ? "მწვანე"
                                : "GREEN"
                              : isKa
                                ? "წითელი"
                                : "RED"}
                          </span>
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-amber-100/90">
                          {isKa ? lesson.ruleKa || lesson.rule : lesson.rule}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Cited Qdrant RAG Sources */}
              {analysis.ragSources.length > 0 && (
                <div className="rounded-2xl border border-white/10 bg-slate-900/60 p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="text-xs font-black uppercase tracking-wider text-slate-300">
                      📚{" "}
                      {isKa
                        ? `გამოყენებული პრემიერ ლიგის სიახლეები (${analysis.ragSources.length} RAG წყარო)`
                        : `Retrieved Premier League Intelligence (${analysis.ragSources.length} RAG Sources)`}
                    </h4>
                    <span className="font-mono text-[10px] text-cyan-300">
                      Vector RAG: {analysis.retrievalMode.toUpperCase()}
                    </span>
                  </div>
                  <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
                    {analysis.ragSources.map((src) => (
                      <a
                        key={src.articleId}
                        href={src.url}
                        target="_blank"
                        rel="noreferrer"
                        className="group rounded-xl border border-white/10 bg-slate-950/70 p-3 transition hover:border-cyan-400/40 hover:bg-slate-900"
                      >
                        <div className="flex items-center justify-between gap-2 text-[10px]">
                          <div className="flex items-center gap-1.5">
                            <span className="font-bold text-cyan-300">{src.source}</span>
                            <span className="rounded bg-white/10 px-1.5 py-0.5 font-semibold uppercase text-slate-300">
                              {src.category}
                            </span>
                          </div>
                          <span className="font-mono text-emerald-300">
                            {Math.round(src.relevanceScore * 100)}%{" "}
                            {isKa ? "შესაბამისობა" : "match"}
                          </span>
                        </div>
                        <p className="mt-1.5 line-clamp-2 text-xs font-bold text-white group-hover:text-cyan-200">
                          {src.title}
                        </p>
                        <p className="mt-1 line-clamp-2 text-[11px] text-slate-400">
                          {src.snippet}
                        </p>
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
