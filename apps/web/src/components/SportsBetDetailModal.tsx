"use client";

import {
  type PublicSportsBetView,
  type SportsBetView,
  type SportsLeaderboardEntry,
  sportsApi,
} from "@/lib/apiTransport";
import { formatMoney } from "@casino/game-sdk";
import { useEffect, useState } from "react";

interface SportsBetDetailModalProps {
  readonly bet: SportsBetView | PublicSportsBetView | null;
  readonly locale: "en" | "ka";
  readonly onClose: () => void;
  readonly onFilterByUser?: (username: string) => void;
}

export function formatSportsMarketLabel(market: string, locale: "en" | "ka"): string {
  switch (market) {
    case "h2h":
      return locale === "ka" ? "შედეგი (1X2)" : "Match Result (1X2)";
    case "double_chance":
      return locale === "ka" ? "ორმაგი შანსი" : "Double Chance";
    case "totals":
      return locale === "ka" ? "ტეტალი (გოლები)" : "Total Goals";
    case "btts":
      return locale === "ka" ? "ორივე გაიტანს (BTTS)" : "Both Teams to Score";
    case "dnb":
      return locale === "ka" ? "ფრეზე დაბრუნება (DNB)" : "Draw No Bet";
    default:
      return market.toUpperCase();
  }
}

export function formatSportsPickLabel(
  market: string,
  selection: string,
  homeTeam: string,
  awayTeam: string,
  locale: "en" | "ka",
): string {
  if (market === "h2h") {
    if (selection === "home") return `1 • ${homeTeam}`;
    if (selection === "away") return `2 • ${awayTeam}`;
    return locale === "ka" ? "X • ფრე" : "X • Draw";
  }
  if (market === "double_chance") {
    if (selection === "1x") return `1X • ${homeTeam} / Draw`;
    if (selection === "x2") return `X2 • Draw / ${awayTeam}`;
    return `12 • ${homeTeam} / ${awayTeam}`;
  }
  if (market === "totals") {
    const [dir, line] = selection.split("_");
    const label =
      dir === "over" ? (locale === "ka" ? "მეტი" : "Over") : locale === "ka" ? "ნაკლები" : "Under";
    return `${label} ${line ?? "2.5"} Goals`;
  }
  if (market === "btts") {
    return selection === "yes"
      ? locale === "ka"
        ? "BTTS • კი"
        : "BTTS • Yes"
      : locale === "ka"
        ? "BTTS • არა"
        : "BTTS • No";
  }
  if (market === "dnb") {
    return selection === "dnb_home" ? `DNB • ${homeTeam}` : `DNB • ${awayTeam}`;
  }
  return selection.toUpperCase();
}

function statusPill(status: string, locale: "en" | "ka"): { label: string; cls: string } {
  if (status === "won") {
    return {
      label: locale === "ka" ? "✓ მოგებული" : "✓ WON",
      cls: "border-emerald-400/50 bg-emerald-500/20 text-emerald-300",
    };
  }
  if (status === "lost") {
    return {
      label: locale === "ka" ? "✕ წაგებული" : "✕ LOST",
      cls: "border-rose-400/50 bg-rose-500/20 text-rose-300",
    };
  }
  if (status === "void") {
    return {
      label: locale === "ka" ? "↺ გაუქმებული" : "↺ VOID",
      cls: "border-slate-500/50 bg-slate-600/25 text-slate-300",
    };
  }
  return {
    label: locale === "ka" ? "⏳ მიმდინარე" : "⏳ PENDING",
    cls: "border-amber-400/50 bg-amber-500/20 text-amber-300",
  };
}

export function SportsBetDetailModal({
  bet,
  locale,
  onClose,
  onFilterByUser,
}: SportsBetDetailModalProps) {
  const [freshBet, setFreshBet] = useState<SportsBetView | PublicSportsBetView | null>(bet);
  const [bettorStats, setBettorStats] = useState<SportsLeaderboardEntry | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  useEffect(() => {
    setFreshBet(bet);
    setBettorStats(null);
    if (!bet) return;

    let cancelled = false;
    setLoadingDetail(true);
    void sportsApi
      .getBetDetail(bet.id)
      .then((res) => {
        if (!cancelled) {
          setFreshBet(res.bet);
          setBettorStats(res.bettorStats);
        }
      })
      .catch(() => {
        // fallback to passed bet object cleanly
      })
      .finally(() => {
        if (!cancelled) setLoadingDetail(false);
      });

    return () => {
      cancelled = true;
    };
  }, [bet]);

  useEffect(() => {
    if (!bet) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [bet, onClose]);

  if (!bet || !freshBet) return null;

  const badge = statusPill(freshBet.status, locale);
  const displayUsername = freshBet.username ?? bettorStats?.username ?? "Player";
  const netProfit =
    freshBet.status === "won"
      ? freshBet.payout - freshBet.stake
      : freshBet.status === "lost"
        ? -freshBet.stake
        : 0;
  const wonLegs = freshBet.legs.filter((l) => l.status === "won").length;
  const lostLegs = freshBet.legs.filter((l) => l.status === "lost").length;

  const handleCopyShareLink = async () => {
    const origin =
      typeof window !== "undefined" && window.location?.origin
        ? window.location.origin
        : "https://rezis-games.vercel.app";
    const url = `${origin}/sports/bets?bet=${freshBet.id}`;
    try {
      await navigator.clipboard?.writeText(url);
      setCopiedLink(true);
      window.setTimeout(() => setCopiedLink(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center px-3 pt-[max(0.75rem,env(safe-area-inset-top,0px))] pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] sm:p-5">
      <button
        type="button"
        aria-label="Close bet details backdrop"
        onClick={onClose}
        className="fixed inset-0 bg-slate-950/80 backdrop-blur-sm"
      />
      <dialog
        open
        aria-label="Bet Slip Details"
        className="relative z-10 m-0 flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-3xl border border-emerald-400/35 bg-gradient-to-b from-[#0f182e] via-[#0b1223] to-[#080d1a] p-0 text-left shadow-[0_25px_70px_rgba(0,0,0,0.75)]"
      >
        {/* Modal Header */}
        <div className="flex items-start justify-between gap-3 border-b border-white/10 bg-slate-950/60 px-4 py-3.5 sm:px-6 sm:py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded-lg border px-2.5 py-0.5 font-mono text-[11px] font-black ${badge.cls}`}
              >
                {badge.label}
              </span>
              <span className="rounded-lg bg-white/10 px-2 py-0.5 text-[11px] font-black text-white">
                {freshBet.ticketType === "parlay"
                  ? locale === "ka"
                    ? `ექსპრესი (${freshBet.legsCount})`
                    : `Express Parlay (${freshBet.legsCount} legs)`
                  : locale === "ka"
                    ? "ორდინარი"
                    : "Single Ticket"}
              </span>
              <span className="font-mono text-[11px] text-slate-400">
                #{freshBet.id.slice(0, 8).toUpperCase()}
              </span>
            </div>

            <div className="mt-2 flex flex-wrap items-center gap-2">
              <span className="text-sm font-black text-white sm:text-base">
                🎟️ {displayUsername}
              </span>
              {bettorStats && (
                <span className="rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-black text-amber-200">
                  #{bettorStats.rank} Rank • {bettorStats.winRate}% Win Rate
                </span>
              )}
              {onFilterByUser && freshBet.username && (
                <button
                  type="button"
                  onClick={() => {
                    onFilterByUser(freshBet.username!);
                    onClose();
                  }}
                  className="rounded-lg border border-cyan-400/35 bg-cyan-500/10 px-2 py-0.5 text-[10px] font-bold text-cyan-200 hover:bg-cyan-500/20"
                >
                  {locale === "ka" ? "ყველა ბილეთი →" : "All bets by user →"}
                </button>
              )}
            </div>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleCopyShareLink()}
              className="rounded-xl border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-bold text-slate-200 hover:bg-white/10"
            >
              {copiedLink ? "✓ Copied" : "🔗 Share"}
            </button>
            <button
              type="button"
              onClick={onClose}
              className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/15 bg-white/5 text-sm font-black text-slate-300 hover:bg-white/15 hover:text-white"
              aria-label="Close modal"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Scrollable Content */}
        <div className="flex-1 space-y-4 overflow-y-auto p-4 sm:p-6">
          {/* Financial Summary Grid */}
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
            <div className="rounded-2xl border border-white/10 bg-slate-900/75 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-400">
                {locale === "ka" ? "ფსონი" : "Stake"}
              </div>
              <div className="mt-0.5 font-mono text-base font-black text-white">
                {formatMoney(freshBet.stake)}
              </div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-slate-900/75 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-400">
                {locale === "ka" ? "კოეფიციენტი" : "Total Odds"}
              </div>
              <div className="mt-0.5 font-mono text-base font-black text-amber-300">
                ×{freshBet.totalOdds.toFixed(2)}
              </div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-slate-900/75 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-400">
                {freshBet.status === "pending"
                  ? locale === "ka"
                    ? "პოტენციური მოგება"
                    : "Potential Payout"
                  : locale === "ka"
                    ? "გადახდილი"
                    : "Final Payout"}
              </div>
              <div className="mt-0.5 font-mono text-base font-black text-emerald-300">
                {formatMoney(
                  freshBet.status === "pending" ? freshBet.potentialPayout : freshBet.payout,
                )}
              </div>
            </div>
            <div className="rounded-2xl border border-white/10 bg-slate-900/75 p-3">
              <div className="text-[10px] font-bold uppercase text-slate-400">
                {locale === "ka" ? "წმინდა მოგება" : "Net Profit"}
              </div>
              <div
                className={`mt-0.5 font-mono text-base font-black ${
                  freshBet.status === "pending"
                    ? "text-slate-300"
                    : netProfit > 0
                      ? "text-emerald-400"
                      : netProfit < 0
                        ? "text-rose-400"
                        : "text-slate-300"
                }`}
              >
                {freshBet.status === "pending"
                  ? `+${formatMoney(freshBet.potentialPayout - freshBet.stake)} est.`
                  : `${netProfit > 0 ? "+" : ""}${formatMoney(netProfit)}`}
              </div>
            </div>
          </div>

          {/* Timestamps + Leg Tally */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/[0.07] bg-slate-950/60 px-3.5 py-2 text-[11px] text-slate-400">
            <div>
              {locale === "ka" ? "დადებულია" : "Placed"}:{" "}
              <strong className="text-slate-200">
                {new Date(freshBet.createdAt).toLocaleString()}
              </strong>
              {freshBet.settledAt && (
                <>
                  {" "}
                  • {locale === "ka" ? "დასრულდა" : "Settled"}:{" "}
                  <strong className="text-slate-200">
                    {new Date(freshBet.settledAt).toLocaleString()}
                  </strong>
                </>
              )}
            </div>
            <div className="font-mono font-bold text-slate-300">
              {wonLegs}/{freshBet.legs.length} won
              {lostLegs > 0 ? ` • ${lostLegs} lost` : ""}
            </div>
          </div>

          {/* Full Legs Breakdown */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-black uppercase tracking-wider text-emerald-300">
                ⚽ {locale === "ka" ? "ბილეთის პოზიციები" : "Ticket Selections"} (
                {freshBet.legs.length})
              </h3>
              {loadingDetail && (
                <span className="text-[10px] font-bold text-slate-400">Refreshing live score…</span>
              )}
            </div>

            {freshBet.legs.map((leg, idx) => {
              const legBadge = statusPill(leg.status, locale);
              const isLive = leg.eventStatus === "live";
              const isFinished = leg.eventStatus === "finished";
              return (
                <div
                  key={leg.id}
                  className="rounded-2xl border border-white/[0.08] bg-slate-900/80 p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-bold text-slate-400">
                      <span className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-slate-200">
                        #{idx + 1}
                      </span>
                      <span>
                        {leg.leagueFlag} {leg.leagueName}
                      </span>
                      <span>•</span>
                      <span>{new Date(leg.commenceTime).toLocaleString()}</span>
                    </div>
                    <span
                      className={`rounded-md border px-2 py-0.5 font-mono text-[10px] font-black ${legBadge.cls}`}
                    >
                      {legBadge.label}
                    </span>
                  </div>

                  {/* Teams & Live/Final Score */}
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-3">
                    <div className="flex min-w-0 flex-1 items-center gap-2 text-sm font-black text-white">
                      {leg.homeCrest && (
                        <img
                          src={leg.homeCrest}
                          alt={leg.homeTeam}
                          className="h-5 w-5 shrink-0 object-contain"
                        />
                      )}
                      <span className="truncate">{leg.homeTeam}</span>
                      <span className="text-xs font-bold text-slate-500">vs</span>
                      {leg.awayCrest && (
                        <img
                          src={leg.awayCrest}
                          alt={leg.awayTeam}
                          className="h-5 w-5 shrink-0 object-contain"
                        />
                      )}
                      <span className="truncate">{leg.awayTeam}</span>
                    </div>

                    {leg.homeScore !== null && leg.awayScore !== null ? (
                      <div className="flex items-center gap-1.5">
                        {isLive && (
                          <span className="inline-flex items-center gap-1 rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-black text-rose-300">
                            <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-400" />
                            {leg.liveClock ?? "LIVE"}
                          </span>
                        )}
                        {isFinished && (
                          <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-slate-300">
                            FT
                          </span>
                        )}
                        <span className="rounded-lg bg-slate-950 px-2.5 py-1 font-mono text-xs font-black text-emerald-300">
                          {leg.homeScore} – {leg.awayScore}
                        </span>
                        {leg.halfTimeHome !== null &&
                          leg.halfTimeHome !== undefined &&
                          leg.halfTimeAway !== null &&
                          leg.halfTimeAway !== undefined && (
                            <span className="font-mono text-[10px] text-slate-400">
                              (HT {leg.halfTimeHome}–{leg.halfTimeAway})
                            </span>
                          )}
                      </div>
                    ) : (
                      <span className="rounded bg-white/5 px-2 py-0.5 text-[10px] font-bold uppercase text-slate-400">
                        {leg.eventStatus}
                      </span>
                    )}
                  </div>

                  {/* Market, Pick & Leg Odds */}
                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-950/70 px-3 py-2">
                    <div>
                      <div className="text-[10px] font-bold uppercase text-slate-400">
                        {formatSportsMarketLabel(leg.market, locale)}
                      </div>
                      <div className="text-xs font-black text-emerald-300">
                        {formatSportsPickLabel(
                          leg.market,
                          leg.selection,
                          leg.homeTeam,
                          leg.awayTeam,
                          locale,
                        )}
                      </div>
                    </div>
                    <div className="rounded-lg border border-amber-400/35 bg-amber-500/15 px-2.5 py-1 font-mono text-xs font-black text-amber-300">
                      ×{leg.odds.toFixed(2)}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </dialog>
    </div>
  );
}
