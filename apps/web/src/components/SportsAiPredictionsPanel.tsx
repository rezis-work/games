"use client";

import {
  type FootballMarket,
  type FootballSelection,
  type NewsCategory,
  type PredictionStage,
  type SportsAiPredictionView,
  type SportsAiPredictionsResponse,
  type SportsNewsArticleView,
  type SportsNewsResponse,
  type UnpredictedPlFixture,
  sportsApi,
} from "@/lib/apiTransport";
import { useCallback, useEffect, useState } from "react";
import { useCasino } from "./CasinoProvider";
import { SportsAiPredictionModal } from "./SportsAiPredictionModal";

const STAGE_LABEL: Record<PredictionStage, string> = {
  queued: "Queued in background",
  gathering_data: "Gathering PL stats & form",
  ingesting_news: "Syncing PL news & injuries",
  rag_retrieval: "Querying Qdrant RAG vectors",
  analyzing_form: "GPT-6 Luna tactical model",
  synthesizing: "Calibrating odds & value edge",
  completed: "Ready",
  failed: "Failed",
};

function formatKickoffCompact(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleString("en-US", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

function formatRelativeTime(iso: string): string {
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 60_000) return "just now";
  const mins = Math.floor(ms / 60_000);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  return `${Math.floor(hrs / 24)}d ago`;
}

function ClubAvatar({ src, name }: { src: string | null; name: string }) {
  if (!src) {
    return (
      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/15 bg-slate-800 font-mono text-[9px] font-black text-emerald-300">
        {name.slice(0, 2).toUpperCase()}
      </span>
    );
  }
  return <img src={src} alt={name} className="h-6 w-6 shrink-0 object-contain drop-shadow" />;
}

export interface SportsAiPredictionsPanelProps {
  readonly onAddPickToSlip?: (pick: {
    eventId: string;
    homeTeam: string;
    awayTeam: string;
    commenceTime: string;
    market: FootballMarket;
    selection: FootballSelection;
    selectionLabel: string;
    odds: number;
  }) => void;
  readonly onPredictionsUpdated?: () => void;
}

export function SportsAiPredictionsPanel({
  onAddPickToSlip,
  onPredictionsUpdated,
}: SportsAiPredictionsPanelProps) {
  const { subscribeRealtime } = useCasino();

  const [subTab, setSubTab] = useState<"predictions" | "news">("predictions");

  // Predictions table state
  const [predStatus, setPredStatus] = useState<
    "all" | "completed" | "in_progress" | "value" | "failed"
  >("all");
  const [riskFilter, setRiskFilter] = useState<"all" | "low" | "medium" | "high">("all");
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [predData, setPredData] = useState<SportsAiPredictionsResponse | null>(null);
  const [loadingPreds, setLoadingPreds] = useState(true);

  // News feed state
  const [newsCategory, setNewsCategory] = useState<"all" | NewsCategory>("all");
  const [newsSearch, setNewsSearch] = useState("");
  const [newsPage, setNewsPage] = useState(1);
  const [newsData, setNewsData] = useState<SportsNewsResponse | null>(null);
  const [loadingNews, setLoadingNews] = useState(false);

  // Actions & modal
  const [busyEventIds, setBusyEventIds] = useState<Record<string, boolean>>({});
  const [batchLoading, setBatchLoading] = useState(false);
  const [syncingNews, setSyncingNews] = useState(false);
  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [selectedPrediction, setSelectedPrediction] = useState<SportsAiPredictionView | null>(null);

  const showBanner = useCallback((msg: string) => {
    setBannerMsg(msg);
    window.setTimeout(() => setBannerMsg((prev) => (prev === msg ? null : prev)), 5000);
  }, []);

  const loadPredictions = useCallback(async () => {
    try {
      const res = await sportsApi.listPredictions({
        status: predStatus,
        risk: riskFilter,
        search: search.trim() || undefined,
        page,
        pageSize: 10,
      });
      setPredData(res);
      setSelectedPrediction((curr) => {
        if (!curr) return null;
        return res.predictions.find((p) => p.eventId === curr.eventId) ?? curr;
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load AI predictions");
    } finally {
      setLoadingPreds(false);
    }
  }, [predStatus, riskFilter, search, page]);

  const loadNews = useCallback(async () => {
    setLoadingNews(true);
    try {
      const res = await sportsApi.listNews({
        category: newsCategory,
        search: newsSearch.trim() || undefined,
        page: newsPage,
        pageSize: 12,
      });
      setNewsData(res);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not load Premier League news");
    } finally {
      setLoadingNews(false);
    }
  }, [newsCategory, newsSearch, newsPage]);

  useEffect(() => {
    void loadPredictions();
  }, [loadPredictions]);

  useEffect(() => {
    if (subTab === "news") {
      void loadNews();
    }
  }, [subTab, loadNews]);

  // Live WebSocket updates for background AI jobs
  useEffect(() => {
    return subscribeRealtime((ev) => {
      if (ev.type === "sports:prediction") {
        void loadPredictions();
        onPredictionsUpdated?.();
      }
    });
  }, [subscribeRealtime, loadPredictions, onPredictionsUpdated]);

  // Fast 2.5s polling while any background prediction job is active
  const activeJobsCount = predData?.summary.activeJobsCount ?? 0;
  useEffect(() => {
    if (activeJobsCount <= 0) return;
    const id = window.setInterval(() => {
      void loadPredictions();
    }, 2500);
    return () => window.clearInterval(id);
  }, [activeJobsCount, loadPredictions]);

  const handleGenerateOne = async (eventId: string, force = false) => {
    setErrorMsg(null);
    setBusyEventIds((prev) => ({ ...prev, [eventId]: true }));
    try {
      const res = await sportsApi.generatePrediction(eventId, force);
      if (res.reusedFresh) {
        showBanner("Loaded fresh GPT-6 Luna prediction!");
        setSelectedPrediction(res.prediction);
      } else {
        showBanner("Background AI prediction queued — LangGraph + Qdrant RAG running live!");
      }
      await loadPredictions();
      onPredictionsUpdated?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to queue AI prediction");
    } finally {
      setBusyEventIds((prev) => ({ ...prev, [eventId]: false }));
    }
  };

  const handleGenerateAll = async () => {
    setErrorMsg(null);
    setBatchLoading(true);
    try {
      const res = await sportsApi.generateAllPredictions({ limit: 8 });
      showBanner(
        res.queuedCount > 0
          ? `Queued ${res.queuedCount} Premier League matches in background AI worker!`
          : "All upcoming Premier League fixtures already have fresh AI predictions.",
      );
      await loadPredictions();
      onPredictionsUpdated?.();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to queue batch predictions");
    } finally {
      setBatchLoading(false);
    }
  };

  const handleSyncNews = async () => {
    setErrorMsg(null);
    setSyncingNews(true);
    try {
      const res = await sportsApi.syncNews();
      showBanner(
        `Synced ${res.fetched} PL headlines (${res.inserted} new) • Indexed ${res.indexed} vectors in Qdrant`,
      );
      await Promise.all([loadPredictions(), subTab === "news" ? loadNews() : Promise.resolve()]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Could not sync Premier League news");
    } finally {
      setSyncingNews(false);
    }
  };

  const summary = predData?.summary;
  const activeJobs = (predData?.predictions ?? []).filter(
    (p) => p.status === "queued" || p.status === "processing",
  );

  return (
    <div className="space-y-5">
      {/* Intelligence Command Hero */}
      <div className="relative overflow-hidden rounded-3xl border border-violet-400/30 bg-gradient-to-br from-[#0e1026] via-[#091224] to-[#071a1c] p-5 shadow-xl">
        <div className="pointer-events-none absolute -right-16 -top-16 h-56 w-56 rounded-full bg-violet-500/15 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-20 left-10 h-56 w-56 rounded-full bg-cyan-500/10 blur-3xl" />

        <div className="relative flex flex-col justify-between gap-4 lg:flex-row lg:items-center">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-violet-400/40 bg-violet-500/20 px-3 py-1 text-[11px] font-black uppercase tracking-wider text-violet-200">
                <span>✨</span>
                <span>{summary?.model ?? "gpt-6-luna"}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/30 bg-cyan-500/15 px-3 py-1 text-[11px] font-bold text-cyan-200">
                <span>🏴󠁧󠁢󠁥󠁮󠁧󠁿 Premier League Only</span>
              </span>
              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-bold ${
                  summary?.qdrant.connected
                    ? "border-emerald-400/35 bg-emerald-500/15 text-emerald-300"
                    : "border-amber-400/35 bg-amber-500/15 text-amber-200"
                }`}
              >
                <span>●</span>
                <span>
                  {summary?.qdrant.connected
                    ? `Qdrant RAG (${summary.qdrant.pointsCount} vectors)`
                    : "Qdrant Standby (DB Fallback)"}
                </span>
              </span>
              {summary?.langsmithEnabled && (
                <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-slate-300">
                  LangGraph + LangSmith
                </span>
              )}
            </div>

            <h2 className="text-xl font-black tracking-tight text-white sm:text-2xl">
              Premier League AI Match Predictor
            </h2>
            <p className="max-w-2xl text-xs leading-relaxed text-slate-300 sm:text-sm">
              Multi-agent LangGraph pipeline combining live Premier League team form, standings,
              injury reports, head-to-head stats, and Qdrant RAG news retrieval — scored
              asynchronously in background jobs by{" "}
              <strong className="text-violet-200">OpenAI GPT-6 Luna</strong>.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={batchLoading}
              onClick={handleGenerateAll}
              className="rounded-2xl bg-gradient-to-r from-violet-500 via-cyan-500 to-emerald-500 px-4 py-2.5 text-xs font-black text-slate-950 shadow-lg shadow-violet-500/25 transition hover:brightness-110 disabled:opacity-50 sm:text-sm"
            >
              {batchLoading ? "Queueing Jobs…" : "✨ Analyze All Premier League"}
            </button>
            <button
              type="button"
              disabled={syncingNews}
              onClick={handleSyncNews}
              className="rounded-2xl border border-cyan-400/35 bg-cyan-500/10 px-4 py-2.5 text-xs font-bold text-cyan-200 transition hover:bg-cyan-500/20 disabled:opacity-50"
            >
              {syncingNews ? "Syncing & Indexing…" : "📰 Sync News & Qdrant"}
            </button>
          </div>
        </div>

        {/* KPI Bar */}
        <div className="relative mt-5 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
          <div className="rounded-2xl border border-white/10 bg-slate-950/55 px-3.5 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              AI Reports Ready
            </p>
            <p className="mt-0.5 font-mono text-lg font-black text-white">
              {summary?.completedCount ?? 0}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-slate-950/55 px-3.5 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              +Value Edge Picks
            </p>
            <p className="mt-0.5 font-mono text-lg font-black text-emerald-300">
              {summary?.positiveEdgeCount ?? 0}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-slate-950/55 px-3.5 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Avg Confidence
            </p>
            <p className="mt-0.5 font-mono text-lg font-black text-violet-300">
              {summary?.avgConfidence ? `${summary.avgConfidence}%` : "—"}
            </p>
          </div>
          <div className="rounded-2xl border border-white/10 bg-slate-950/55 px-3.5 py-2.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Background Queue
            </p>
            <p className="mt-0.5 font-mono text-lg font-black text-cyan-300">
              {activeJobsCount > 0 ? `${activeJobsCount} Running` : "Idle"}
            </p>
          </div>
          <div className="col-span-2 rounded-2xl border border-white/10 bg-slate-950/55 px-3.5 py-2.5 sm:col-span-1">
            <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Verified Accuracy
            </p>
            <p className="mt-0.5 font-mono text-lg font-black text-amber-300">
              {summary?.outcomeHitRate !== null && summary?.outcomeHitRate !== undefined
                ? `${summary.outcomeHitRate}% (${summary.evaluatedCount})`
                : "Tracking"}
            </p>
          </div>
        </div>
      </div>

      {/* Notices & Errors */}
      {bannerMsg && (
        <div className="rounded-2xl border border-emerald-400/35 bg-emerald-500/15 px-4 py-2.5 text-xs font-semibold text-emerald-200">
          ✓ {bannerMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-2xl border border-rose-500/40 bg-rose-950/40 px-4 py-2.5 text-xs font-semibold text-rose-200">
          ⚠ {errorMsg}
        </div>
      )}

      {/* Active Background Jobs Live Monitor */}
      {activeJobs.length > 0 && (
        <div className="rounded-2xl border border-violet-400/35 bg-violet-950/20 p-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="inline-block h-2.5 w-2.5 animate-ping rounded-full bg-violet-400" />
              <h3 className="text-xs font-black uppercase tracking-wider text-violet-200">
                Background AI Jobs Running ({activeJobs.length})
              </h3>
            </div>
            <span className="text-[11px] text-slate-400">
              Results post automatically to the Predictions Table below
            </span>
          </div>
          <div className="mt-3 grid gap-2.5 sm:grid-cols-2">
            {activeJobs.map((job) => (
              <button
                type="button"
                key={job.id}
                onClick={() => setSelectedPrediction(job)}
                className="w-full cursor-pointer rounded-xl border border-violet-400/25 bg-slate-950/75 p-3 text-left transition hover:border-violet-400/50"
              >
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="font-bold text-white">
                    {job.homeShortName} vs {job.awayShortName}
                  </span>
                  <span className="font-mono font-black text-violet-300">{job.progress}%</span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-800">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-violet-500 via-cyan-400 to-emerald-400 transition-all duration-500"
                    style={{ width: `${Math.max(8, job.progress)}%` }}
                  />
                </div>
                <p className="mt-1.5 text-[11px] text-cyan-300">
                  {STAGE_LABEL[job.stage] ?? job.stage}…
                </p>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Sub-navigation: Predictions Table vs Premier League News Radar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-2xl border border-white/10 bg-slate-900/80 p-1">
          <button
            type="button"
            onClick={() => setSubTab("predictions")}
            className={`rounded-xl px-4 py-2 text-xs font-black transition ${
              subTab === "predictions"
                ? "bg-gradient-to-r from-violet-500/30 to-cyan-500/30 text-white shadow"
                : "text-slate-400 hover:text-white"
            }`}
          >
            📊 Predictions Table ({summary?.totalPredictions ?? 0})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("news")}
            className={`rounded-xl px-4 py-2 text-xs font-black transition ${
              subTab === "news"
                ? "bg-gradient-to-r from-cyan-500/30 to-emerald-500/30 text-white shadow"
                : "text-slate-400 hover:text-white"
            }`}
          >
            📰 PL News & Injury Radar
          </button>
        </div>

        {subTab === "predictions" ? (
          <div className="flex flex-wrap items-center gap-2">
            {(["all", "completed", "value", "in_progress"] as const).map((st) => (
              <button
                key={st}
                type="button"
                onClick={() => {
                  setPredStatus(st);
                  setPage(1);
                }}
                className={`rounded-xl border px-3 py-1.5 text-[11px] font-bold transition ${
                  predStatus === st
                    ? "border-violet-400/50 bg-violet-500/20 text-violet-100"
                    : "border-white/10 bg-slate-900/60 text-slate-400 hover:text-white"
                }`}
              >
                {st === "all"
                  ? "All"
                  : st === "completed"
                    ? "Ready"
                    : st === "value"
                      ? "+Value Edge"
                      : "Running"}
              </button>
            ))}
            <select
              value={riskFilter}
              onChange={(e) => {
                setRiskFilter(e.target.value as "all" | "low" | "medium" | "high");
                setPage(1);
              }}
              className="rounded-xl border border-white/10 bg-slate-900/80 px-2.5 py-1.5 text-[11px] font-semibold text-slate-200 outline-none"
            >
              <option value="all">All Risk</option>
              <option value="low">Low Risk</option>
              <option value="medium">Medium Risk</option>
              <option value="high">High Risk</option>
            </select>
            <input
              type="search"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search club or pick…"
              className="w-40 rounded-xl border border-white/10 bg-slate-900/80 px-3 py-1.5 text-xs text-white placeholder-slate-500 outline-none focus:border-violet-400/50 sm:w-48"
            />
          </div>
        ) : (
          <div className="flex flex-wrap items-center gap-2">
            {(["all", "injury", "form", "preview", "tactics", "transfer"] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  setNewsCategory(cat);
                  setNewsPage(1);
                }}
                className={`rounded-xl border px-3 py-1.5 text-[11px] font-bold capitalize transition ${
                  newsCategory === cat
                    ? "border-cyan-400/50 bg-cyan-500/20 text-cyan-100"
                    : "border-white/10 bg-slate-900/60 text-slate-400 hover:text-white"
                }`}
              >
                {cat === "injury" ? "🚑 Injuries" : cat}
              </button>
            ))}
            <input
              type="search"
              value={newsSearch}
              onChange={(e) => {
                setNewsSearch(e.target.value);
                setNewsPage(1);
              }}
              placeholder="Filter club/news…"
              className="w-40 rounded-xl border border-white/10 bg-slate-900/80 px-3 py-1.5 text-xs text-white placeholder-slate-500 outline-none focus:border-cyan-400/50 sm:w-48"
            />
          </div>
        )}
      </div>

      {/* TAB 1: PREDICTIONS TABLE + UNPREDICTED PL FIXTURES */}
      {subTab === "predictions" && (
        <div className="space-y-6">
          <div className="overflow-hidden rounded-3xl border border-white/10 bg-slate-950/70">
            {loadingPreds ? (
              <div className="p-10 text-center text-sm text-slate-400">
                Loading Premier League AI predictions table…
              </div>
            ) : !predData || predData.predictions.length === 0 ? (
              <div className="p-10 text-center">
                <p className="text-base font-bold text-white">No AI predictions generated yet</p>
                <p className="mt-1 text-xs text-slate-400">
                  Click <strong className="text-violet-300">Analyze All Premier League</strong>{" "}
                  above or pick any Premier League match below to run the GPT-6 Luna + Qdrant RAG
                  workflow.
                </p>
              </div>
            ) : (
              <>
                {/* Desktop High-Density Predictions Table */}
                <div className="hidden overflow-x-auto lg:block">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-white/10 bg-slate-900/80 text-[10px] font-black uppercase tracking-wider text-slate-400">
                        <th className="px-4 py-3">Premier League Match</th>
                        <th className="px-3 py-3">1 • X • 2 Probabilities</th>
                        <th className="px-3 py-3 text-center">Score</th>
                        <th className="px-3 py-3">Best AI Pick & Edge</th>
                        <th className="px-3 py-3 text-center">Confidence</th>
                        <th className="px-3 py-3 text-center">Status</th>
                        <th className="px-4 py-3 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/5">
                      {predData.predictions.map((p) => {
                        const running = p.status === "queued" || p.status === "processing";
                        return (
                          <tr key={p.id} className="transition hover:bg-white/[0.03]">
                            <td className="px-4 py-3.5">
                              <button
                                type="button"
                                onClick={() => setSelectedPrediction(p)}
                                className="flex flex-col text-left group"
                              >
                                <div className="flex items-center gap-2">
                                  <ClubAvatar src={p.homeCrest} name={p.homeShortName} />
                                  <span className="font-bold text-white group-hover:text-violet-200">
                                    {p.homeShortName}
                                  </span>
                                  <span className="text-slate-500">vs</span>
                                  <ClubAvatar src={p.awayCrest} name={p.awayShortName} />
                                  <span className="font-bold text-white group-hover:text-violet-200">
                                    {p.awayShortName}
                                  </span>
                                </div>
                                <div className="mt-1 flex items-center gap-2 text-[10px] text-slate-400">
                                  <span>{formatKickoffCompact(p.commenceTime)}</span>
                                  {p.analysis?.ragDocsUsed ? (
                                    <span className="text-cyan-400">
                                      • {p.analysis.ragDocsUsed} RAG docs
                                    </span>
                                  ) : null}
                                  {p.eventStatus === "finished" &&
                                    p.homeScore !== null &&
                                    p.awayScore !== null && (
                                      <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-slate-200">
                                        FT {p.homeScore}-{p.awayScore}
                                      </span>
                                    )}
                                </div>
                              </button>
                            </td>

                            <td className="px-3 py-3.5">
                              {p.status === "completed" &&
                              p.homeWinProb !== null &&
                              p.drawProb !== null &&
                              p.awayWinProb !== null ? (
                                <div className="w-44 space-y-1">
                                  <div className="flex justify-between font-mono text-[10px] font-bold">
                                    <span className="text-emerald-300">{p.homeWinProb}%</span>
                                    <span className="text-amber-300">{p.drawProb}%</span>
                                    <span className="text-cyan-300">{p.awayWinProb}%</span>
                                  </div>
                                  <div className="flex h-2 overflow-hidden rounded-full bg-slate-800">
                                    <div
                                      className="bg-emerald-400"
                                      style={{ width: `${p.homeWinProb}%` }}
                                    />
                                    <div
                                      className="bg-amber-400"
                                      style={{ width: `${p.drawProb}%` }}
                                    />
                                    <div
                                      className="bg-cyan-400"
                                      style={{ width: `${p.awayWinProb}%` }}
                                    />
                                  </div>
                                </div>
                              ) : running ? (
                                <div className="w-44 space-y-1">
                                  <div className="flex justify-between text-[10px] text-violet-300">
                                    <span>{STAGE_LABEL[p.stage]}</span>
                                    <span className="font-mono font-bold">{p.progress}%</span>
                                  </div>
                                  <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                                    <div
                                      className="h-full bg-gradient-to-r from-violet-500 to-cyan-400 transition-all"
                                      style={{ width: `${Math.max(8, p.progress)}%` }}
                                    />
                                  </div>
                                </div>
                              ) : (
                                <span className="text-rose-300">Failed</span>
                              )}
                            </td>

                            <td className="px-3 py-3.5 text-center">
                              {p.predictedHomeGoals !== null && p.predictedAwayGoals !== null ? (
                                <span className="inline-flex rounded-lg border border-violet-400/35 bg-violet-500/15 px-2.5 py-1 font-mono text-xs font-black text-white">
                                  {p.predictedHomeGoals} - {p.predictedAwayGoals}
                                </span>
                              ) : (
                                <span className="text-slate-500">—</span>
                              )}
                            </td>

                            <td className="px-3 py-3.5">
                              {p.recommendedLabel && p.recommendedOdds ? (
                                <div className="space-y-0.5">
                                  <div className="flex items-center gap-1.5">
                                    <span className="font-bold text-emerald-200">
                                      {p.recommendedLabel}
                                    </span>
                                    <span className="rounded bg-emerald-500/20 px-1.5 py-0.5 font-mono text-[11px] font-black text-emerald-300">
                                      {p.recommendedOdds.toFixed(2)}
                                    </span>
                                  </div>
                                  {p.valueEdgePct !== null && (
                                    <span
                                      className={`font-mono text-[10px] font-bold ${
                                        p.valueEdgePct > 0 ? "text-cyan-300" : "text-slate-400"
                                      }`}
                                    >
                                      {p.valueEdgePct > 0 ? "+" : ""}
                                      {p.valueEdgePct}% value edge
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-slate-500">Computing…</span>
                              )}
                            </td>

                            <td className="px-3 py-3.5 text-center">
                              {p.confidence !== null ? (
                                <div className="inline-flex flex-col items-center">
                                  <span className="font-mono text-xs font-black text-white">
                                    {p.confidence}%
                                  </span>
                                  {p.riskLevel && (
                                    <span
                                      className={`text-[9px] font-bold uppercase ${
                                        p.riskLevel === "low"
                                          ? "text-emerald-400"
                                          : p.riskLevel === "medium"
                                            ? "text-amber-300"
                                            : "text-rose-400"
                                      }`}
                                    >
                                      {p.riskLevel} risk
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-slate-500">—</span>
                              )}
                            </td>

                            <td className="px-3 py-3.5 text-center">
                              {p.pickWon !== null ? (
                                <span
                                  className={`inline-flex rounded-full px-2.5 py-0.5 text-[10px] font-black ${
                                    p.pickWon
                                      ? "bg-emerald-500/20 text-emerald-300"
                                      : "bg-rose-500/20 text-rose-300"
                                  }`}
                                >
                                  {p.pickWon ? "✓ HIT" : "✕ MISS"}
                                </span>
                              ) : p.status === "completed" ? (
                                <span className="inline-flex rounded-full bg-emerald-500/15 px-2.5 py-0.5 text-[10px] font-bold text-emerald-300">
                                  Ready
                                </span>
                              ) : running ? (
                                <span className="inline-flex rounded-full bg-violet-500/20 px-2.5 py-0.5 text-[10px] font-bold text-violet-200">
                                  Running
                                </span>
                              ) : (
                                <span className="inline-flex rounded-full bg-rose-500/20 px-2.5 py-0.5 text-[10px] font-bold text-rose-300">
                                  Failed
                                </span>
                              )}
                            </td>

                            <td className="px-4 py-3.5 text-right">
                              <div className="inline-flex items-center gap-1.5">
                                {p.status === "completed" &&
                                  p.canBet &&
                                  onAddPickToSlip &&
                                  p.recommendedMarket &&
                                  p.recommendedSelection &&
                                  p.recommendedLabel &&
                                  p.recommendedOdds && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onAddPickToSlip({
                                          eventId: p.eventId,
                                          homeTeam: p.homeShortName,
                                          awayTeam: p.awayShortName,
                                          commenceTime: p.commenceTime,
                                          market: p.recommendedMarket!,
                                          selection: p.recommendedSelection!,
                                          selectionLabel: p.recommendedLabel!,
                                          odds: p.recommendedOdds!,
                                        })
                                      }
                                      className="rounded-lg bg-emerald-500/20 px-2.5 py-1.5 text-[11px] font-black text-emerald-300 border border-emerald-400/35 hover:bg-emerald-500/30"
                                    >
                                      + Slip
                                    </button>
                                  )}
                                <button
                                  type="button"
                                  onClick={() => setSelectedPrediction(p)}
                                  className="rounded-lg border border-violet-400/35 bg-violet-500/15 px-2.5 py-1.5 text-[11px] font-bold text-violet-200 hover:bg-violet-500/25"
                                >
                                  Dossier
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>

                {/* Mobile & Tablet Card View */}
                <div className="divide-y divide-white/10 lg:hidden">
                  {predData.predictions.map((p) => {
                    const running = p.status === "queued" || p.status === "processing";
                    return (
                      <div key={p.id} className="space-y-3 p-4">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 text-xs font-bold text-white">
                            <ClubAvatar src={p.homeCrest} name={p.homeShortName} />
                            <span>{p.homeShortName}</span>
                            <span className="text-slate-500">vs</span>
                            <ClubAvatar src={p.awayCrest} name={p.awayShortName} />
                            <span>{p.awayShortName}</span>
                          </div>
                          {p.predictedHomeGoals !== null && p.predictedAwayGoals !== null && (
                            <span className="rounded-lg border border-violet-400/35 bg-violet-500/15 px-2 py-0.5 font-mono text-xs font-black text-white">
                              {p.predictedHomeGoals}-{p.predictedAwayGoals}
                            </span>
                          )}
                        </div>

                        {p.status === "completed" &&
                        p.homeWinProb !== null &&
                        p.drawProb !== null &&
                        p.awayWinProb !== null ? (
                          <>
                            <div className="space-y-1">
                              <div className="flex justify-between font-mono text-[10px] font-bold">
                                <span className="text-emerald-300">1: {p.homeWinProb}%</span>
                                <span className="text-amber-300">X: {p.drawProb}%</span>
                                <span className="text-cyan-300">2: {p.awayWinProb}%</span>
                              </div>
                              <div className="flex h-2 overflow-hidden rounded-full bg-slate-800">
                                <div
                                  className="bg-emerald-400"
                                  style={{ width: `${p.homeWinProb}%` }}
                                />
                                <div className="bg-amber-400" style={{ width: `${p.drawProb}%` }} />
                                <div
                                  className="bg-cyan-400"
                                  style={{ width: `${p.awayWinProb}%` }}
                                />
                              </div>
                            </div>
                            <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-emerald-400/25 bg-emerald-950/25 px-3 py-2">
                              <div>
                                <p className="text-xs font-black text-emerald-200">
                                  {p.recommendedLabel} @ {p.recommendedOdds?.toFixed(2)}
                                </p>
                                <p className="text-[10px] text-slate-300">
                                  {p.confidence}% conf •{" "}
                                  {p.valueEdgePct !== null
                                    ? `${p.valueEdgePct > 0 ? "+" : ""}${p.valueEdgePct}% edge`
                                    : ""}
                                </p>
                              </div>
                              <div className="flex items-center gap-1.5">
                                {p.canBet &&
                                  onAddPickToSlip &&
                                  p.recommendedMarket &&
                                  p.recommendedSelection &&
                                  p.recommendedLabel &&
                                  p.recommendedOdds && (
                                    <button
                                      type="button"
                                      onClick={() =>
                                        onAddPickToSlip({
                                          eventId: p.eventId,
                                          homeTeam: p.homeShortName,
                                          awayTeam: p.awayShortName,
                                          commenceTime: p.commenceTime,
                                          market: p.recommendedMarket!,
                                          selection: p.recommendedSelection!,
                                          selectionLabel: p.recommendedLabel!,
                                          odds: p.recommendedOdds!,
                                        })
                                      }
                                      className="rounded-lg bg-emerald-500 px-2.5 py-1.5 text-[11px] font-black text-slate-950"
                                    >
                                      + Slip
                                    </button>
                                  )}
                                <button
                                  type="button"
                                  onClick={() => setSelectedPrediction(p)}
                                  className="rounded-lg border border-violet-400/35 bg-violet-500/20 px-2.5 py-1.5 text-[11px] font-bold text-violet-100"
                                >
                                  Dossier
                                </button>
                              </div>
                            </div>
                          </>
                        ) : running ? (
                          <div className="space-y-1.5">
                            <div className="flex justify-between text-[11px] text-violet-200">
                              <span>{STAGE_LABEL[p.stage]}…</span>
                              <span className="font-mono font-bold">{p.progress}%</span>
                            </div>
                            <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                              <div
                                className="h-full bg-gradient-to-r from-violet-500 to-cyan-400"
                                style={{ width: `${Math.max(8, p.progress)}%` }}
                              />
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleGenerateOne(p.eventId, true)}
                            className="rounded-lg border border-rose-400/35 bg-rose-500/15 px-3 py-1.5 text-xs font-bold text-rose-200"
                          >
                            Retry AI Analysis
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Pagination */}
                {predData.pagination.totalPages > 1 && (
                  <div className="flex items-center justify-between border-t border-white/10 px-4 py-3 text-xs text-slate-400">
                    <span>
                      Page {predData.pagination.page} of {predData.pagination.totalPages} (
                      {predData.pagination.totalItems} matches)
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={page <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                        className="rounded-lg border border-white/10 bg-slate-900 px-3 py-1 font-semibold text-white disabled:opacity-40"
                      >
                        Prev
                      </button>
                      <button
                        type="button"
                        disabled={page >= predData.pagination.totalPages}
                        onClick={() => setPage((p) => p + 1)}
                        className="rounded-lg border border-white/10 bg-slate-900 px-3 py-1 font-semibold text-white disabled:opacity-40"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

          {/* Unpredicted Premier League Fixtures Grid */}
          {predData && predData.unpredictedFixtures.length > 0 && (
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-300">
                  🏴󠁧󠁢󠁥󠁮󠁧󠁿 Premier League Fixtures Ready for AI Analysis (
                  {predData.unpredictedFixtures.length})
                </h3>
                <span className="text-[11px] text-slate-400">
                  Runs asynchronously in background queue
                </span>
              </div>
              <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                {predData.unpredictedFixtures.map((fx: UnpredictedPlFixture) => {
                  const busy = Boolean(busyEventIds[fx.id]);
                  return (
                    <div
                      key={fx.id}
                      className="flex flex-col justify-between gap-3 rounded-2xl border border-white/10 bg-slate-900/65 p-4 transition hover:border-violet-400/35"
                    >
                      <div>
                        <div className="flex items-center justify-between text-[10px] text-slate-400">
                          <span>🏴󠁧󠁢󠁥󠁮󠁧󠁿 Premier League</span>
                          <span>{formatKickoffCompact(fx.commenceTime)}</span>
                        </div>
                        <div className="mt-2.5 space-y-1.5">
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2 text-xs font-bold text-white">
                              <ClubAvatar src={fx.homeCrest} name={fx.homeShortName} />
                              <span>{fx.homeShortName}</span>
                            </div>
                            <span className="font-mono text-[11px] text-slate-400">
                              1: {fx.odds.h2h.home.toFixed(2)}
                            </span>
                          </div>
                          <div className="flex items-center justify-between">
                            <div className="flex items-center gap-2 text-xs font-bold text-white">
                              <ClubAvatar src={fx.awayCrest} name={fx.awayShortName} />
                              <span>{fx.awayShortName}</span>
                            </div>
                            <span className="font-mono text-[11px] text-slate-400">
                              2: {fx.odds.h2h.away.toFixed(2)}
                            </span>
                          </div>
                        </div>
                      </div>

                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleGenerateOne(fx.id, false)}
                        className="w-full rounded-xl border border-violet-400/40 bg-violet-500/15 py-2 text-xs font-black text-violet-100 transition hover:bg-violet-500/25 disabled:opacity-50"
                      >
                        {busy ? "Queueing Job…" : "✨ Predict with GPT-6 Luna"}
                      </button>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 2: PREMIER LEAGUE NEWS & INJURY RADAR (RAG CORPUS) */}
      {subTab === "news" && (
        <div className="space-y-4">
          {newsData && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cyan-400/25 bg-cyan-950/15 px-4 py-3 text-xs">
              <div className="flex flex-wrap items-center gap-3 text-slate-300">
                <span>
                  <strong className="text-white">{newsData.stats.totalArticles}</strong> PL Articles
                </span>
                <span>
                  • <strong className="text-amber-300">{newsData.stats.injuryCount}</strong> Injury
                  Alerts
                </span>
                <span>
                  • <strong className="text-emerald-300">{newsData.stats.indexedInQdrant}</strong>{" "}
                  Vectorized in Qdrant
                </span>
              </div>
              <span className="font-mono text-[11px] text-cyan-300">
                Sources: {newsData.stats.sources.join(" • ") || "ESPN • BBC • Guardian • Sky"}
              </span>
            </div>
          )}

          {loadingNews ? (
            <div className="rounded-3xl border border-white/10 bg-slate-950/60 p-10 text-center text-sm text-slate-400">
              Loading Premier League news & injury radar…
            </div>
          ) : !newsData || newsData.articles.length === 0 ? (
            <div className="rounded-3xl border border-white/10 bg-slate-950/60 p-10 text-center text-sm text-slate-400">
              No articles match your filter. Click <strong>Sync News & Qdrant</strong> to pull fresh
              Premier League reports.
            </div>
          ) : (
            <>
              <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
                {newsData.articles.map((art: SportsNewsArticleView) => (
                  <a
                    key={art.id}
                    href={art.url}
                    target="_blank"
                    rel="noreferrer"
                    className="group flex flex-col justify-between gap-3 rounded-2xl border border-white/10 bg-slate-900/65 p-4 transition hover:border-cyan-400/40 hover:bg-slate-900"
                  >
                    <div className="space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px]">
                        <div className="flex items-center gap-1.5">
                          <span className="font-black text-cyan-300">{art.source}</span>
                          <span
                            className={`rounded px-1.5 py-0.5 font-bold uppercase ${
                              art.category === "injury"
                                ? "bg-rose-500/20 text-rose-300"
                                : art.category === "preview"
                                  ? "bg-violet-500/20 text-violet-200"
                                  : art.category === "form"
                                    ? "bg-emerald-500/20 text-emerald-300"
                                    : "bg-white/10 text-slate-300"
                            }`}
                          >
                            {art.category === "injury" ? "🚑 Injury" : art.category}
                          </span>
                        </div>
                        <span className="text-slate-500">
                          {formatRelativeTime(art.publishedAt)}
                        </span>
                      </div>

                      <h4 className="line-clamp-2 text-sm font-bold text-white group-hover:text-cyan-200">
                        {art.title}
                      </h4>
                      <p className="line-clamp-3 text-xs leading-relaxed text-slate-400">
                        {art.summary}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5">
                      <div className="flex flex-wrap gap-1">
                        {art.teams.slice(0, 3).map((team) => (
                          <span
                            key={team}
                            className="rounded-md border border-white/10 bg-slate-950/70 px-1.5 py-0.5 text-[10px] font-semibold text-slate-300"
                          >
                            {team}
                          </span>
                        ))}
                      </div>
                      {art.qdrantIndexed && (
                        <span className="font-mono text-[10px] text-emerald-400">● Qdrant RAG</span>
                      )}
                    </div>
                  </a>
                ))}
              </div>

              {newsData.pagination.totalPages > 1 && (
                <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-slate-900/60 px-4 py-3 text-xs text-slate-400">
                  <span>
                    Page {newsData.pagination.page} of {newsData.pagination.totalPages}
                  </span>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      disabled={newsPage <= 1}
                      onClick={() => setNewsPage((p) => Math.max(1, p - 1))}
                      className="rounded-lg border border-white/10 bg-slate-950 px-3 py-1 font-semibold text-white disabled:opacity-40"
                    >
                      Prev
                    </button>
                    <button
                      type="button"
                      disabled={newsPage >= newsData.pagination.totalPages}
                      onClick={() => setNewsPage((p) => p + 1)}
                      className="rounded-lg border border-white/10 bg-slate-950 px-3 py-1 font-semibold text-white disabled:opacity-40"
                    >
                      Next
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Full AI Match Intelligence Dossier Modal */}
      {selectedPrediction && (
        <SportsAiPredictionModal
          prediction={selectedPrediction}
          onClose={() => setSelectedPrediction(null)}
          onRefresh={(eventId) => void handleGenerateOne(eventId, true)}
          refreshing={Boolean(busyEventIds[selectedPrediction.eventId])}
          onAddPickToSlip={onAddPickToSlip}
        />
      )}
    </div>
  );
}
