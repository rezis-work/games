"use client";

import {
  type FootballMarket,
  type FootballSelection,
  type SportsAiPredictionView,
  type SportsBetView,
  type SportsEventView,
  type SportsLeaguePill,
  sportsApi,
} from "@/lib/apiTransport";
import { useI18n } from "@/lib/i18n";
import { formatMoney, toMinorUnits } from "@casino/game-sdk";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useCasino } from "./CasinoProvider";
import { SportsAiPredictionModal } from "./SportsAiPredictionModal";
import { SportsAiPredictionsPanel } from "./SportsAiPredictionsPanel";
import { SportsBetDetailModal } from "./SportsBetDetailModal";
import { SportsCommunityPanel } from "./SportsCommunityPanel";
import { SportsLiveTvPanel } from "./SportsLiveTvPanel";
import { SportsMatchModal } from "./SportsMatchModal";

type BoardTab =
  | "upcoming"
  | "live"
  | "finished"
  | "ai"
  | "tv"
  | "bets"
  | "all-bets"
  | "leaderboard";

interface SlipPick {
  readonly eventId: string;
  readonly aiPredictionId?: string;
  readonly leagueFlag: string;
  readonly leagueName: string;
  readonly homeTeam: string;
  readonly awayTeam: string;
  readonly commenceTime: string;
  readonly market: FootballMarket;
  readonly selection: FootballSelection;
  readonly selectionLabel: string;
  readonly odds: number;
}

const STAKE_PRESETS = [5, 10, 25, 50, 100] as const;

function formatKickoff(iso: string, locale: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  const time = d.toLocaleTimeString(locale === "ka" ? "ka-GE" : "en-US", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
  if (sameDay) {
    return `${locale === "ka" ? "დღეს" : "Today"} • ${time}`;
  }
  const day = d.toLocaleDateString(locale === "ka" ? "ka-GE" : "en-US", {
    month: "short",
    day: "numeric",
  });
  return `${day} • ${time}`;
}

function teamInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0]![0] ?? ""}${parts[1]![0] ?? ""}`.toUpperCase();
  }
  return name.slice(0, 2).toUpperCase();
}

function ClubCrest({ src, name }: { src: string | null; name: string }) {
  const [failed, setFailed] = useState(false);
  if (!src || failed) {
    return (
      <span className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-white/15 bg-slate-800/90 font-mono text-[9px] font-black text-emerald-300">
        {teamInitials(name)}
      </span>
    );
  }
  return (
    <img
      src={src}
      alt=""
      loading="lazy"
      onError={() => setFailed(true)}
      className="h-6 w-6 shrink-0 object-contain drop-shadow"
    />
  );
}

function formatSelectionReadable(
  market: string,
  selection: string,
  homeTeam: string,
  awayTeam: string,
  labels: { draw: string; over25: string; under25: string; yes: string; no: string },
): string {
  if (market === "h2h") {
    if (selection === "home") return `1 • ${homeTeam}`;
    if (selection === "draw") return `X • ${labels.draw}`;
    if (selection === "away") return `2 • ${awayTeam}`;
  }
  if (market === "double_chance") {
    if (selection === "1x") return "1X";
    if (selection === "x2") return "X2";
    if (selection === "12") return "12";
  }
  if (market === "totals") {
    if (selection === "over_1.5") return "Over 1.5";
    if (selection === "under_1.5") return "Under 1.5";
    if (selection === "over_3.5") return "Over 3.5";
    if (selection === "under_3.5") return "Under 3.5";
    return selection === "over_2.5" ? labels.over25 : labels.under25;
  }
  if (market === "btts") {
    return selection === "yes" ? `BTTS • ${labels.yes}` : `BTTS • ${labels.no}`;
  }
  if (market === "dnb") {
    return selection === "dnb_home" ? `DNB • ${homeTeam}` : `DNB • ${awayTeam}`;
  }
  return selection;
}

function formatCountdownShort(iso: string): string {
  const diffMs = new Date(iso).getTime() - Date.now();
  if (!Number.isFinite(diffMs) || diffMs <= 0) return "Soon";
  const mins = Math.floor(diffMs / 60_000);
  if (mins < 60) return `in ${mins}m`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hrs < 24) return `in ${hrs}h ${rem}m`;
  return `in ${Math.floor(hrs / 24)}d ${hrs % 24}h`;
}

export function SportsbookClient() {
  const { locale, t } = useI18n();
  const {
    user,
    balance,
    loginAsGuest,
    setAuthModalOpen,
    setBalance,
    refreshUser,
    subscribeRealtime,
  } = useCasino();

  const [tab, setTab] = useState<BoardTab>("upcoming");
  const [selectedLeague, setSelectedLeague] = useState<string>("ALL");
  const [search, setSearch] = useState("");
  const [events, setEvents] = useState<SportsEventView[]>([]);
  const [nextKickoffs, setNextKickoffs] = useState<SportsEventView[]>([]);
  const [leagues, setLeagues] = useState<SportsLeaguePill[]>([]);
  const [counts, setCounts] = useState({ upcoming: 0, live: 0, finished: 0 });
  const [selectedMatch, setSelectedMatch] = useState<SportsEventView | null>(null);
  const [syncMeta, setSyncMeta] = useState<{
    lastFixturesSyncAt: string | null;
    creditsRemaining: number | null;
    refreshIntervalHours: number | null;
    hasLiveFeed: boolean;
  } | null>(null);

  const [bets, setBets] = useState<SportsBetView[]>([]);
  const [myBetsPage, setMyBetsPage] = useState(1);
  const [myBetsPagination, setMyBetsPagination] = useState({
    page: 1,
    pageSize: 10,
    totalItems: 0,
    totalPages: 1,
  });
  const [selectedBetModal, setSelectedBetModal] = useState<SportsBetView | null>(null);
  const [betStats, setBetStats] = useState({
    pendingCount: 0,
    wonCount: 0,
    totalWagered: 0,
    totalReturned: 0,
  });

  const [loadingEvents, setLoadingEvents] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [placing, setPlacing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [expandedEventIds, setExpandedEventIds] = useState<Record<string, boolean>>({});
  const [slip, setSlip] = useState<SlipPick[]>([]);
  const [stakeDollars, setStakeDollars] = useState("25");
  const [mobileSlipOpen, setMobileSlipOpen] = useState(false);

  // Premier League AI Predictions state (for inline PL card badges + dossier modal)
  const [aiPredictionsByEvent, setAiPredictionsByEvent] = useState<
    Record<string, SportsAiPredictionView>
  >({});
  const [aiSummaryCounts, setAiSummaryCounts] = useState({ completed: 0, active: 0 });
  const [selectedAiPrediction, setSelectedAiPrediction] = useState<SportsAiPredictionView | null>(
    null,
  );
  const [aiQueueingEventId, setAiQueueingEventId] = useState<string | null>(null);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => setNotice((prev) => (prev === msg ? null : prev)), 4000);
  }, []);

  const isFixtureTab = tab === "upcoming" || tab === "live" || tab === "finished";

  const loadEvents = useCallback(async () => {
    if (!isFixtureTab) return;
    try {
      const res = await sportsApi.getEvents({
        league: selectedLeague,
        status: tab,
        search: search.trim() || undefined,
      });
      setEvents(res.events);
      setNextKickoffs(res.nextKickoffs ?? []);
      setLeagues(res.leagues);
      setCounts(res.counts);
      setSyncMeta(res.sync);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load football fixtures");
    } finally {
      setLoadingEvents(false);
    }
  }, [tab, isFixtureTab, selectedLeague, search]);

  const loadMyBets = useCallback(async () => {
    if (!user) {
      setBets([]);
      setBetStats({ pendingCount: 0, wonCount: 0, totalWagered: 0, totalReturned: 0 });
      setMyBetsPagination({ page: 1, pageSize: 10, totalItems: 0, totalPages: 1 });
      return;
    }
    try {
      const res = await sportsApi.getMyBets({ page: myBetsPage, pageSize: 10 });
      setBets(res.bets);
      setBetStats(res.stats);
      if (res.pagination) {
        setMyBetsPagination(res.pagination);
      }
    } catch {
      // ignore transient auth/network hiccups
    }
  }, [user, myBetsPage]);

  useEffect(() => {
    void loadEvents();
  }, [loadEvents]);

  useEffect(() => {
    void loadMyBets();
  }, [loadMyBets]);

  // Fast 20s polling when Live matches exist or viewing Live tab; 45s otherwise
  useEffect(() => {
    const pollMs = tab === "live" || counts.live > 0 ? 20_000 : 45_000;
    const id = window.setInterval(() => {
      if (isFixtureTab) {
        void loadEvents();
      }
      if (user) {
        void loadMyBets();
      }
    }, pollMs);
    return () => window.clearInterval(id);
  }, [tab, isFixtureTab, counts.live, user, loadEvents, loadMyBets]);

  const loadAiPredictionsSummary = useCallback(async () => {
    try {
      const res = await sportsApi.listPredictions({ page: 1, pageSize: 30 });
      const map: Record<string, SportsAiPredictionView> = {};
      for (const p of res.predictions) {
        map[p.eventId] = p;
      }
      setAiPredictionsByEvent(map);
      setAiSummaryCounts({
        completed: res.summary.completedCount,
        active: res.summary.activeJobsCount,
      });
      setSelectedAiPrediction((curr) => (curr ? (map[curr.eventId] ?? curr) : null));
    } catch {
      // non-fatal
    }
  }, []);

  useEffect(() => {
    void loadAiPredictionsSummary();
  }, [loadAiPredictionsSummary]);

  // Fast 3s fallback poll while any AI background job is running (survives WS reconnects/deploys)
  useEffect(() => {
    if (aiSummaryCounts.active <= 0) return;
    const id = window.setInterval(() => {
      void loadAiPredictionsSummary();
    }, 3_000);
    return () => window.clearInterval(id);
  }, [aiSummaryCounts.active, loadAiPredictionsSummary]);

  // Instant WebSocket notification when any bet auto-settles or AI prediction progresses!
  useEffect(() => {
    return subscribeRealtime((ev) => {
      if (ev.type === "sports:settled") {
        void loadMyBets();
        void refreshUser();
        if (ev.status === "won") {
          showNotice(`🏆 Football ticket WON! +${formatMoney(ev.payout)} credited!`);
        } else if (ev.status === "void") {
          showNotice(`↩ Football ticket voided — ${formatMoney(ev.payout)} refunded.`);
        }
      } else if (ev.type === "sports:prediction") {
        void loadAiPredictionsSummary();
      }
    });
  }, [subscribeRealtime, loadMyBets, refreshUser, showNotice, loadAiPredictionsSummary]);

  const handleQuickPredictPl = async (eventId: string, force = false) => {
    setAiQueueingEventId(eventId);
    try {
      const res = await sportsApi.generatePrediction(eventId, force);
      setAiPredictionsByEvent((prev) => ({ ...prev, [eventId]: res.prediction }));
      setSelectedAiPrediction(res.prediction);
      if (!res.reusedFresh) {
        showNotice("✨ GPT-6 Luna AI queued in background — watch live progress!");
      }
      void loadAiPredictionsSummary();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not start AI prediction");
    } finally {
      setAiQueueingEventId(null);
    }
  };

  const addAiPickToSlip = (pick: {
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
  }) => {
    setError(null);
    const isUcl = pick.leagueCode === "CL";
    setSlip((prev) => {
      const idx = prev.findIndex((p) => p.eventId === pick.eventId);
      const nextPick: SlipPick = {
        eventId: pick.eventId,
        aiPredictionId: pick.aiPredictionId,
        leagueFlag: isUcl ? "🇪🇺" : "🏴󠁧󠁢󠁥󠁮󠁧󠁿",
        leagueName: isUcl ? "UEFA Champions League" : "Premier League",
        homeTeam: pick.homeTeam,
        awayTeam: pick.awayTeam,
        commenceTime: pick.commenceTime,
        market: pick.market,
        selection: pick.selection,
        selectionLabel: pick.selectionLabel,
        odds: pick.odds,
      };
      if (idx !== -1) {
        const copy = [...prev];
        copy[idx] = nextPick;
        return copy;
      }
      if (prev.length >= 12) {
        setError("Max 12 selections per Express ticket");
        return prev;
      }
      return [...prev, nextPick];
    });
    showNotice(`✨ Added AI Pick: ${pick.selectionLabel} @ ${pick.odds.toFixed(2)}`);
  };

  const handleManualSync = async () => {
    if (!user || syncing) return;
    setSyncing(true);
    setError(null);
    try {
      await sportsApi.triggerSync();
      await Promise.all([loadEvents(), loadMyBets()]);
      showNotice(
        locale === "ka" ? "მატჩები და ანგარიშები განახლდა!" : "Fixtures & scores refreshed!",
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : "Refresh failed");
    } finally {
      setSyncing(false);
    }
  };

  const togglePick = (
    ev: SportsEventView,
    market: FootballMarket,
    selection: FootballSelection,
    odds: number,
  ) => {
    if (!ev.canBet) return;
    setError(null);
    const selectionLabel = formatSelectionReadable(
      market,
      selection,
      ev.homeShortName,
      ev.awayShortName,
      {
        draw: t.sports.draw,
        over25: t.sports.over25,
        under25: t.sports.under25,
        yes: t.sports.yes,
        no: t.sports.no,
      },
    );

    setSlip((prev) => {
      const existingIdx = prev.findIndex((p) => p.eventId === ev.id);
      if (existingIdx !== -1) {
        const cur = prev[existingIdx]!;
        // Clicking the exact same pick toggles it off
        if (cur.market === market && cur.selection === selection) {
          return prev.filter((p) => p.eventId !== ev.id);
        }
        // Selecting a different market on the same match cleanly replaces it
        const next = [...prev];
        next[existingIdx] = {
          eventId: ev.id,
          leagueFlag: ev.leagueFlag,
          leagueName: ev.leagueName,
          homeTeam: ev.homeShortName,
          awayTeam: ev.awayShortName,
          commenceTime: ev.commenceTime,
          market,
          selection,
          selectionLabel,
          odds,
        };
        return next;
      }
      if (prev.length >= 12) {
        setError("Max 12 selections per Express ticket");
        return prev;
      }
      return [
        ...prev,
        {
          eventId: ev.id,
          leagueFlag: ev.leagueFlag,
          leagueName: ev.leagueName,
          homeTeam: ev.homeShortName,
          awayTeam: ev.awayShortName,
          commenceTime: ev.commenceTime,
          market,
          selection,
          selectionLabel,
          odds,
        },
      ];
    });
  };

  const isPickSelected = (eventId: string, market: FootballMarket, selection: FootballSelection) =>
    slip.some((p) => p.eventId === eventId && p.market === market && p.selection === selection);

  const totalOdds = useMemo(() => {
    if (slip.length === 0) return 0;
    const prod = slip.reduce((acc, p) => acc * p.odds, 1);
    return Math.min(5000, Math.round(prod * 100) / 100);
  }, [slip]);

  const parsedStakeMinor = useMemo(() => {
    const val = Number.parseFloat(stakeDollars);
    if (!Number.isFinite(val) || val <= 0) return 0;
    return toMinorUnits(val);
  }, [stakeDollars]);

  const potentialPayout = useMemo(
    () => Math.round(parsedStakeMinor * totalOdds),
    [parsedStakeMinor, totalOdds],
  );

  const handlePlaceBet = async () => {
    if (!user || placing || slip.length === 0) return;
    if (parsedStakeMinor < 100) {
      setError(locale === "ka" ? "მინიმალური ფსონია $1.00" : "Minimum stake is $1.00");
      return;
    }
    if (parsedStakeMinor > balance) {
      setError(locale === "ka" ? "ბალანსი არასაკმარისია" : "Insufficient balance");
      return;
    }
    setPlacing(true);
    setError(null);
    try {
      const res = await sportsApi.placeBet({
        stake: parsedStakeMinor,
        legs: slip.map((p) => ({
          eventId: p.eventId,
          market: p.market,
          selection: p.selection,
          ...(p.aiPredictionId ? { aiPredictionId: p.aiPredictionId } : {}),
        })),
      });
      setBalance(res.balance);
      setSlip([]);
      setMobileSlipOpen(false);
      await loadMyBets();
      showNotice(t.sports.betPlaced);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not place bet");
    } finally {
      setPlacing(false);
    }
  };

  // Group events by league for clean sportsbook board rendering
  const groupedEvents = useMemo(() => {
    const groups: Array<{
      leagueCode: string;
      leagueName: string;
      leagueFlag: string;
      leagueEmblem: string | null;
      items: SportsEventView[];
    }> = [];
    const byCode = new Map<string, (typeof groups)[number]>();
    for (const ev of events) {
      let g = byCode.get(ev.leagueCode);
      if (!g) {
        g = {
          leagueCode: ev.leagueCode,
          leagueName: ev.leagueName,
          leagueFlag: ev.leagueFlag,
          leagueEmblem: ev.leagueEmblem,
          items: [],
        };
        byCode.set(ev.leagueCode, g);
        groups.push(g);
      }
      g.items.push(ev);
    }
    return groups;
  }, [events]);

  const renderBetSlipBody = () => (
    <div className="flex flex-col gap-3">
      {/* Header */}
      <div className="flex items-center justify-between border-b border-white/[0.08] pb-2.5">
        <div className="flex items-center gap-2">
          <span className="text-base">🎟️</span>
          <span className="text-sm font-black text-white">{t.sports.betSlip}</span>
          {slip.length > 0 && (
            <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 font-mono text-[10px] font-black text-emerald-300">
              {slip.length} • {slip.length === 1 ? t.sports.single : t.sports.parlay}
            </span>
          )}
        </div>
        {slip.length > 0 && (
          <button
            type="button"
            onClick={() => setSlip([])}
            className="cursor-pointer text-[11px] font-bold text-slate-400 hover:text-rose-300"
          >
            {t.sports.clearSlip}
          </button>
        )}
      </div>

      {slip.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-700/80 bg-slate-950/40 px-4 py-7 text-center">
          <div className="text-2xl">⚽</div>
          <p className="mt-2 text-xs font-bold text-slate-200">{t.sports.emptySlip}</p>
          <p className="mt-1 text-[11px] text-slate-400">{t.sports.emptySlipHint}</p>
        </div>
      ) : (
        <>
          {/* Selected Legs */}
          <div className="max-h-[280px] space-y-2 overflow-y-auto pr-1">
            {slip.map((pick) => (
              <div
                key={pick.eventId}
                className="rounded-xl border border-white/[0.08] bg-slate-900/90 p-2.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-[10px] font-bold text-slate-400">
                      {pick.leagueFlag} {pick.leagueName}
                    </div>
                    <div className="mt-0.5 truncate text-xs font-black text-white">
                      {pick.homeTeam} vs {pick.awayTeam}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setSlip((prev) => prev.filter((p) => p.eventId !== pick.eventId))
                    }
                    className="cursor-pointer rounded-md px-1.5 py-0.5 text-xs font-bold text-slate-500 hover:bg-rose-500/15 hover:text-rose-300"
                    aria-label="Remove selection"
                  >
                    ✕
                  </button>
                </div>
                <div className="mt-1.5 flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 text-[11px] font-bold text-emerald-300">
                      {pick.selectionLabel}
                    </span>
                    {pick.aiPredictionId && (
                      <span className="rounded-md border border-violet-400/35 bg-violet-500/20 px-1.5 py-0.5 text-[10px] font-black text-violet-200">
                        ✨ AI
                      </span>
                    )}
                  </div>
                  <span className="font-mono text-sm font-black text-amber-300">
                    {pick.odds.toFixed(2)}
                  </span>
                </div>
              </div>
            ))}
          </div>

          {/* Stake Selector */}
          <div className="space-y-2 rounded-xl border border-white/[0.07] bg-slate-950/60 p-3">
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                {t.sports.stakeLabel}
              </span>
              <div className="flex items-center gap-1 rounded-lg border border-slate-700 bg-slate-900 px-2.5 py-1">
                <span className="font-mono text-xs font-bold text-slate-400">$</span>
                <input
                  type="number"
                  min="1"
                  max="10000"
                  step="5"
                  value={stakeDollars}
                  onChange={(e) => setStakeDollars(e.target.value)}
                  className="w-20 bg-transparent text-right font-mono text-sm font-black text-white outline-none"
                />
              </div>
            </div>

            <div className="grid grid-cols-5 gap-1.5">
              {STAKE_PRESETS.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  onClick={() => setStakeDollars(String(amt))}
                  className={`cursor-pointer rounded-lg py-1 font-mono text-[11px] font-black transition ${
                    Number(stakeDollars) === amt
                      ? "bg-emerald-500 text-slate-950"
                      : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                  }`}
                >
                  ${amt}
                </button>
              ))}
            </div>
          </div>

          {/* Totals & Place Bet CTA */}
          <div className="space-y-1.5 rounded-xl border border-emerald-500/25 bg-emerald-950/20 px-3 py-2.5">
            <div className="flex items-center justify-between text-xs">
              <span className="text-slate-400">{t.sports.totalOdds}</span>
              <span className="font-mono text-sm font-black text-amber-300">
                ×{totalOdds.toFixed(2)}
              </span>
            </div>
            <div className="flex items-center justify-between text-xs">
              <span className="font-bold text-slate-200">{t.sports.potentialPayout}</span>
              <span className="font-mono text-base font-black text-emerald-400">
                {formatMoney(potentialPayout)}
              </span>
            </div>
          </div>

          {user ? (
            <button
              type="button"
              disabled={placing || parsedStakeMinor < 100 || parsedStakeMinor > balance}
              onClick={() => void handlePlaceBet()}
              className="w-full cursor-pointer rounded-xl bg-gradient-to-r from-emerald-500 to-teal-400 py-3 text-xs font-black uppercase tracking-wider text-slate-950 shadow-lg shadow-emerald-500/25 transition hover:brightness-110 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-45"
            >
              {placing
                ? t.sports.placingBet
                : `${t.sports.placeBet} • ${formatMoney(parsedStakeMinor)}`}
            </button>
          ) : (
            <div className="space-y-2">
              <p className="text-center text-[11px] text-slate-400">{t.sports.signInToBet}</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => void loginAsGuest()}
                  className="cursor-pointer rounded-xl bg-emerald-500 py-2.5 text-xs font-black text-slate-950 hover:bg-emerald-400"
                >
                  {t.common.instantPlayShort}
                </button>
                <button
                  type="button"
                  onClick={() => setAuthModalOpen(true)}
                  className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 py-2.5 text-xs font-bold text-white hover:bg-slate-800"
                >
                  {t.common.signIn}
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-3 py-4 pb-28 sm:px-6 sm:py-6 lg:pb-10">
      {/* HERO BANNER */}
      <section className="relative overflow-hidden rounded-3xl border border-emerald-500/25 bg-gradient-to-br from-[#0c1d1a] via-[#0b1324] to-[#0f172a] p-5 shadow-2xl sm:p-7">
        <div
          className="pointer-events-none absolute -right-12 -top-12 h-56 w-56 rounded-full bg-emerald-500/15 blur-3xl"
          aria-hidden="true"
        />
        <div className="relative flex flex-col justify-between gap-4 md:flex-row md:items-center">
          <div className="max-w-2xl">
            <div className="inline-flex items-center gap-2 rounded-full border border-emerald-400/30 bg-emerald-500/10 px-3 py-1 text-[10px] font-black uppercase tracking-widest text-emerald-300">
              <span>⚽</span>
              <span>{t.sports.eyebrow}</span>
            </div>
            <h1 className="mt-2.5 text-2xl font-black tracking-tight text-white sm:text-3xl">
              {t.sports.title}
            </h1>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-300 sm:text-sm">
              {t.sports.subtitle}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="rounded-2xl border border-white/[0.08] bg-slate-950/60 px-3.5 py-2 text-center">
              <div className="font-mono text-lg font-black text-emerald-400">{counts.upcoming}</div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                {t.sports.upcomingTab}
              </div>
            </div>
            <div className="rounded-2xl border border-rose-500/30 bg-rose-950/25 px-3.5 py-2 text-center">
              <div className="flex items-center justify-center gap-1.5 font-mono text-lg font-black text-rose-400">
                {counts.live > 0 && (
                  <span className="h-2 w-2 animate-pulse rounded-full bg-rose-500" />
                )}
                <span>{counts.live}</span>
              </div>
              <div className="text-[10px] font-bold uppercase tracking-wider text-rose-300/80">
                {t.sports.liveTab}
              </div>
            </div>
            {user && (
              <button
                type="button"
                disabled={syncing}
                onClick={() => void handleManualSync()}
                className="cursor-pointer rounded-2xl border border-emerald-400/30 bg-emerald-500/15 px-3.5 py-2.5 text-xs font-black text-emerald-200 transition hover:bg-emerald-500/25 disabled:opacity-50"
              >
                🔄 {syncing ? t.sports.syncing : t.sports.refreshBtn}
              </button>
            )}
          </div>
        </div>

        {/* Free-Tier Sync Status Footer */}
        {syncMeta && (
          <div className="relative mt-4 flex flex-wrap items-center gap-x-4 gap-y-1 border-t border-white/[0.06] pt-3 text-[11px] text-slate-400">
            <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-300">
              <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
              {t.sports.quotaBadge}
            </span>
            {syncMeta.creditsRemaining !== null && (
              <span className="font-mono text-slate-400">
                Odds Quota: <strong className="text-slate-200">{syncMeta.creditsRemaining}</strong>{" "}
                credits left/mo
              </span>
            )}
            {syncMeta.lastFixturesSyncAt && (
              <span>
                Scores Synced:{" "}
                <strong className="font-mono text-slate-200">
                  {new Date(syncMeta.lastFixturesSyncAt).toLocaleTimeString([], {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </strong>
              </span>
            )}
          </div>
        )}
      </section>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-2.5 text-xs font-semibold text-rose-200">
          {error}
        </div>
      )}
      {notice && (
        <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-4 py-2.5 text-xs font-semibold text-emerald-200">
          {notice}
        </div>
      )}

      {/* MAIN 2-COLUMN SPORTSBOOK + STICKY BET SLIP */}
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[minmax(0,1fr)_350px] lg:items-start">
        {/* LEFT COLUMN: TABS, LEAGUE PILLS, MATCHES OR MY BETS */}
        <div className="min-w-0 space-y-4">
          {/* Status Tabs + Search */}
          <div className="flex flex-col gap-3 rounded-2xl border border-white/[0.07] bg-[#0c1324] p-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "upcoming", label: t.sports.upcomingTab, badge: counts.upcoming },
                  { id: "live", label: t.sports.liveTab, badge: counts.live, isLive: true },
                  { id: "finished", label: t.sports.resultsTab, badge: counts.finished },
                  {
                    id: "ai",
                    label: locale === "ka" ? "✨ AI პროგნოზები" : "✨ AI Predictor",
                    badge:
                      aiSummaryCounts.active > 0
                        ? aiSummaryCounts.active
                        : aiSummaryCounts.completed,
                    isAi: true,
                  },
                  {
                    id: "tv",
                    label: locale === "ka" ? "📺 ლაივ TV" : "📺 Live TV",
                    badge: 0,
                  },
                  { id: "bets", label: t.sports.myBetsTab, badge: betStats.pendingCount },
                  {
                    id: "all-bets",
                    label: locale === "ka" ? "🎟️ ყველა ბილეთი" : "🎟️ All Bets",
                    badge: 0,
                  },
                  {
                    id: "leaderboard",
                    label: locale === "ka" ? "🏆 რეიტინგი" : "🏆 Leaderboard",
                    badge: 0,
                  },
                ] as const
              ).map((item) => {
                const active = tab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setTab(item.id)}
                    className={`inline-flex cursor-pointer items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-black transition ${
                      active
                        ? "bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/20"
                        : "bg-slate-900/90 text-slate-300 hover:bg-slate-800 hover:text-white"
                    }`}
                  >
                    {"isLive" in item && item.isLive && item.badge > 0 && (
                      <span
                        className={`h-2 w-2 rounded-full ${active ? "bg-rose-700" : "animate-pulse bg-rose-500"}`}
                      />
                    )}
                    <span>{item.label}</span>
                    {item.badge > 0 && (
                      <span
                        className={`rounded-full px-1.5 py-0.5 font-mono text-[10px] font-black ${
                          active ? "bg-slate-950/20 text-slate-950" : "bg-white/10 text-slate-200"
                        }`}
                      >
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>

            {isFixtureTab ? (
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={t.sports.searchPlaceholder}
                className="w-full rounded-xl border border-slate-700/80 bg-slate-950/80 px-3 py-2 text-xs text-white placeholder-slate-500 outline-none focus:border-emerald-400 sm:w-52"
              />
            ) : (
              <Link
                href={
                  tab === "ai"
                    ? "/sports/predictions"
                    : tab === "leaderboard"
                      ? "/sports/bets?tab=leaderboard"
                      : "/sports/bets"
                }
                className="inline-flex shrink-0 items-center gap-1 rounded-xl border border-cyan-400/35 bg-cyan-500/10 px-3 py-2 text-[11px] font-black text-cyan-200 hover:bg-cyan-500/20"
              >
                <span>
                  {tab === "ai"
                    ? locale === "ka"
                      ? "AI სრული გვერდი ↗"
                      : "Full AI Hub ↗"
                    : locale === "ka"
                      ? "სრული გვერდი ↗"
                      : "Full Bets Page ↗"}
                </span>
              </Link>
            )}
          </div>

          {/* League Pills */}
          {isFixtureTab && (
            <div className="flex items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
              <button
                type="button"
                onClick={() => setSelectedLeague("ALL")}
                className={`shrink-0 cursor-pointer rounded-xl px-3 py-1.5 text-xs font-black transition ${
                  selectedLeague === "ALL"
                    ? "bg-amber-400 text-slate-950"
                    : "border border-white/[0.08] bg-slate-900/80 text-slate-300 hover:bg-slate-800"
                }`}
              >
                🌍 {t.sports.allLeagues}
              </button>
              {leagues.map((lg) => {
                const active = selectedLeague === lg.code;
                return (
                  <button
                    key={lg.code}
                    type="button"
                    onClick={() => setSelectedLeague(lg.code)}
                    className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                      active
                        ? "bg-emerald-500/25 text-emerald-200 ring-1 ring-emerald-400/60"
                        : "border border-white/[0.08] bg-slate-900/80 text-slate-300 hover:bg-slate-800"
                    }`}
                  >
                    <span>{lg.flag}</span>
                    <span>{lg.name}</span>
                    {lg.count > 0 && (
                      <span className="rounded bg-white/10 px-1 font-mono text-[10px]">
                        {lg.count}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* TAB CONTENT: AI PREDICTOR, LIVE TV, ALL USERS BETS, LEADERBOARD, OR MY BETS */}
          {tab === "ai" ? (
            <SportsAiPredictionsPanel
              onAddPickToSlip={addAiPickToSlip}
              onPredictionsUpdated={() => void loadAiPredictionsSummary()}
            />
          ) : tab === "tv" ? (
            <SportsLiveTvPanel locale={locale} />
          ) : tab === "all-bets" || tab === "leaderboard" ? (
            <SportsCommunityPanel
              view={tab}
              locale={locale}
              onSwitchView={(next) => setTab(next)}
            />
          ) : tab === "bets" ? (
            <div className="space-y-3">
              {!user ? (
                <div className="rounded-3xl border border-white/[0.08] bg-[#0c1324] p-8 text-center">
                  <div className="text-3xl">🎟️</div>
                  <p className="mt-2 text-sm font-bold text-white">{t.sports.signInToBet}</p>
                  <div className="mt-4 flex justify-center gap-3">
                    <button
                      type="button"
                      onClick={() => void loginAsGuest()}
                      className="cursor-pointer rounded-xl bg-emerald-500 px-5 py-2.5 text-xs font-black text-slate-950"
                    >
                      {t.common.instantPlay}
                    </button>
                    <button
                      type="button"
                      onClick={() => setAuthModalOpen(true)}
                      className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-5 py-2.5 text-xs font-bold text-white"
                    >
                      {t.common.signIn}
                    </button>
                  </div>
                </div>
              ) : bets.length === 0 ? (
                <div className="rounded-3xl border border-white/[0.08] bg-[#0c1324] p-8 text-center">
                  <div className="text-3xl">⚽</div>
                  <h3 className="mt-2 text-base font-black text-white">{t.sports.noBetsYet}</h3>
                  <p className="mt-1 text-xs text-slate-400">{t.sports.noBetsSub}</p>
                  <button
                    type="button"
                    onClick={() => setTab("upcoming")}
                    className="mt-4 cursor-pointer rounded-xl bg-emerald-500 px-5 py-2 text-xs font-black text-slate-950"
                  >
                    {t.sports.upcomingTab}
                  </button>
                </div>
              ) : (
                <>
                  {/* Quick Ticket Stats */}
                  <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                    <div className="rounded-2xl border border-white/[0.07] bg-[#0c1324] p-3">
                      <div className="text-[10px] font-bold uppercase text-slate-400">
                        {t.sports.openTickets}
                      </div>
                      <div className="mt-0.5 font-mono text-lg font-black text-amber-300">
                        {betStats.pendingCount}
                      </div>
                    </div>
                    <div className="rounded-2xl border border-white/[0.07] bg-[#0c1324] p-3">
                      <div className="text-[10px] font-bold uppercase text-slate-400">
                        {t.sports.wonTickets}
                      </div>
                      <div className="mt-0.5 font-mono text-lg font-black text-emerald-400">
                        {betStats.wonCount}
                      </div>
                    </div>
                    <div className="rounded-2xl border border-white/[0.07] bg-[#0c1324] p-3">
                      <div className="text-[10px] font-bold uppercase text-slate-400">
                        {t.sports.stakeLabel}
                      </div>
                      <div className="mt-0.5 font-mono text-lg font-black text-white">
                        {formatMoney(betStats.totalWagered)}
                      </div>
                    </div>
                    <div className="rounded-2xl border border-white/[0.07] bg-[#0c1324] p-3">
                      <div className="text-[10px] font-bold uppercase text-slate-400">
                        {t.sports.payoutLabel}
                      </div>
                      <div className="mt-0.5 font-mono text-lg font-black text-emerald-300">
                        {formatMoney(betStats.totalReturned)}
                      </div>
                    </div>
                  </div>

                  {bets.map((bet) => {
                    const statusBadge =
                      bet.status === "won"
                        ? {
                            label: t.sports.statusWon,
                            cls: "bg-emerald-500/20 text-emerald-300 border-emerald-400/40",
                          }
                        : bet.status === "lost"
                          ? {
                              label: t.sports.statusLost,
                              cls: "bg-rose-500/20 text-rose-300 border-rose-400/40",
                            }
                          : bet.status === "void"
                            ? {
                                label: t.sports.statusVoid,
                                cls: "bg-slate-600/30 text-slate-300 border-slate-500/40",
                              }
                            : {
                                label: t.sports.statusPending,
                                cls: "bg-amber-500/20 text-amber-300 border-amber-400/40",
                              };

                    return (
                      <div
                        key={bet.id}
                        className="rounded-2xl border border-white/[0.08] bg-[#0c1324] p-4 shadow-lg"
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-3">
                          <div className="flex items-center gap-2">
                            <span
                              className={`rounded-lg border px-2 py-0.5 font-mono text-[10px] font-black ${statusBadge.cls}`}
                            >
                              {statusBadge.label}
                            </span>
                            <span className="text-xs font-black text-white">
                              {bet.ticketType === "parlay"
                                ? `${t.sports.parlay} (${bet.legsCount})`
                                : t.sports.single}
                            </span>
                            <span className="font-mono text-[11px] text-slate-400">
                              {new Date(bet.createdAt).toLocaleDateString()}
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-black text-amber-300">
                              ×{bet.totalOdds.toFixed(2)}
                            </span>
                            <button
                              type="button"
                              onClick={() => setSelectedBetModal(bet)}
                              className="cursor-pointer rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-black text-emerald-200 hover:bg-emerald-500/25"
                            >
                              {locale === "ka" ? "დეტალები →" : "Full Details →"}
                            </button>
                          </div>
                        </div>

                        <div className="mt-3 space-y-2">
                          {bet.legs.map((leg) => (
                            <div
                              key={leg.id}
                              className="flex items-center justify-between gap-3 rounded-xl bg-slate-900/75 px-3 py-2"
                            >
                              <div className="min-w-0">
                                <div className="text-[10px] text-slate-400">
                                  {leg.leagueFlag} {leg.leagueName} •{" "}
                                  {formatKickoff(leg.commenceTime, locale)}
                                </div>
                                <div className="mt-0.5 flex items-center gap-2 text-xs font-bold text-white">
                                  <span className="truncate">
                                    {leg.homeTeam} vs {leg.awayTeam}
                                  </span>
                                  {leg.homeScore !== null && leg.awayScore !== null && (
                                    <span className="shrink-0 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[11px] font-black text-emerald-300">
                                      {leg.homeScore} – {leg.awayScore}
                                    </span>
                                  )}
                                </div>
                                <div className="mt-0.5 text-[11px] font-semibold text-emerald-300">
                                  {formatSelectionReadable(
                                    leg.market,
                                    leg.selection,
                                    leg.homeTeam,
                                    leg.awayTeam,
                                    {
                                      draw: t.sports.draw,
                                      over25: t.sports.over25,
                                      under25: t.sports.under25,
                                      yes: t.sports.yes,
                                      no: t.sports.no,
                                    },
                                  )}
                                </div>
                              </div>

                              <div className="shrink-0 text-right">
                                <div className="font-mono text-xs font-black text-amber-300">
                                  {leg.odds.toFixed(2)}
                                </div>
                                <div
                                  className={`mt-0.5 font-mono text-[10px] font-black uppercase ${
                                    leg.status === "won"
                                      ? "text-emerald-400"
                                      : leg.status === "lost"
                                        ? "text-rose-400"
                                        : "text-slate-400"
                                  }`}
                                >
                                  {leg.status}
                                </div>
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="mt-3 flex items-center justify-between border-t border-white/[0.06] pt-2.5 text-xs">
                          <span className="text-slate-400">
                            {t.sports.stakeLabel}:{" "}
                            <strong className="font-mono text-white">
                              {formatMoney(bet.stake)}
                            </strong>
                          </span>
                          <span className="text-slate-400">
                            {bet.status === "pending"
                              ? t.sports.potentialPayout
                              : t.sports.payoutLabel}
                            :{" "}
                            <strong
                              className={`font-mono ${
                                bet.status === "won"
                                  ? "text-emerald-400"
                                  : bet.status === "lost"
                                    ? "text-rose-400"
                                    : "text-emerald-300"
                              }`}
                            >
                              {formatMoney(
                                bet.status === "pending" ? bet.potentialPayout : bet.payout,
                              )}
                            </strong>
                          </span>
                        </div>
                      </div>
                    );
                  })}

                  {myBetsPagination.totalPages > 1 && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/[0.07] bg-[#0c1324] px-3.5 py-2.5 text-xs">
                      <span className="font-mono text-[11px] text-slate-400">
                        Page {myBetsPagination.page} / {myBetsPagination.totalPages} (
                        {myBetsPagination.totalItems} bets)
                      </span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={myBetsPage <= 1}
                          onClick={() => setMyBetsPage((p) => Math.max(1, p - 1))}
                          className="cursor-pointer rounded-lg border border-white/10 bg-slate-900 px-3 py-1 text-[11px] font-bold text-slate-200 disabled:opacity-40"
                        >
                          ← Prev
                        </button>
                        <button
                          type="button"
                          disabled={myBetsPage >= myBetsPagination.totalPages}
                          onClick={() =>
                            setMyBetsPage((p) => Math.min(myBetsPagination.totalPages, p + 1))
                          }
                          className="cursor-pointer rounded-lg border border-white/10 bg-slate-900 px-3 py-1 text-[11px] font-bold text-slate-200 disabled:opacity-40"
                        >
                          Next →
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          ) : loadingEvents ? (
            <div className="space-y-3">
              {[1, 2, 3].map((k) => (
                <div
                  key={k}
                  className="h-28 animate-pulse rounded-2xl border border-white/[0.06] bg-slate-900/60"
                />
              ))}
            </div>
          ) : groupedEvents.length === 0 ? (
            tab === "live" && nextKickoffs.length > 0 ? (
              <div className="space-y-4">
                <div className="rounded-3xl border border-rose-500/25 bg-gradient-to-br from-[#190e1c] via-[#0c1324] to-[#0b1824] p-6 text-center">
                  <div className="inline-flex items-center gap-2 rounded-full border border-rose-400/35 bg-rose-500/15 px-3 py-1 font-mono text-[10px] font-black uppercase tracking-widest text-rose-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-rose-400" />
                    Live Radar • Auto-Updating Every 20s
                  </div>
                  <h3 className="mt-2.5 text-base font-black text-white">
                    {locale === "ka"
                      ? "ამ წუთას ლაივ მატჩი არ მიმდინარეობს"
                      : "No matches in play right this minute"}
                  </h3>
                  <p className="mt-1 text-xs text-slate-300">
                    {locale === "ka"
                      ? `შემდეგი მატჩი იწყება ${formatCountdownShort(nextKickoffs[0]!.commenceTime)} — შეამოწმე შემადგენლობები და დადე ფსონი წინასწარ!`
                      : `Next kickoff starts ${formatCountdownShort(nextKickoffs[0]!.commenceTime)} — inspect club squads, form & odds below!`}
                  </p>
                </div>

                {/* Starting Soon Preview List */}
                <div className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0c1324]">
                  <div className="flex items-center justify-between border-b border-white/[0.06] bg-slate-950/60 px-4 py-2.5">
                    <span className="text-xs font-black uppercase tracking-wider text-emerald-300">
                      ⏰ {locale === "ka" ? "უახლოესი მატჩები" : "Starting Soon"}
                    </span>
                    <button
                      type="button"
                      onClick={() => setTab("upcoming")}
                      className="cursor-pointer text-[11px] font-bold text-emerald-300 hover:text-emerald-200"
                    >
                      {locale === "ka" ? "ყველა მატჩი →" : "All Upcoming →"}
                    </button>
                  </div>
                  <div className="divide-y divide-white/[0.06]">
                    {nextKickoffs.map((ev) => (
                      <div
                        key={ev.id}
                        className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 transition hover:bg-white/[0.02]"
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedMatch(ev)}
                          className="min-w-0 flex-1 cursor-pointer text-left"
                        >
                          <div className="flex items-center gap-2 text-[10px] font-bold text-slate-400">
                            <span>
                              {ev.leagueFlag} {ev.leagueName}
                            </span>
                            <span className="rounded bg-emerald-500/15 px-1.5 py-0.5 font-mono text-emerald-300">
                              {formatCountdownShort(ev.commenceTime)}
                            </span>
                          </div>
                          <div className="mt-1 flex items-center gap-2 text-xs font-black text-white">
                            <ClubCrest src={ev.homeCrest} name={ev.homeShortName} />
                            <span className="truncate">{ev.homeShortName}</span>
                            <span className="text-slate-500">vs</span>
                            <ClubCrest src={ev.awayCrest} name={ev.awayShortName} />
                            <span className="truncate">{ev.awayShortName}</span>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => setSelectedMatch(ev)}
                          className="cursor-pointer rounded-xl border border-emerald-400/35 bg-emerald-500/15 px-3 py-1.5 text-[11px] font-black text-emerald-200 transition hover:bg-emerald-500/25"
                        >
                          👕 Squads &amp; Odds
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="rounded-3xl border border-white/[0.08] bg-[#0c1324] p-8 text-center">
                <div className="text-3xl">⚽</div>
                <h3 className="mt-2 text-base font-black text-white">{t.sports.noMatches}</h3>
                <p className="mt-1 text-xs text-slate-400">{t.sports.noMatchesSub}</p>
              </div>
            )
          ) : (
            <div className="space-y-4">
              {groupedEvents.map((group) => (
                <div
                  key={group.leagueCode}
                  className="overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0c1324]"
                >
                  {/* League Header */}
                  <div className="flex items-center justify-between border-b border-white/[0.06] bg-slate-950/60 px-4 py-2.5">
                    <div className="flex items-center gap-2">
                      <span className="text-base">{group.leagueFlag}</span>
                      <h2 className="text-xs font-black uppercase tracking-wider text-white sm:text-sm">
                        {group.leagueName}
                      </h2>
                      <span className="rounded-md bg-white/[0.07] px-1.5 py-0.5 font-mono text-[10px] font-bold text-slate-300">
                        {group.items.length}
                      </span>
                    </div>
                    <div className="hidden grid-cols-3 gap-2 text-center font-mono text-[10px] font-bold text-slate-400 sm:grid sm:w-[248px]">
                      <span>1</span>
                      <span>X</span>
                      <span>2</span>
                    </div>
                  </div>

                  {/* Matches */}
                  <div className="divide-y divide-white/[0.06]">
                    {group.items.map((ev) => {
                      const expanded = Boolean(expandedEventIds[ev.id]);
                      const odds = ev.odds;
                      const isLive = ev.status === "live";
                      const isFinished = ev.status === "finished";

                      return (
                        <div
                          key={ev.id}
                          className={`p-3.5 transition hover:bg-white/[0.02] sm:px-4 ${
                            isLive ? "bg-rose-950/[0.12]" : ""
                          }`}
                        >
                          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                            {/* Match Info — Clickable to open Pro Match Center Modal! */}
                            <div className="min-w-0 flex-1">
                              <div className="mb-2 flex flex-wrap items-center gap-2 text-[11px]">
                                {isLive ? (
                                  <span className="inline-flex items-center gap-1 rounded-md border border-rose-400/40 bg-rose-500/20 px-2 py-0.5 font-mono text-[10px] font-black text-rose-300">
                                    <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-400" />
                                    {ev.liveClock ?? t.sports.liveBadge}
                                  </span>
                                ) : isFinished ? (
                                  <span className="rounded-md bg-slate-700/60 px-2 py-0.5 font-mono text-[10px] font-black text-slate-300">
                                    {ev.liveClock ?? t.sports.ftBadge}
                                  </span>
                                ) : (
                                  <span className="font-mono text-[11px] font-semibold text-slate-400">
                                    {formatKickoff(ev.commenceTime, locale)}
                                  </span>
                                )}
                                {ev.halfTimeHome !== null && ev.halfTimeAway !== null && (
                                  <span className="rounded bg-slate-800/90 px-1.5 py-0.5 font-mono text-[9px] font-bold text-slate-400">
                                    HT {ev.halfTimeHome}–{ev.halfTimeAway}
                                  </span>
                                )}
                                <span
                                  className={`rounded px-1.5 py-0.5 text-[9px] font-bold uppercase ${
                                    odds.source === "odds-api"
                                      ? "bg-emerald-500/15 text-emerald-300"
                                      : "bg-slate-800 text-slate-400"
                                  }`}
                                >
                                  {odds.source === "odds-api"
                                    ? odds.bookmaker
                                    : t.sports.calibratedLine}
                                </span>
                                {(ev.leagueCode === "PL" || ev.leagueCode === "CL") &&
                                  (() => {
                                    const aiPred = aiPredictionsByEvent[ev.id];
                                    const isAiRunning =
                                      aiPred?.status === "queued" ||
                                      aiPred?.status === "processing";
                                    if (aiPred?.status === "completed") {
                                      return (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setSelectedAiPrediction(aiPred);
                                          }}
                                          className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-violet-400/45 bg-violet-500/20 px-1.5 py-0.5 text-[9px] font-black text-violet-200 transition hover:bg-violet-500/35"
                                        >
                                          <span>
                                            ✨ AI:{" "}
                                            {locale === "ka"
                                              ? (aiPred.recommendedLabelKa ??
                                                aiPred.recommendedLabel)
                                              : aiPred.recommendedLabel}
                                          </span>
                                          {aiPred.predictedHomeGoals !== null &&
                                            aiPred.predictedAwayGoals !== null && (
                                              <span className="font-mono text-cyan-200">
                                                ({aiPred.predictedHomeGoals}-
                                                {aiPred.predictedAwayGoals})
                                              </span>
                                            )}
                                        </button>
                                      );
                                    }
                                    if (isAiRunning) {
                                      return (
                                        <button
                                          type="button"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            setSelectedAiPrediction(aiPred);
                                          }}
                                          className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-cyan-400/40 bg-cyan-500/15 px-1.5 py-0.5 text-[9px] font-bold text-cyan-200"
                                        >
                                          <span className="h-1.5 w-1.5 animate-ping rounded-full bg-cyan-400" />
                                          <span>Luna AI {aiPred.progress}%</span>
                                        </button>
                                      );
                                    }
                                    return (
                                      <button
                                        type="button"
                                        disabled={aiQueueingEventId === ev.id}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          void handleQuickPredictPl(ev.id, false);
                                        }}
                                        className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-violet-400/35 bg-violet-500/10 px-1.5 py-0.5 text-[9px] font-bold text-violet-200 transition hover:bg-violet-500/25 disabled:opacity-50"
                                      >
                                        <span>
                                          {aiQueueingEventId === ev.id
                                            ? locale === "ka"
                                              ? "რიგშია…"
                                              : "Queueing…"
                                            : locale === "ka"
                                              ? "✨ AI პროგნოზი"
                                              : "✨ AI Predict"}
                                        </span>
                                      </button>
                                    );
                                  })()}
                              </div>

                              <button
                                type="button"
                                onClick={() => setSelectedMatch(ev)}
                                className="group block w-full cursor-pointer space-y-1.5 text-left"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex min-w-0 items-center gap-2.5">
                                    <ClubCrest src={ev.homeCrest} name={ev.homeShortName} />
                                    <span className="truncate text-sm font-black text-white transition group-hover:text-emerald-300">
                                      {ev.homeShortName}
                                    </span>
                                  </div>
                                  {(isLive || isFinished) && ev.homeScore !== null && (
                                    <span
                                      className={`rounded-lg px-2 py-0.5 font-mono text-base font-black ${
                                        isLive ? "bg-rose-500/15 text-rose-300" : "text-emerald-300"
                                      }`}
                                    >
                                      {ev.homeScore}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center justify-between gap-2">
                                  <div className="flex min-w-0 items-center gap-2.5">
                                    <ClubCrest src={ev.awayCrest} name={ev.awayShortName} />
                                    <span className="truncate text-sm font-black text-white transition group-hover:text-emerald-300">
                                      {ev.awayShortName}
                                    </span>
                                  </div>
                                  {(isLive || isFinished) && ev.awayScore !== null && (
                                    <span
                                      className={`rounded-lg px-2 py-0.5 font-mono text-base font-black ${
                                        isLive ? "bg-rose-500/15 text-rose-300" : "text-emerald-300"
                                      }`}
                                    >
                                      {ev.awayScore}
                                    </span>
                                  )}
                                </div>
                              </button>
                            </div>

                            {/* Quick 1X2 Odds Buttons + Match Center & Markets Bar */}
                            <div className="flex flex-col gap-2 sm:w-[248px] sm:shrink-0">
                              <div className="grid grid-cols-3 gap-1.5">
                                {(
                                  [
                                    { sel: "home" as const, lbl: "1", price: odds.h2h.home },
                                    { sel: "draw" as const, lbl: "X", price: odds.h2h.draw },
                                    { sel: "away" as const, lbl: "2", price: odds.h2h.away },
                                  ] as const
                                ).map((btn) => {
                                  const picked = isPickSelected(ev.id, "h2h", btn.sel);
                                  return (
                                    <button
                                      key={btn.sel}
                                      type="button"
                                      disabled={!ev.canBet}
                                      onClick={() => togglePick(ev, "h2h", btn.sel, btn.price)}
                                      className={`flex cursor-pointer flex-col items-center justify-center rounded-xl border py-2 transition disabled:cursor-not-allowed disabled:opacity-45 ${
                                        picked
                                          ? "border-emerald-300 bg-emerald-500 text-slate-950 shadow-md shadow-emerald-500/30"
                                          : "border-white/[0.08] bg-slate-900/90 text-white hover:border-emerald-400/50 hover:bg-slate-800"
                                      }`}
                                    >
                                      <span
                                        className={`text-[10px] font-bold ${
                                          picked ? "text-slate-950/75" : "text-slate-400"
                                        }`}
                                      >
                                        {btn.lbl}
                                      </span>
                                      <span className="font-mono text-xs font-black">
                                        {btn.price.toFixed(2)}
                                      </span>
                                    </button>
                                  );
                                })}
                              </div>

                              <div className="flex items-center justify-between gap-2">
                                <button
                                  type="button"
                                  onClick={() => setSelectedMatch(ev)}
                                  className="inline-flex cursor-pointer items-center gap-1 rounded-lg border border-cyan-400/30 bg-cyan-500/10 px-2 py-1 text-[10px] font-black text-cyan-200 transition hover:border-cyan-400/60 hover:bg-cyan-500/20"
                                >
                                  <span>👕</span>
                                  <span>
                                    {isLive || isFinished ? "Lineups & Stats" : "Squads & Stats"}
                                  </span>
                                </button>
                                {ev.canBet && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedEventIds((prev) => ({
                                        ...prev,
                                        [ev.id]: !prev[ev.id],
                                      }))
                                    }
                                    className="cursor-pointer text-[11px] font-bold text-emerald-300/90 hover:text-emerald-200"
                                  >
                                    {expanded
                                      ? `▲ ${t.sports.lessMarkets}`
                                      : `▼ ${t.sports.moreMarkets} (+13)`}
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>

                          {/* Expandable Secondary Markets: Double Chance, O/U 2.5, BTTS */}
                          {expanded && ev.canBet && (
                            <div className="mt-3 grid grid-cols-1 gap-2.5 rounded-2xl border border-white/[0.06] bg-slate-950/60 p-3 sm:grid-cols-3">
                              {/* Double Chance */}
                              <div>
                                <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                  {t.sports.doubleChance}
                                </div>
                                <div className="grid grid-cols-3 gap-1.5">
                                  {(
                                    [
                                      {
                                        sel: "1x" as const,
                                        lbl: "1X",
                                        price: odds.doubleChance.homeDraw,
                                      },
                                      {
                                        sel: "x2" as const,
                                        lbl: "X2",
                                        price: odds.doubleChance.drawAway,
                                      },
                                      {
                                        sel: "12" as const,
                                        lbl: "12",
                                        price: odds.doubleChance.homeAway,
                                      },
                                    ] as const
                                  ).map((btn) => {
                                    const picked = isPickSelected(ev.id, "double_chance", btn.sel);
                                    return (
                                      <button
                                        key={btn.sel}
                                        type="button"
                                        onClick={() =>
                                          togglePick(ev, "double_chance", btn.sel, btn.price)
                                        }
                                        className={`flex cursor-pointer flex-col items-center rounded-lg border py-1.5 transition ${
                                          picked
                                            ? "border-emerald-300 bg-emerald-500 text-slate-950"
                                            : "border-white/[0.08] bg-slate-900 text-white hover:border-emerald-400/50"
                                        }`}
                                      >
                                        <span className="text-[9px] font-bold opacity-75">
                                          {btn.lbl}
                                        </span>
                                        <span className="font-mono text-xs font-black">
                                          {btn.price.toFixed(2)}
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>

                              {/* Total Goals Over/Under 2.5 */}
                              <div>
                                <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                  {t.sports.totalGoals}
                                </div>
                                <div className="grid grid-cols-2 gap-1.5">
                                  {(
                                    [
                                      {
                                        sel: "over_2.5" as const,
                                        lbl: t.sports.over25,
                                        price: odds.totals.over,
                                      },
                                      {
                                        sel: "under_2.5" as const,
                                        lbl: t.sports.under25,
                                        price: odds.totals.under,
                                      },
                                    ] as const
                                  ).map((btn) => {
                                    const picked = isPickSelected(ev.id, "totals", btn.sel);
                                    return (
                                      <button
                                        key={btn.sel}
                                        type="button"
                                        onClick={() => togglePick(ev, "totals", btn.sel, btn.price)}
                                        className={`flex cursor-pointer flex-col items-center rounded-lg border py-1.5 transition ${
                                          picked
                                            ? "border-emerald-300 bg-emerald-500 text-slate-950"
                                            : "border-white/[0.08] bg-slate-900 text-white hover:border-emerald-400/50"
                                        }`}
                                      >
                                        <span className="text-[9px] font-bold opacity-75">
                                          {btn.lbl}
                                        </span>
                                        <span className="font-mono text-xs font-black">
                                          {btn.price.toFixed(2)}
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>

                              {/* Both Teams To Score */}
                              <div>
                                <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                  {t.sports.btts}
                                </div>
                                <div className="grid grid-cols-2 gap-1.5">
                                  {(
                                    [
                                      {
                                        sel: "yes" as const,
                                        lbl: t.sports.yes,
                                        price: odds.btts.yes,
                                      },
                                      { sel: "no" as const, lbl: t.sports.no, price: odds.btts.no },
                                    ] as const
                                  ).map((btn) => {
                                    const picked = isPickSelected(ev.id, "btts", btn.sel);
                                    return (
                                      <button
                                        key={btn.sel}
                                        type="button"
                                        onClick={() => togglePick(ev, "btts", btn.sel, btn.price)}
                                        className={`flex cursor-pointer flex-col items-center rounded-lg border py-1.5 transition ${
                                          picked
                                            ? "border-emerald-300 bg-emerald-500 text-slate-950"
                                            : "border-white/[0.08] bg-slate-900 text-white hover:border-emerald-400/50"
                                        }`}
                                      >
                                        <span className="text-[9px] font-bold opacity-75">
                                          {btn.lbl}
                                        </span>
                                        <span className="font-mono text-xs font-black">
                                          {btn.price.toFixed(2)}
                                        </span>
                                      </button>
                                    );
                                  })}
                                </div>
                              </div>

                              {/* Draw No Bet (DNB) */}
                              {odds.dnb && (
                                <div>
                                  <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                    Draw No Bet
                                  </div>
                                  <div className="grid grid-cols-2 gap-1.5">
                                    {(
                                      [
                                        {
                                          sel: "dnb_home" as const,
                                          lbl: "DNB 1",
                                          price: odds.dnb.home,
                                        },
                                        {
                                          sel: "dnb_away" as const,
                                          lbl: "DNB 2",
                                          price: odds.dnb.away,
                                        },
                                      ] as const
                                    ).map((btn) => {
                                      const picked = isPickSelected(ev.id, "dnb", btn.sel);
                                      return (
                                        <button
                                          key={btn.sel}
                                          type="button"
                                          onClick={() => togglePick(ev, "dnb", btn.sel, btn.price)}
                                          className={`flex cursor-pointer flex-col items-center rounded-lg border py-1.5 transition ${
                                            picked
                                              ? "border-emerald-300 bg-emerald-500 text-slate-950"
                                              : "border-white/[0.08] bg-slate-900 text-white hover:border-emerald-400/50"
                                          }`}
                                        >
                                          <span className="text-[9px] font-bold opacity-75">
                                            {btn.lbl}
                                          </span>
                                          <span className="font-mono text-xs font-black">
                                            {btn.price.toFixed(2)}
                                          </span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}

                              {/* Alt Goals: O/U 1.5 */}
                              {odds.totalsAlt && (
                                <div>
                                  <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                    Total Goals 1.5
                                  </div>
                                  <div className="grid grid-cols-2 gap-1.5">
                                    {(
                                      [
                                        {
                                          sel: "over_1.5" as const,
                                          lbl: "O 1.5",
                                          price: odds.totalsAlt.over15,
                                        },
                                        {
                                          sel: "under_1.5" as const,
                                          lbl: "U 1.5",
                                          price: odds.totalsAlt.under15,
                                        },
                                      ] as const
                                    ).map((btn) => {
                                      const picked = isPickSelected(ev.id, "totals", btn.sel);
                                      return (
                                        <button
                                          key={btn.sel}
                                          type="button"
                                          onClick={() =>
                                            togglePick(ev, "totals", btn.sel, btn.price)
                                          }
                                          className={`flex cursor-pointer flex-col items-center rounded-lg border py-1.5 transition ${
                                            picked
                                              ? "border-emerald-300 bg-emerald-500 text-slate-950"
                                              : "border-white/[0.08] bg-slate-900 text-white hover:border-emerald-400/50"
                                          }`}
                                        >
                                          <span className="text-[9px] font-bold opacity-75">
                                            {btn.lbl}
                                          </span>
                                          <span className="font-mono text-xs font-black">
                                            {btn.price.toFixed(2)}
                                          </span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}

                              {/* Alt Goals: O/U 3.5 */}
                              {odds.totalsAlt && (
                                <div>
                                  <div className="mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                                    Total Goals 3.5
                                  </div>
                                  <div className="grid grid-cols-2 gap-1.5">
                                    {(
                                      [
                                        {
                                          sel: "over_3.5" as const,
                                          lbl: "O 3.5",
                                          price: odds.totalsAlt.over35,
                                        },
                                        {
                                          sel: "under_3.5" as const,
                                          lbl: "U 3.5",
                                          price: odds.totalsAlt.under35,
                                        },
                                      ] as const
                                    ).map((btn) => {
                                      const picked = isPickSelected(ev.id, "totals", btn.sel);
                                      return (
                                        <button
                                          key={btn.sel}
                                          type="button"
                                          onClick={() =>
                                            togglePick(ev, "totals", btn.sel, btn.price)
                                          }
                                          className={`flex cursor-pointer flex-col items-center rounded-lg border py-1.5 transition ${
                                            picked
                                              ? "border-emerald-300 bg-emerald-500 text-slate-950"
                                              : "border-white/[0.08] bg-slate-900 text-white hover:border-emerald-400/50"
                                          }`}
                                        >
                                          <span className="text-[9px] font-bold opacity-75">
                                            {btn.lbl}
                                          </span>
                                          <span className="font-mono text-xs font-black">
                                            {btn.price.toFixed(2)}
                                          </span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* RIGHT COLUMN (DESKTOP STICKY BET SLIP) */}
        <aside className="sticky top-20 hidden rounded-3xl border border-emerald-500/25 bg-[#0c1324] p-4 shadow-2xl lg:block">
          {renderBetSlipBody()}
        </aside>
      </div>

      {/* MOBILE FLOATING BET SLIP BAR */}
      {slip.length > 0 && (
        <div className="fixed inset-x-3 bottom-[calc(0.75rem+env(safe-area-inset-bottom,0px))] z-40 lg:hidden">
          <button
            type="button"
            onClick={() => setMobileSlipOpen(true)}
            className="flex w-full cursor-pointer items-center justify-between rounded-2xl border border-emerald-300/60 bg-gradient-to-r from-emerald-500 to-teal-400 px-4 py-3 text-slate-950 shadow-2xl shadow-emerald-500/30"
          >
            <div className="flex items-center gap-2">
              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-slate-950 font-mono text-xs font-black text-emerald-300">
                {slip.length}
              </span>
              <span className="text-xs font-black uppercase tracking-wider">
                {t.sports.betSlip} ({slip.length === 1 ? t.sports.single : t.sports.parlay})
              </span>
            </div>
            <div className="font-mono text-sm font-black">×{totalOdds.toFixed(2)} ▲</div>
          </button>
        </div>
      )}

      {/* MOBILE BET SLIP DRAWER */}
      {mobileSlipOpen && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-slate-950/75 px-3 pt-[max(0.75rem,env(safe-area-inset-top,0px))] pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] backdrop-blur-sm lg:hidden">
          <div className="max-h-[calc(90dvh-env(safe-area-inset-top,0px)-env(safe-area-inset-bottom,0px))] w-full max-w-md overflow-y-auto rounded-3xl border border-emerald-500/40 bg-[#0c1324] p-4 shadow-2xl">
            <div className="mb-2 flex justify-end">
              <button
                type="button"
                onClick={() => setMobileSlipOpen(false)}
                className="cursor-pointer rounded-lg bg-slate-800 px-2.5 py-1 text-xs font-bold text-slate-300"
              >
                ✕
              </button>
            </div>
            {renderBetSlipBody()}
          </div>
        </div>
      )}
      {/* PRO MATCH CENTER MODAL (LINEUPS, SQUADS, STATS, TIMELINE, FORM & MARKETS) */}
      {selectedMatch && (
        <SportsMatchModal
          event={selectedMatch}
          locale={locale}
          isPickSelected={isPickSelected}
          onTogglePick={togglePick}
          onClose={() => setSelectedMatch(null)}
        />
      )}

      {/* FULL BET SLIP DETAILS MODAL */}
      <SportsBetDetailModal
        bet={selectedBetModal}
        locale={locale}
        onClose={() => setSelectedBetModal(null)}
        onFilterByUser={() => setTab("all-bets")}
      />

      {/* PREMIER LEAGUE AI PREDICTION DOSSIER MODAL */}
      {selectedAiPrediction && (
        <SportsAiPredictionModal
          prediction={selectedAiPrediction}
          onClose={() => setSelectedAiPrediction(null)}
          onRefresh={(eventId) => void handleQuickPredictPl(eventId, true)}
          refreshing={aiQueueingEventId === selectedAiPrediction.eventId}
          onAddPickToSlip={addAiPickToSlip}
        />
      )}
    </div>
  );
}
