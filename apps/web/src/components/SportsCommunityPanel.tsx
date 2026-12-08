"use client";

import { useCasino } from "@/components/CasinoProvider";
import { SportsBetDetailModal, formatSportsPickLabel } from "@/components/SportsBetDetailModal";
import {
  type PublicSportsBetView,
  type SportsLeaderboardEntry,
  type SportsLeaderboardResponse,
  type SportsPublicBetsResponse,
  sportsApi,
} from "@/lib/apiTransport";
import { formatMoney } from "@casino/game-sdk";
import { useCallback, useEffect, useState } from "react";

interface SportsCommunityPanelProps {
  readonly view: "all-bets" | "leaderboard";
  readonly locale: "en" | "ka";
  readonly initialUsername?: string;
  readonly initialBetId?: string;
  readonly onSwitchView?: (next: "all-bets" | "leaderboard") => void;
}

function buildPageNumbers(
  current: number,
  total: number,
): (number | "ellipsis-left" | "ellipsis-right")[] {
  if (total <= 7) {
    return Array.from({ length: total }, (_, i) => i + 1);
  }
  const pages: (number | "ellipsis-left" | "ellipsis-right")[] = [1];
  if (current > 3) pages.push("ellipsis-left");
  const start = Math.max(2, current - 1);
  const end = Math.min(total - 1, current + 1);
  for (let p = start; p <= end; p++) pages.push(p);
  if (current < total - 2) pages.push("ellipsis-right");
  pages.push(total);
  return pages;
}

function PaginationBar({
  page,
  totalPages,
  totalItems,
  pageSize,
  onPageChange,
  locale,
}: {
  readonly page: number;
  readonly totalPages: number;
  readonly totalItems: number;
  readonly pageSize: number;
  readonly onPageChange: (next: number) => void;
  readonly locale: "en" | "ka";
}) {
  if (totalItems === 0) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(totalItems, page * pageSize);
  const nums = buildPageNumbers(page, totalPages);

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/[0.07] bg-[#0c1324] px-3.5 py-2.5 text-xs">
      <div className="font-mono text-[11px] text-slate-400">
        {locale === "ka"
          ? `ნაჩვენებია ${from}–${to} (${totalItems}-დან)`
          : `Showing ${from}–${to} of ${totalItems}`}
      </div>
      <div className="flex items-center gap-1">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
          className="cursor-pointer rounded-lg border border-white/10 bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
        >
          ← {locale === "ka" ? "წინა" : "Prev"}
        </button>
        {nums.map((n) =>
          typeof n !== "number" ? (
            <span key={n} className="px-1.5 text-slate-500">
              …
            </span>
          ) : (
            <button
              key={`pg-${n}`}
              type="button"
              onClick={() => onPageChange(n)}
              className={`min-w-[30px] cursor-pointer rounded-lg px-2 py-1 font-mono text-[11px] font-black transition ${
                n === page
                  ? "bg-emerald-500 text-slate-950 shadow-sm"
                  : "border border-white/10 bg-slate-900 text-slate-300 hover:bg-slate-800"
              }`}
            >
              {n}
            </button>
          ),
        )}
        <button
          type="button"
          disabled={page >= totalPages}
          onClick={() => onPageChange(page + 1)}
          className="cursor-pointer rounded-lg border border-white/10 bg-slate-900 px-2.5 py-1 text-[11px] font-bold text-slate-200 hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-40"
        >
          {locale === "ka" ? "შემდეგი" : "Next"} →
        </button>
      </div>
    </div>
  );
}

export function SportsCommunityPanel({
  view,
  locale,
  initialUsername = "",
  initialBetId,
  onSwitchView,
}: SportsCommunityPanelProps) {
  const { user } = useCasino();

  // All-Users Bets state
  const [betsData, setBetsData] = useState<SportsPublicBetsResponse | null>(null);
  const [betsLoading, setBetsLoading] = useState(false);
  const [betsPage, setBetsPage] = useState(1);
  const [statusFilter, setStatusFilter] = useState<"all" | "pending" | "won" | "lost" | "void">(
    "all",
  );
  const [sortBets, setSortBets] = useState<"newest" | "payout" | "odds" | "stake">("newest");
  const [usernameFilter, setUsernameFilter] = useState(initialUsername);
  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");

  // Leaderboard state
  const [lbData, setLbData] = useState<SportsLeaderboardResponse | null>(null);
  const [lbLoading, setLbLoading] = useState(false);
  const [lbPage, setLbPage] = useState(1);
  const [lbSort, setLbSort] = useState<"profit" | "won" | "winRate" | "biggestHit" | "volume">(
    "profit",
  );

  // Full Bet Details Modal state
  const [selectedBet, setSelectedBet] = useState<PublicSportsBetView | null>(null);

  useEffect(() => {
    const t = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setBetsPage(1);
    }, 280);
    return () => window.clearTimeout(t);
  }, [searchInput]);

  // Open direct deep-linked bet modal (?bet=<uuid>)
  useEffect(() => {
    if (!initialBetId) return;
    void sportsApi
      .getBetDetail(initialBetId)
      .then((res) => setSelectedBet(res.bet))
      .catch(() => {});
  }, [initialBetId]);

  const fetchPublicBets = useCallback(async () => {
    setBetsLoading(true);
    try {
      const res = await sportsApi.listPublicBets({
        page: betsPage,
        pageSize: 10,
        status: statusFilter,
        username: usernameFilter || undefined,
        search: debouncedSearch || undefined,
        sort: sortBets,
      });
      setBetsData(res);
    } catch {
      // ignore transient errors
    } finally {
      setBetsLoading(false);
    }
  }, [betsPage, statusFilter, usernameFilter, debouncedSearch, sortBets]);

  const fetchLeaderboard = useCallback(async () => {
    setLbLoading(true);
    try {
      const res = await sportsApi.leaderboard({
        page: lbPage,
        pageSize: 10,
        sort: lbSort,
      });
      setLbData(res);
    } catch {
      // ignore transient errors
    } finally {
      setLbLoading(false);
    }
  }, [lbPage, lbSort]);

  useEffect(() => {
    if (view === "all-bets") {
      void fetchPublicBets();
    } else {
      void fetchLeaderboard();
    }
  }, [view, fetchPublicBets, fetchLeaderboard]);

  const handleFilterUser = (uname: string) => {
    setUsernameFilter(uname);
    setBetsPage(1);
    if (view !== "all-bets") {
      onSwitchView?.("all-bets");
    }
  };

  return (
    <div className="space-y-4">
      {view === "all-bets" ? (
        <>
          {/* Global Community Summary Strip */}
          {betsData && (
            <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              <div className="rounded-2xl border border-white/[0.07] bg-[#0c1324] p-3">
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  {locale === "ka" ? "სულ ბილეთები" : "Total Slips"}
                </div>
                <div className="mt-0.5 font-mono text-lg font-black text-white">
                  {betsData.summary.totalBets}
                </div>
              </div>
              <div className="rounded-2xl border border-white/[0.07] bg-[#0c1324] p-3">
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  {locale === "ka" ? "აქტიური" : "Live Open"}
                </div>
                <div className="mt-0.5 font-mono text-lg font-black text-amber-300">
                  {betsData.summary.pendingBets}
                </div>
              </div>
              <div className="rounded-2xl border border-white/[0.07] bg-[#0c1324] p-3">
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  {locale === "ka" ? "მოგებული" : "Winning Slips"}
                </div>
                <div className="mt-0.5 font-mono text-lg font-black text-emerald-400">
                  {betsData.summary.wonBets}
                </div>
              </div>
              <div className="rounded-2xl border border-white/[0.07] bg-[#0c1324] p-3">
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  {locale === "ka" ? "გაცემული მოგება" : "Total Paid Out"}
                </div>
                <div className="mt-0.5 font-mono text-lg font-black text-emerald-300">
                  {formatMoney(betsData.summary.totalPaidOut)}
                </div>
              </div>
            </div>
          )}

          {/* Filters & Search Bar */}
          <div className="space-y-2.5 rounded-2xl border border-white/[0.07] bg-[#0c1324] p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: "all", label: locale === "ka" ? "ყველა" : "All" },
                    { id: "pending", label: locale === "ka" ? "⏳ აქტიური" : "⏳ Pending" },
                    { id: "won", label: locale === "ka" ? "✓ მოგებული" : "✓ Won" },
                    { id: "lost", label: locale === "ka" ? "✕ წაგებული" : "✕ Lost" },
                    { id: "void", label: locale === "ka" ? "↺ გაუქმებული" : "↺ Void" },
                  ] as const
                ).map((st) => (
                  <button
                    key={st.id}
                    type="button"
                    onClick={() => {
                      setStatusFilter(st.id);
                      setBetsPage(1);
                    }}
                    className={`cursor-pointer rounded-xl px-2.5 py-1.5 text-[11px] font-black transition ${
                      statusFilter === st.id
                        ? "bg-emerald-500 text-slate-950"
                        : "bg-slate-900 text-slate-300 hover:bg-slate-800"
                    }`}
                  >
                    {st.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {user && (
                  <button
                    type="button"
                    onClick={() => {
                      setUsernameFilter((cur) => (cur === user.username ? "" : user.username));
                      setBetsPage(1);
                    }}
                    className={`cursor-pointer rounded-xl border px-2.5 py-1.5 text-[11px] font-black transition ${
                      usernameFilter === user.username
                        ? "border-cyan-400 bg-cyan-500/20 text-cyan-200"
                        : "border-white/10 bg-slate-900 text-slate-300 hover:bg-slate-800"
                    }`}
                  >
                    {locale === "ka" ? "👤 მხოლოდ ჩემი" : "👤 Only My Bets"}
                  </button>
                )}
                <select
                  aria-label="Sort bets"
                  value={sortBets}
                  onChange={(e) => {
                    setSortBets(e.target.value as "newest" | "payout" | "odds" | "stake");
                    setBetsPage(1);
                  }}
                  className="rounded-xl border border-white/10 bg-slate-900 px-2.5 py-1.5 text-[11px] font-bold text-slate-200"
                >
                  <option value="newest">{locale === "ka" ? "უახლესი" : "Sort: Newest"}</option>
                  <option value="payout">
                    {locale === "ka" ? "დიდი მოგება" : "Sort: Highest Payout"}
                  </option>
                  <option value="odds">
                    {locale === "ka" ? "მაღალი კოეფიციენტი" : "Sort: Highest Odds"}
                  </option>
                  <option value="stake">
                    {locale === "ka" ? "დიდი ფსონი" : "Sort: Highest Stake"}
                  </option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                value={searchInput}
                onChange={(e) => setSearchInput(e.target.value)}
                placeholder={
                  locale === "ka"
                    ? "მოძებნე მოთამაშე ან გუნდი..."
                    : "Search bettor username, team, or league…"
                }
                className="min-w-[200px] flex-1 rounded-xl border border-white/10 bg-slate-950 px-3 py-2 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400/60 focus:outline-none"
              />
              {usernameFilter && (
                <button
                  type="button"
                  onClick={() => {
                    setUsernameFilter("");
                    setBetsPage(1);
                  }}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-xl border border-cyan-400/40 bg-cyan-500/15 px-3 py-2 text-xs font-black text-cyan-200 hover:bg-cyan-500/25"
                >
                  <span>👤 {usernameFilter}</span>
                  <span>✕</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void fetchPublicBets()}
                className="cursor-pointer rounded-xl border border-white/10 bg-slate-900 px-3 py-2 text-xs font-bold text-slate-300 hover:bg-slate-800"
              >
                ↻
              </button>
            </div>
          </div>

          {/* Bets List */}
          {betsLoading && !betsData ? (
            <div className="rounded-3xl border border-white/[0.07] bg-[#0c1324] p-10 text-center text-xs font-bold text-slate-400">
              Loading community bets…
            </div>
          ) : !betsData || betsData.bets.length === 0 ? (
            <div className="rounded-3xl border border-white/[0.07] bg-[#0c1324] p-10 text-center">
              <div className="text-3xl">🎟️</div>
              <h3 className="mt-2 text-sm font-black text-white">
                {locale === "ka" ? "ბილეთები ვერ მოიძებნა" : "No betting slips found"}
              </h3>
              <p className="mt-1 text-xs text-slate-400">
                {locale === "ka"
                  ? "შეცვალე ფილტრი ან დადე პირველი ფსონი!"
                  : "Try clearing a filter or place a football bet to appear live here!"}
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {betsData.bets.map((bet) => {
                const statusBadge =
                  bet.status === "won"
                    ? {
                        label: locale === "ka" ? "✓ მოგებული" : "✓ WON",
                        cls: "border-emerald-400/40 bg-emerald-500/20 text-emerald-300",
                      }
                    : bet.status === "lost"
                      ? {
                          label: locale === "ka" ? "✕ წაგებული" : "✕ LOST",
                          cls: "border-rose-400/40 bg-rose-500/20 text-rose-300",
                        }
                      : bet.status === "void"
                        ? {
                            label: locale === "ka" ? "↺ გაუქმებული" : "↺ VOID",
                            cls: "border-slate-500/40 bg-slate-600/25 text-slate-300",
                          }
                        : {
                            label: locale === "ka" ? "⏳ მიმდინარე" : "⏳ PENDING",
                            cls: "border-amber-400/40 bg-amber-500/20 text-amber-300",
                          };

                const previewLegs = bet.legs.slice(0, 2);
                const hiddenLegs = Math.max(0, bet.legs.length - previewLegs.length);
                const isMine = user?.id === bet.userId;

                return (
                  <div
                    key={bet.id}
                    className={`rounded-2xl border bg-[#0c1324] p-3.5 shadow-lg transition hover:border-emerald-400/45 sm:p-4 ${
                      isMine ? "border-cyan-400/35" : "border-white/[0.08]"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] pb-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-lg border px-2 py-0.5 font-mono text-[10px] font-black ${statusBadge.cls}`}
                        >
                          {statusBadge.label}
                        </span>
                        <button
                          type="button"
                          onClick={() => handleFilterUser(bet.username)}
                          className="inline-flex cursor-pointer items-center gap-1.5 text-xs font-black text-white hover:text-cyan-300"
                        >
                          <span
                            className={`h-2 w-2 rounded-full ${
                              bet.online ? "bg-emerald-400" : "bg-slate-600"
                            }`}
                          />
                          <span>{bet.username}</span>
                          {isMine && (
                            <span className="rounded bg-cyan-500/20 px-1.5 py-0.5 text-[9px] text-cyan-200">
                              YOU
                            </span>
                          )}
                        </button>
                        <span className="rounded bg-white/5 px-1.5 py-0.5 text-[10px] font-bold text-slate-300">
                          {bet.ticketType === "parlay" ? `Parlay (${bet.legsCount})` : "Single"}
                        </span>
                        <span className="font-mono text-[10px] text-slate-500">
                          {new Date(bet.createdAt).toLocaleString()}
                        </span>
                      </div>

                      <div className="flex items-center gap-2">
                        <span className="font-mono text-xs font-black text-amber-300">
                          ×{bet.totalOdds.toFixed(2)}
                        </span>
                        <button
                          type="button"
                          onClick={() => setSelectedBet(bet)}
                          className="cursor-pointer rounded-lg border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-black text-emerald-200 hover:bg-emerald-500/25"
                        >
                          {locale === "ka" ? "დეტალები →" : "Full Details →"}
                        </button>
                      </div>
                    </div>

                    {/* Preview Legs */}
                    <div className="mt-2.5 space-y-1.5">
                      {previewLegs.map((leg) => (
                        <div
                          key={leg.id}
                          className="flex items-center justify-between gap-2 rounded-xl bg-slate-900/75 px-3 py-1.5 text-xs"
                        >
                          <div className="min-w-0">
                            <div className="truncate font-bold text-white">
                              {leg.leagueFlag} {leg.homeTeam} vs {leg.awayTeam}
                              {leg.homeScore !== null && leg.awayScore !== null && (
                                <span className="ml-1.5 rounded bg-slate-800 px-1.5 py-0.5 font-mono text-[10px] text-emerald-300">
                                  {leg.homeScore}–{leg.awayScore}
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] font-semibold text-emerald-300">
                              {formatSportsPickLabel(
                                leg.market,
                                leg.selection,
                                leg.homeTeam,
                                leg.awayTeam,
                                locale,
                              )}
                            </div>
                          </div>
                          <span className="shrink-0 font-mono text-[11px] font-black text-amber-300">
                            ×{leg.odds.toFixed(2)}
                          </span>
                        </div>
                      ))}
                      {hiddenLegs > 0 && (
                        <button
                          type="button"
                          onClick={() => setSelectedBet(bet)}
                          className="w-full cursor-pointer rounded-lg bg-white/5 py-1 text-center text-[11px] font-bold text-cyan-300 hover:bg-white/10"
                        >
                          +{hiddenLegs} more leg{hiddenLegs > 1 ? "s" : ""} — tap to view full
                          ticket
                        </button>
                      )}
                    </div>

                    {/* Stake / Payout Footer */}
                    <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-2.5 text-xs">
                      <div className="text-slate-400">
                        {locale === "ka" ? "ფსონი" : "Stake"}:{" "}
                        <strong className="font-mono text-white">{formatMoney(bet.stake)}</strong>
                      </div>
                      <div className="text-slate-400">
                        {bet.status === "pending"
                          ? locale === "ka"
                            ? "პოტენციური"
                            : "To Win"
                          : locale === "ka"
                            ? "გადახდილი"
                            : "Payout"}
                        :{" "}
                        <strong
                          className={`font-mono ${
                            bet.status === "won"
                              ? "text-emerald-300"
                              : bet.status === "lost"
                                ? "text-rose-400"
                                : "text-amber-300"
                          }`}
                        >
                          {formatMoney(bet.status === "pending" ? bet.potentialPayout : bet.payout)}
                        </strong>
                      </div>
                    </div>
                  </div>
                );
              })}

              <PaginationBar
                page={betsData.pagination.page}
                totalPages={betsData.pagination.totalPages}
                totalItems={betsData.pagination.totalItems}
                pageSize={betsData.pagination.pageSize}
                onPageChange={(next) => setBetsPage(next)}
                locale={locale}
              />
            </div>
          )}
        </>
      ) : (
        /* ── TOP BETTORS LEADERBOARD (PAGINATED) ────────────────────────── */
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/[0.07] bg-[#0c1324] p-3">
            <div>
              <h2 className="text-sm font-black text-white sm:text-base">
                🏆{" "}
                {locale === "ka"
                  ? "საუკეთესო ბეთერების რეიტინგი"
                  : "Top Football Bettors Leaderboard"}
              </h2>
              <p className="text-[11px] text-slate-400">
                {locale === "ka"
                  ? "დააკლიკე მოთამაშეს მისი ყველა ბილეთის სანახავად"
                  : "Click any bettor to inspect all of their tickets"}
              </p>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "profit", label: locale === "ka" ? "💰 წმინდა მოგება" : "💰 Net Profit" },
                  { id: "won", label: locale === "ka" ? "✓ მოგებული" : "✓ Most Wins" },
                  { id: "winRate", label: locale === "ka" ? "🎯 Win Rate" : "🎯 Win Rate" },
                  { id: "biggestHit", label: locale === "ka" ? "🔥 დიდი კუში" : "🔥 Biggest Hit" },
                  { id: "volume", label: locale === "ka" ? "📊 ბრუნვა" : "📊 Volume" },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setLbSort(s.id);
                    setLbPage(1);
                  }}
                  className={`cursor-pointer rounded-xl px-2.5 py-1.5 text-[11px] font-black transition ${
                    lbSort === s.id
                      ? "bg-amber-400 text-slate-950"
                      : "bg-slate-900 text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {lbLoading && !lbData ? (
            <div className="rounded-3xl border border-white/[0.07] bg-[#0c1324] p-10 text-center text-xs font-bold text-slate-400">
              Loading leaderboard…
            </div>
          ) : !lbData || lbData.leaderboard.length === 0 ? (
            <div className="rounded-3xl border border-white/[0.07] bg-[#0c1324] p-10 text-center text-xs text-slate-400">
              {locale === "ka"
                ? "ჯერ ფსონები არ დადებულა — გახდი #1!"
                : "No sportsbook bettors ranked yet — place the first football bet to claim #1!"}
            </div>
          ) : (
            <>
              <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-[#0c1324]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-white/10 bg-slate-950/60 text-[10px] uppercase text-slate-400">
                    <tr>
                      <th className="px-3 py-2.5">#</th>
                      <th className="px-3 py-2.5">{locale === "ka" ? "მოთამაშე" : "Bettor"}</th>
                      <th className="px-3 py-2.5">{locale === "ka" ? "შედეგი" : "W–L–P"}</th>
                      <th className="px-3 py-2.5">Win %</th>
                      <th className="px-3 py-2.5">ROI</th>
                      <th className="px-3 py-2.5">{locale === "ka" ? "მაქს. კუში" : "Best Hit"}</th>
                      <th className="px-3 py-2.5 text-right">
                        {locale === "ka" ? "წმინდა მოგება" : "Net Profit"}
                      </th>
                      <th className="px-3 py-2.5 text-right">
                        {locale === "ka" ? "ბილეთები" : "Slips"}
                      </th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/[0.06]">
                    {lbData.leaderboard.map((row: SportsLeaderboardEntry) => {
                      const isMe = user?.id === row.userId;
                      return (
                        <tr
                          key={row.userId}
                          className={`transition hover:bg-white/[0.03] ${
                            isMe ? "bg-emerald-500/10" : ""
                          }`}
                        >
                          <td className="px-3 py-3 font-mono font-black text-amber-300">
                            {row.rank === 1
                              ? "🥇"
                              : row.rank === 2
                                ? "🥈"
                                : row.rank === 3
                                  ? "🥉"
                                  : `#${row.rank}`}
                          </td>
                          <td className="px-3 py-3">
                            <button
                              type="button"
                              onClick={() => handleFilterUser(row.username)}
                              className="inline-flex cursor-pointer items-center gap-1.5 font-black text-white hover:text-emerald-300"
                            >
                              <span
                                className={`h-2 w-2 rounded-full ${
                                  row.online ? "bg-emerald-400" : "bg-slate-600"
                                }`}
                              />
                              <span>{row.username}</span>
                              {row.currentStreak >= 2 && (
                                <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[9px] text-amber-300">
                                  🔥{row.currentStreak}
                                </span>
                              )}
                            </button>
                          </td>
                          <td className="px-3 py-3 font-mono text-slate-300">
                            <span className="text-emerald-300">{row.wonBets}</span>–
                            <span className="text-rose-300">{row.lostBets}</span>–
                            <span className="text-amber-300">{row.pendingBets}</span>
                          </td>
                          <td className="px-3 py-3 font-mono font-bold text-cyan-300">
                            {row.winRate}%
                          </td>
                          <td
                            className={`px-3 py-3 font-mono font-bold ${
                              row.roi > 0
                                ? "text-emerald-300"
                                : row.roi < 0
                                  ? "text-rose-300"
                                  : "text-slate-400"
                            }`}
                          >
                            {row.roi > 0 ? `+${row.roi}%` : `${row.roi}%`}
                          </td>
                          <td className="px-3 py-3 font-mono text-amber-200">
                            {row.biggestWin > 0 ? (
                              <span>
                                {formatMoney(row.biggestWin)}{" "}
                                <span className="text-[10px] text-slate-400">
                                  (×{row.bestOddsHit.toFixed(2)})
                                </span>
                              </span>
                            ) : (
                              "—"
                            )}
                          </td>
                          <td
                            className={`px-3 py-3 text-right font-mono font-black ${
                              row.netProfit > 0
                                ? "text-emerald-400"
                                : row.netProfit < 0
                                  ? "text-rose-400"
                                  : "text-slate-300"
                            }`}
                          >
                            {row.netProfit > 0 ? "+" : ""}
                            {formatMoney(row.netProfit)}
                          </td>
                          <td className="px-3 py-3 text-right">
                            <button
                              type="button"
                              onClick={() => handleFilterUser(row.username)}
                              className="cursor-pointer rounded-lg border border-cyan-400/35 bg-cyan-500/10 px-2 py-1 text-[10px] font-black text-cyan-200 hover:bg-cyan-500/20"
                            >
                              {row.totalBets} →
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <PaginationBar
                page={lbData.pagination.page}
                totalPages={lbData.pagination.totalPages}
                totalItems={lbData.pagination.totalItems}
                pageSize={lbData.pagination.pageSize}
                onPageChange={(next) => setLbPage(next)}
                locale={locale}
              />
            </>
          )}
        </div>
      )}

      {/* Full Bet Slip Details Modal */}
      <SportsBetDetailModal
        bet={selectedBet}
        locale={locale}
        onClose={() => setSelectedBet(null)}
        onFilterByUser={handleFilterUser}
      />
    </div>
  );
}
