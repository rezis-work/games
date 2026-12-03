"use client";

import { CASINO_CATALOG, type CatalogGame } from "@/lib/catalog";
import { translateSoloUiText, useI18n } from "@/lib/i18n";
import { type GameCategory, type RoundOutcome, formatMoney } from "@casino/game-sdk";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useCasino } from "./CasinoProvider";
import { GameIcon } from "./GameIcon";
import { GameNavigatorBar } from "./GameNavigatorBar";
import { LiveBetsTable } from "./LiveBetsTable";
import { FullscreenButton, useFullscreenMode } from "./useFullscreenMode";

const LoadingStage = () => (
  <div className="flex h-[460px] w-full flex-col items-center justify-center gap-3 rounded-3xl border border-slate-800/90 bg-[#0b1222] font-mono text-xs text-slate-400">
    <div className="h-8 w-8 animate-spin rounded-full border-2 border-emerald-400/30 border-t-emerald-400" />
    <span>Loading Game...</span>
  </div>
);

const DicePanel = dynamic(() => import("./games/DicePanel").then((m) => m.DicePanel), {
  ssr: false,
  loading: LoadingStage,
});
const LimboPanel = dynamic(() => import("./games/LimboPanel").then((m) => m.LimboPanel), {
  ssr: false,
  loading: LoadingStage,
});
const SlidePanel = dynamic(() => import("./games/SlidePanel").then((m) => m.SlidePanel), {
  ssr: false,
  loading: LoadingStage,
});
const ScratchCardPanel = dynamic(
  () => import("./games/ScratchCardPanel").then((m) => m.ScratchCardPanel),
  { ssr: false, loading: LoadingStage },
);
const DragonTowerPanel = dynamic(
  () => import("./games/DragonTowerPanel").then((m) => m.DragonTowerPanel),
  { ssr: false, loading: LoadingStage },
);
const CoinFlipPanel = dynamic(() => import("./games/CoinFlipPanel").then((m) => m.CoinFlipPanel), {
  ssr: false,
  loading: LoadingStage,
});
const MinesPanel = dynamic(() => import("./games/MinesPanel").then((m) => m.MinesPanel), {
  ssr: false,
  loading: LoadingStage,
});
const CrashPanel = dynamic(() => import("./games/CrashPanel").then((m) => m.CrashPanel), {
  ssr: false,
  loading: LoadingStage,
});
const PlinkoPanel = dynamic(() => import("./games/PlinkoPanel").then((m) => m.PlinkoPanel), {
  ssr: false,
  loading: LoadingStage,
});
const WheelPanel = dynamic(() => import("./games/WheelPanel").then((m) => m.WheelPanel), {
  ssr: false,
  loading: LoadingStage,
});
const SlotsPanel = dynamic(() => import("./games/SlotsPanel").then((m) => m.SlotsPanel), {
  ssr: false,
  loading: LoadingStage,
});
const GemCascadePanel = dynamic(
  () => import("./games/GemCascadePanel").then((m) => m.GemCascadePanel),
  { ssr: false, loading: LoadingStage },
);
const Triple777Panel = dynamic(
  () => import("./games/Triple777Panel").then((m) => m.Triple777Panel),
  { ssr: false, loading: LoadingStage },
);
const KenoPanel = dynamic(() => import("./games/KenoPanel").then((m) => m.KenoPanel), {
  ssr: false,
  loading: LoadingStage,
});
const RoulettePanel = dynamic(() => import("./games/RoulettePanel").then((m) => m.RoulettePanel), {
  ssr: false,
  loading: LoadingStage,
});
const BlackjackPanel = dynamic(
  () => import("./games/BlackjackPanel").then((m) => m.BlackjackPanel),
  { ssr: false, loading: LoadingStage },
);
const BaccaratPanel = dynamic(() => import("./games/BaccaratPanel").then((m) => m.BaccaratPanel), {
  ssr: false,
  loading: LoadingStage,
});
const HiLoPanel = dynamic(() => import("./games/HiLoPanel").then((m) => m.HiLoPanel), {
  ssr: false,
  loading: LoadingStage,
});
const SicBoPanel = dynamic(() => import("./games/SicBoPanel").then((m) => m.SicBoPanel), {
  ssr: false,
  loading: LoadingStage,
});
const DragonTigerPanel = dynamic(
  () => import("./games/DragonTigerPanel").then((m) => m.DragonTigerPanel),
  { ssr: false, loading: LoadingStage },
);
const VideoPokerPanel = dynamic(
  () => import("./games/VideoPokerPanel").then((m) => m.VideoPokerPanel),
  { ssr: false, loading: LoadingStage },
);

const QUICK_PVP_LINKS = [
  { slug: "domino", href: "/domino", accent: "from-emerald-500/20 to-teal-950/60" },
  { slug: "bura", href: "/bura", accent: "from-red-500/20 to-amber-950/60" },
  { slug: "chess", href: "/chess", accent: "from-amber-500/20 to-slate-900/80" },
  { slug: "joker", href: "/joker", accent: "from-purple-500/20 to-fuchsia-950/60" },
  { slug: "durak", href: "/durak", accent: "from-rose-500/20 to-pink-950/60" },
  { slug: "backgammon", href: "/backgammon", accent: "from-cyan-500/20 to-sky-950/60" },
] as const;

export function GameStageClient({ game }: { game: CatalogGame }) {
  const {
    user,
    balance,
    transport,
    muted,
    loginAsGuest,
    setAuthModalOpen,
    commitRoundPayout,
    flushPendingPayouts,
  } = useCasino();
  const { locale, t, gameInfo } = useI18n();
  const [sessionBets, setSessionBets] = useState<RoundOutcome[]>([]);
  const [showGuide, setShowGuide] = useState(false);
  const [sidebarSearch, setSidebarSearch] = useState("");
  const [sidebarCategory, setSidebarCategory] = useState<"all" | GameCategory>("all");

  const stageWrapRef = useRef<HTMLDivElement | null>(null);
  const moreCarouselRef = useRef<HTMLDivElement | null>(null);
  const originalTextMapRef = useRef<WeakMap<Text, string>>(new WeakMap());
  const currentGame = gameInfo(game.slug, game.name, game.tagline);
  const { isFullscreen, toggleFullscreen } = useFullscreenMode();

  // Reset session stats when navigating to a different game & flush any held win payouts on switch/unmount
  useEffect(() => {
    void game.slug;
    flushPendingPayouts();
    setSessionBets([]);
    setShowGuide(false);
    return () => {
      flushPendingPayouts();
    };
  }, [game.slug, flushPendingPayouts]);

  useEffect(() => {
    const root = stageWrapRef.current;
    if (!root) return;
    const originals = originalTextMapRef.current;

    const applyTree = () => {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode() as Text | null;
      while (node) {
        if (!originals.has(node)) {
          originals.set(node, node.nodeValue ?? "");
        }
        const orig = originals.get(node) ?? "";
        const desired = locale === "ka" ? translateSoloUiText(orig) : orig;
        if (node.nodeValue !== desired) {
          node.nodeValue = desired;
        }
        node = walker.nextNode() as Text | null;
      }
    };

    applyTree();
    const observer = new MutationObserver(() => applyTree());
    observer.observe(root, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [locale]);

  const handleRound = useCallback(
    (round: RoundOutcome) => {
      commitRoundPayout(round.roundId);
      if (round.status !== "active") {
        setSessionBets((prev) => [round, ...prev].slice(0, 20));
      }
    },
    [commitRoundPayout],
  );

  const categoryLabel =
    game.category === "originals"
      ? t.gameStage.filterOriginals
      : game.category === "slots"
        ? t.gameStage.filterSlots
        : t.gameStage.filterTable;

  const sidebarGames = useMemo(() => {
    const q = sidebarSearch.trim().toLowerCase();
    return CASINO_CATALOG.filter((item) => {
      if (sidebarCategory !== "all" && item.category !== sidebarCategory) return false;
      if (!q) return true;
      const loc = gameInfo(item.slug, item.name, item.tagline);
      return (
        loc.name.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q) ||
        item.slug.includes(q)
      );
    });
  }, [sidebarSearch, sidebarCategory, gameInfo]);

  const recommendedGames = useMemo(() => {
    const sameCat = CASINO_CATALOG.filter(
      (g) => g.slug !== game.slug && g.category === game.category,
    );
    const others = CASINO_CATALOG.filter(
      (g) => g.slug !== game.slug && g.category !== game.category,
    );
    return [...sameCat, ...others].slice(0, 10);
  }, [game.slug, game.category]);

  const sessionStats = useMemo(() => {
    const rounds = sessionBets.length;
    if (rounds === 0) return null;
    let totalWager = 0;
    let totalPayout = 0;
    let wins = 0;
    let bestMult = 0;
    for (const b of sessionBets) {
      totalWager += b.wager;
      totalPayout += b.payout;
      if (b.payout > b.wager) wins += 1;
      if (b.multiplier > bestMult) bestMult = b.multiplier;
    }
    const net = totalPayout - totalWager;
    const winRate = Math.round((wins / rounds) * 100);
    return { rounds, net, bestMult, winRate };
  }, [sessionBets]);

  const scrollRecommended = (dir: -1 | 1) => {
    moreCarouselRef.current?.scrollBy({ left: dir * 320, behavior: "smooth" });
  };

  const pvpName = (slug: (typeof QUICK_PVP_LINKS)[number]["slug"]) => {
    switch (slug) {
      case "domino":
        return t.common.dominoShort;
      case "bura":
        return t.common.buraShort;
      case "chess":
        return t.common.chessShort;
      case "joker":
        return t.common.jokerShort;
      case "durak":
        return t.common.durakShort;
      case "backgammon":
        return t.common.backgammonShort;
    }
  };

  const renderGame = () => {
    switch (game.slug) {
      case "dice":
        return <DicePanel transport={transport} muted={muted} onRoundComplete={handleRound} />;
      case "dragon-tower":
        return <DragonTowerPanel transport={transport} muted={muted} onRoundUpdate={handleRound} />;
      case "coin-flip":
        return <CoinFlipPanel transport={transport} muted={muted} onRoundUpdate={handleRound} />;
      case "limbo":
        return <LimboPanel transport={transport} muted={muted} onRoundComplete={handleRound} />;
      case "slide":
        return <SlidePanel transport={transport} muted={muted} onRoundComplete={handleRound} />;
      case "scratch-card":
        return (
          <ScratchCardPanel transport={transport} muted={muted} onRoundComplete={handleRound} />
        );
      case "mines":
        return <MinesPanel transport={transport} muted={muted} onRoundUpdate={handleRound} />;
      case "crash":
        return <CrashPanel transport={transport} muted={muted} onRoundComplete={handleRound} />;
      case "plinko":
        return <PlinkoPanel transport={transport} muted={muted} onRoundComplete={handleRound} />;
      case "wheel":
        return <WheelPanel transport={transport} muted={muted} onRoundComplete={handleRound} />;
      case "slots":
        return <SlotsPanel transport={transport} muted={muted} onRoundComplete={handleRound} />;
      case "gem-cascade":
        return (
          <GemCascadePanel transport={transport} muted={muted} onRoundComplete={handleRound} />
        );
      case "triple-777":
        return <Triple777Panel transport={transport} muted={muted} onRoundComplete={handleRound} />;
      case "keno":
        return <KenoPanel transport={transport} muted={muted} onRoundComplete={handleRound} />;
      case "roulette":
        return <RoulettePanel transport={transport} muted={muted} onRoundComplete={handleRound} />;
      case "blackjack":
        return <BlackjackPanel transport={transport} muted={muted} onRoundUpdate={handleRound} />;
      case "baccarat":
        return <BaccaratPanel transport={transport} muted={muted} onRoundComplete={handleRound} />;
      case "hilo":
        return <HiLoPanel transport={transport} muted={muted} onRoundUpdate={handleRound} />;
      case "sic-bo":
        return <SicBoPanel transport={transport} muted={muted} onRoundComplete={handleRound} />;
      case "dragon-tiger":
        return (
          <DragonTigerPanel transport={transport} muted={muted} onRoundComplete={handleRound} />
        );
      case "video-poker":
        return <VideoPokerPanel transport={transport} muted={muted} onRoundUpdate={handleRound} />;
      default:
        return null;
    }
  };

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-3 py-4 pb-16 sm:px-6 sm:py-6">
      {/* Top Quick Navigator & Instant All-27 Switcher */}
      {!isFullscreen && (
        <GameNavigatorBar mode="solo" currentSlug={game.slug} categoryLabel={categoryLabel} />
      )}

      {/* Signed-Out Quick Demo Banner */}
      {!user && !isFullscreen && (
        <div className="relative overflow-hidden rounded-2xl border border-emerald-400/35 bg-gradient-to-r from-emerald-950/55 via-[#0d1729] to-cyan-950/40 px-4 py-3.5 shadow-lg sm:px-5">
          <div className="relative flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-emerald-400/20 text-lg">
                ⚡
              </span>
              <div>
                <div className="text-sm font-black text-emerald-200">
                  {t.gameStage.guestBannerTitle}
                </div>
                <div className="text-xs text-slate-300">{t.gameStage.guestBannerSub}</div>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => void loginAsGuest()}
                className="cursor-pointer rounded-xl bg-gradient-to-r from-emerald-400 to-teal-300 px-4 py-2 text-xs font-black text-slate-950 shadow-lg shadow-emerald-500/20 transition hover:brightness-110"
              >
                {t.account.guestBtn}
              </button>
              <button
                type="button"
                onClick={() => setAuthModalOpen(true)}
                className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900/90 px-4 py-2 text-xs font-bold text-white transition hover:bg-slate-800"
              >
                {t.common.signIn}
              </button>
            </div>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-[252px_1fr]">
        {/* Sticky Glassmorphic Game Switcher Sidebar (Desktop lg+) */}
        <aside className="hidden lg:block">
          <div className="sticky top-20 flex max-h-[calc(100vh-6rem)] flex-col overflow-hidden rounded-3xl border border-white/[0.08] bg-[#0b1222]/90 shadow-2xl backdrop-blur-md">
            {/* Search & Category Filters */}
            <div className="space-y-2.5 border-b border-white/[0.06] p-3">
              <div className="flex items-center justify-between px-1">
                <span className="text-[10px] font-black uppercase tracking-widest text-emerald-300">
                  ⚡ {t.gameStage.allGamesCountPrefix} {CASINO_CATALOG.length}{" "}
                  {t.gameStage.allGamesCountSuffix}
                </span>
              </div>
              <input
                type="search"
                value={sidebarSearch}
                onChange={(e) => setSidebarSearch(e.target.value)}
                placeholder={t.lobby.searchPlaceholder}
                className="w-full rounded-xl border border-slate-800 bg-slate-950/90 px-3 py-1.5 text-xs text-white placeholder:text-slate-500 focus:border-emerald-400 focus:outline-none"
              />
              <div className="grid grid-cols-4 gap-1">
                {(
                  [
                    { id: "all", label: t.gameStage.filterAll },
                    { id: "originals", label: "Orig" },
                    { id: "slots", label: t.gameStage.filterSlots },
                    { id: "table", label: t.gameStage.filterTable },
                  ] as const
                ).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setSidebarCategory(cat.id)}
                    className={`cursor-pointer rounded-lg py-1 text-[10px] font-bold transition ${
                      sidebarCategory === cat.id
                        ? "bg-emerald-400 text-slate-950"
                        : "bg-slate-900/80 text-slate-400 hover:text-white"
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Scrollable Games List */}
            <div className="no-scrollbar flex-1 space-y-1 overflow-y-auto p-2.5">
              {sidebarGames.map((item) => {
                const active = item.slug === game.slug;
                const locItem = gameInfo(item.slug, item.name, item.tagline);
                return (
                  <Link
                    key={item.slug}
                    href={`/games/${item.slug}`}
                    className={`group flex items-center justify-between rounded-xl px-2.5 py-2 text-xs font-semibold transition ${
                      active
                        ? "bg-gradient-to-r from-emerald-500/20 via-cyan-500/10 to-transparent text-emerald-200 ring-1 ring-emerald-400/45 shadow-[0_0_14px_rgba(16,185,129,0.16)]"
                        : "text-slate-300 hover:bg-white/[0.05] hover:text-white"
                    }`}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <GameIcon
                        slug={item.slug}
                        className="h-5 w-5 shrink-0 transition-transform group-hover:scale-110"
                      />
                      <span className="truncate">{locItem.name}</span>
                    </span>
                    <span
                      className={`shrink-0 font-mono text-[10px] ${
                        active ? "font-black text-emerald-300" : "text-slate-500"
                      }`}
                    >
                      {(item.rtp * 100).toFixed(1)}%
                    </span>
                  </Link>
                );
              })}
              {sidebarGames.length === 0 && (
                <div className="py-6 text-center text-[11px] text-slate-500">
                  {t.gameStage.noMatchSearch}
                </div>
              )}
            </div>

            {/* Bottom PvP Arenas Mini-Dock */}
            <div className="border-t border-white/[0.06] bg-slate-950/60 p-2.5">
              <div className="mb-1.5 px-1 text-[9px] font-black uppercase tracking-widest text-amber-300">
                🏆 {t.gameStage.pvpArenasTab}
              </div>
              <div className="grid grid-cols-3 gap-1">
                {QUICK_PVP_LINKS.map((pvp) => (
                  <Link
                    key={pvp.slug}
                    href={pvp.href}
                    title={pvpName(pvp.slug)}
                    className="flex flex-col items-center gap-1 rounded-xl border border-slate-800/80 bg-slate-900/70 p-1.5 text-[9px] font-bold text-slate-300 transition hover:border-amber-400/50 hover:bg-slate-800 hover:text-white"
                  >
                    <GameIcon slug={pvp.slug} className="h-5 w-5" />
                    <span className="max-w-full truncate">{pvpName(pvp.slug)}</span>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </aside>

        {/* Main Game Stage Column */}
        <div
          className={
            isFullscreen
              ? "fixed inset-0 z-50 flex h-[100dvh] w-screen flex-col gap-3 overflow-y-auto bg-[#070b14] p-2.5 sm:p-5"
              : "min-w-0 space-y-4"
          }
        >
          {/* Themed Animated Game Hero Header */}
          <div
            className={`relative shrink-0 overflow-hidden rounded-3xl border border-white/[0.09] bg-gradient-to-br shadow-2xl ${game.gradient}`}
          >
            {/* Subtle Ambient Aurora Glow */}
            <div
              className="nv-aurora pointer-events-none absolute -right-12 -top-12 h-44 w-44 rounded-full opacity-25 blur-3xl"
              style={{ backgroundColor: game.accentColor }}
            />

            <div className="relative flex flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-5 sm:py-4">
              <div className="flex min-w-0 items-center gap-3.5">
                <div className="nv-float flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl border border-white/15 bg-slate-950/75 p-1.5 shadow-xl sm:h-14 sm:w-14">
                  <GameIcon slug={game.slug} className="h-9 w-9 sm:h-11 sm:w-11" />
                </div>
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                    <span className="rounded-full border border-white/15 bg-slate-950/65 px-2 py-0.5 text-[9px] font-black uppercase tracking-widest text-slate-200">
                      {categoryLabel}
                    </span>
                    <span className="rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-black text-emerald-300">
                      {(game.rtp * 100).toFixed(2)}% RTP
                    </span>
                    <span className="hidden rounded-full border border-amber-400/35 bg-amber-500/15 px-2 py-0.5 font-mono text-[10px] font-black text-amber-300 sm:inline-flex">
                      {t.gameStage.maxWin} {game.maxPayoutMultiplier.toLocaleString()}x
                    </span>
                  </div>
                  <h1 className="mt-1 truncate text-lg font-black tracking-tight text-white sm:text-xl">
                    {currentGame.name}
                  </h1>
                  {!isFullscreen && (
                    <p className="truncate text-xs text-slate-200/80">{currentGame.tagline}</p>
                  )}
                </div>
              </div>

              <div className="flex shrink-0 items-center gap-2">
                {isFullscreen && user && (
                  <span className="rounded-xl border border-emerald-500/35 bg-emerald-950/60 px-3 py-1.5 font-mono text-xs font-black text-emerald-300">
                    {formatMoney(balance)}
                  </span>
                )}
                {!isFullscreen && (
                  <button
                    type="button"
                    onClick={() => setShowGuide((v) => !v)}
                    className={`cursor-pointer rounded-xl border px-3 py-1.5 text-[11px] font-bold transition ${
                      showGuide
                        ? "border-amber-400/60 bg-amber-500/20 text-amber-200"
                        : "border-white/15 bg-slate-950/60 text-slate-200 hover:border-white/30 hover:bg-slate-900"
                    }`}
                  >
                    {showGuide ? `✕ ${t.gameStage.hideGuide}` : `ⓘ ${t.gameStage.howToPlay}`}
                  </button>
                )}
                <FullscreenButton
                  isFullscreen={isFullscreen}
                  onToggle={toggleFullscreen}
                  enterLabel={t.common.fullscreen}
                  exitLabel={t.common.exitFullscreen}
                  compact
                />
              </div>
            </div>

            {/* Expandable Quick How-To-Play & Provably Fair Drawer */}
            {showGuide && !isFullscreen && (
              <div className="nv-fade-slide relative border-t border-white/[0.08] bg-slate-950/75 px-4 py-3.5 sm:px-5">
                <p className="text-xs leading-relaxed text-slate-200">{game.description}</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <span className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1 font-mono text-[10px] font-bold text-emerald-300">
                    ✓ {t.gameStage.provablyFair}
                  </span>
                  <span className="rounded-xl border border-slate-700/80 bg-slate-900/90 px-2.5 py-1 font-mono text-[10px] font-bold text-slate-200">
                    {t.gameStage.betRange}: {formatMoney(game.minBet)} – {formatMoney(game.maxBet)}
                  </span>
                  <span className="rounded-xl border border-slate-700/80 bg-slate-900/90 px-2.5 py-1 font-mono text-[10px] font-bold text-amber-200">
                    {t.gameStage.houseEdge}: {(game.houseEdge * 100).toFixed(2)}%
                  </span>
                  <span className="rounded-xl border border-slate-700/80 bg-slate-900/90 px-2.5 py-1 font-mono text-[10px] font-bold text-cyan-200">
                    {t.gameStage.maxWin}: {game.maxPayoutMultiplier.toLocaleString()}x
                  </span>
                </div>
              </div>
            )}
          </div>

          {/* Live Game Canvas / Panel */}
          <div
            ref={stageWrapRef}
            className={
              isFullscreen
                ? "mx-auto w-full max-w-6xl"
                : "rounded-3xl border border-white/[0.06] bg-[#0a1020]/60 p-1 shadow-2xl sm:p-1.5"
            }
          >
            {renderGame()}
          </div>

          {/* Live Session Performance Strip + Recent Rounds */}
          {sessionStats && (
            <div className="nv-fade-slide space-y-3 rounded-3xl border border-white/[0.08] bg-[#0b1222]/90 p-4 shadow-xl">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                <div className="rounded-2xl border border-slate-800/90 bg-slate-950/70 px-3 py-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {t.gameStage.sessionRounds}
                  </div>
                  <div className="mt-0.5 font-mono text-base font-black text-white">
                    {sessionStats.rounds}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-800/90 bg-slate-950/70 px-3 py-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {t.gameStage.sessionNet}
                  </div>
                  <div
                    className={`mt-0.5 font-mono text-base font-black ${
                      sessionStats.net >= 0 ? "text-emerald-300" : "text-rose-300"
                    }`}
                  >
                    {sessionStats.net >= 0 ? "+" : "-"}
                    {formatMoney(Math.abs(sessionStats.net))}
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-800/90 bg-slate-950/70 px-3 py-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {t.gameStage.sessionBest}
                  </div>
                  <div className="mt-0.5 font-mono text-base font-black text-amber-300">
                    {sessionStats.bestMult.toFixed(2)}x
                  </div>
                </div>
                <div className="rounded-2xl border border-slate-800/90 bg-slate-950/70 px-3 py-2">
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {t.gameStage.sessionWinRate}
                  </div>
                  <div className="mt-0.5 font-mono text-base font-black text-cyan-300">
                    {sessionStats.winRate}%
                  </div>
                </div>
              </div>

              <div>
                <div className="mb-2 text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  {t.gameStage.recentPlays}
                </div>
                <div className="no-scrollbar flex gap-2 overflow-x-auto pb-1">
                  {sessionBets.slice(0, 12).map((b) => {
                    const won = b.payout > 0;
                    return (
                      <div
                        key={b.roundId}
                        className={`shrink-0 rounded-xl border px-3 py-1.5 font-mono text-xs font-bold ${
                          won
                            ? "border-emerald-500/35 bg-emerald-950/35 text-emerald-300"
                            : "border-slate-800 bg-slate-900/75 text-slate-400"
                        }`}
                      >
                        {b.multiplier.toFixed(2)}x •{" "}
                        {won ? `+${formatMoney(b.payout)}` : `-${formatMoney(b.wager)}`}
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Discovery Section: More Games Carousel + Live PvP Arenas Strip */}
      {!isFullscreen && (
        <section className="space-y-4 pt-2">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-black text-white sm:text-lg">
              ✨ {t.gameStage.moreLikeThis}
            </h2>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Scroll left"
                onClick={() => scrollRecommended(-1)}
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-sm font-black text-slate-200 transition hover:border-emerald-400/60 hover:text-white"
              >
                ‹
              </button>
              <button
                type="button"
                aria-label="Scroll right"
                onClick={() => scrollRecommended(1)}
                className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-xl border border-slate-700 bg-slate-900 text-sm font-black text-slate-200 transition hover:border-emerald-400/60 hover:text-white"
              >
                ›
              </button>
            </div>
          </div>

          <div
            ref={moreCarouselRef}
            className="no-scrollbar flex snap-x snap-mandatory gap-3 overflow-x-auto pb-2 pt-1"
          >
            {recommendedGames.map((item) => {
              const loc = gameInfo(item.slug, item.name, item.tagline);
              return (
                <Link
                  key={item.slug}
                  href={`/games/${item.slug}`}
                  className={`group relative flex w-[200px] shrink-0 snap-start flex-col justify-between overflow-hidden rounded-2xl border border-slate-800/90 bg-gradient-to-br p-3.5 shadow-lg transition-all duration-300 hover:-translate-y-1 hover:border-emerald-400/55 ${item.gradient}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex h-11 w-11 items-center justify-center rounded-xl border border-white/15 bg-slate-950/75 p-1 transition-transform duration-300 group-hover:scale-110">
                      <GameIcon slug={item.slug} className="h-9 w-9" />
                    </div>
                    <span className="rounded-full bg-slate-950/75 px-2 py-0.5 font-mono text-[10px] font-black text-amber-300">
                      {item.maxPayoutMultiplier.toLocaleString()}x
                    </span>
                  </div>
                  <div className="mt-3">
                    <div className="truncate text-sm font-black text-white">{loc.name}</div>
                    <p className="mt-0.5 line-clamp-2 text-[11px] leading-snug text-slate-300">
                      {loc.tagline}
                    </p>
                  </div>
                  <div className="mt-3 flex items-center justify-between text-[11px] font-black text-emerald-300">
                    <span>{t.common.playNow}</span>
                    <span className="font-mono text-[10px] text-slate-400">
                      {(item.rtp * 100).toFixed(1)}%
                    </span>
                  </div>
                </Link>
              );
            })}
          </div>

          {/* Try Live Multiplayer PvP Strip */}
          <div className="rounded-3xl border border-amber-400/25 bg-gradient-to-r from-[#161028] via-[#0d1526] to-[#0a1d19] p-4 shadow-xl sm:p-5">
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <div>
                <div className="text-sm font-black text-white">🏆 {t.gameStage.tryLivePvp}</div>
                <p className="mt-0.5 text-xs text-slate-300">{t.gameStage.tryLivePvpSub}</p>
              </div>
              <div className="no-scrollbar flex items-center gap-2 overflow-x-auto pb-0.5">
                {QUICK_PVP_LINKS.map((pvp) => (
                  <Link
                    key={pvp.slug}
                    href={pvp.href}
                    className={`flex shrink-0 items-center gap-2 rounded-2xl border border-white/10 bg-gradient-to-br px-3 py-2 text-xs font-black text-white transition hover:-translate-y-0.5 hover:border-amber-400/55 ${pvp.accent}`}
                  >
                    <GameIcon slug={pvp.slug} className="h-6 w-6" />
                    <span>{pvpName(pvp.slug)}</span>
                  </Link>
                ))}
              </div>
            </div>
          </div>
        </section>
      )}

      {!isFullscreen && <LiveBetsTable />}
    </div>
  );
}
