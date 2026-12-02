"use client";

import { CASINO_CATALOG, type CatalogGame } from "@/lib/catalog";
import { translateSoloUiText, useI18n } from "@/lib/i18n";
import { type RoundOutcome, formatMoney } from "@casino/game-sdk";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { useCasino } from "./CasinoProvider";
import { GameIcon } from "./GameIcon";
import { LiveBetsTable } from "./LiveBetsTable";
import { FullscreenButton, useFullscreenMode } from "./useFullscreenMode";

const LoadingStage = () => (
  <div className="flex h-[460px] w-full items-center justify-center rounded-2xl border border-slate-800 bg-[#0f172a] font-mono text-xs text-slate-400">
    Loading Game...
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

export function GameStageClient({ game }: { game: CatalogGame }) {
  const { user, balance, transport, muted, loginAsGuest, setAuthModalOpen } = useCasino();
  const { locale, t, gameInfo } = useI18n();
  const [sessionBets, setSessionBets] = useState<RoundOutcome[]>([]);
  const stageWrapRef = useRef<HTMLDivElement | null>(null);
  const originalTextMapRef = useRef<WeakMap<Text, string>>(new WeakMap());
  const currentGame = gameInfo(game.slug, game.name, game.tagline);
  const { isFullscreen, toggleFullscreen } = useFullscreenMode();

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

  const handleRound = useCallback((round: RoundOutcome) => {
    if (round.status !== "active") {
      setSessionBets((prev) => [round, ...prev].slice(0, 8));
    }
  }, []);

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
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
      {!user && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-emerald-500/30 bg-emerald-950/25 px-5 py-3.5">
          <div>
            <div className="text-sm font-bold text-emerald-200">{t.gameStage.guestBannerTitle}</div>
            <div className="text-xs text-slate-400">{t.gameStage.guestBannerSub}</div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void loginAsGuest()}
              className="cursor-pointer rounded-xl bg-emerald-500 px-4 py-2 text-xs font-black text-slate-950 hover:bg-emerald-400"
            >
              {t.account.guestBtn}
            </button>
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              {t.common.signIn}
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[230px_1fr]">
        {/* Quick Game Switcher Sidebar */}
        <aside className="hidden space-y-1.5 rounded-2xl border border-slate-800/80 bg-[#0d1424] p-3 lg:block">
          <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">
            {t.gameStage.allGamesCountPrefix} {CASINO_CATALOG.length}{" "}
            {t.gameStage.allGamesCountSuffix}
          </div>
          {CASINO_CATALOG.map((item) => {
            const active = item.slug === game.slug;
            const locItem = gameInfo(item.slug, item.name, item.tagline);
            return (
              <Link
                key={item.slug}
                href={`/games/${item.slug}`}
                className={`flex items-center justify-between rounded-xl px-2.5 py-2 text-xs font-semibold transition ${
                  active
                    ? "bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-500/40"
                    : "text-slate-300 hover:bg-slate-800/70 hover:text-white"
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <GameIcon slug={item.slug} className="h-5 w-5 shrink-0" />
                  <span className="truncate">{locItem.name}</span>
                </span>
                <span className="font-mono text-[10px] text-slate-400">
                  {(item.rtp * 100).toFixed(1)}%
                </span>
              </Link>
            );
          })}
        </aside>

        {/* Main Game Stage */}
        <div
          className={
            isFullscreen
              ? "fixed inset-0 z-50 flex h-[100dvh] w-screen flex-col gap-3 overflow-y-auto bg-[#070b14] p-3 sm:p-5"
              : "space-y-4"
          }
        >
          {/* Game Header Bar */}
          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-slate-800/80 bg-[#0d1424] px-3.5 py-2.5 sm:px-5 sm:py-3.5">
            <div className="flex min-w-0 items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-700/70 bg-slate-900/90 p-1.5 sm:h-11 sm:w-11">
                <GameIcon slug={game.slug} className="h-7 w-7 sm:h-8 sm:w-8" />
              </span>
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1 className="truncate text-sm font-black text-white sm:text-base">
                    {currentGame.name}
                  </h1>
                  <span className="shrink-0 rounded-md bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                    {(game.rtp * 100).toFixed(2)}% RTP
                  </span>
                </div>
                {!isFullscreen && (
                  <p className="truncate text-xs text-slate-400">{currentGame.tagline}</p>
                )}
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              {isFullscreen && user && (
                <span className="rounded-lg border border-emerald-500/30 bg-emerald-950/40 px-2.5 py-1.5 font-mono text-xs font-black text-emerald-300">
                  {formatMoney(balance)}
                </span>
              )}
              <span className="hidden rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 font-mono text-[11px] font-semibold text-amber-300 sm:inline">
                {t.gameStage.maxWin} {game.maxPayoutMultiplier.toLocaleString()}x
              </span>
              <FullscreenButton
                isFullscreen={isFullscreen}
                onToggle={toggleFullscreen}
                enterLabel={t.common.fullscreen}
                exitLabel={t.common.exitFullscreen}
                compact
              />
            </div>
          </div>

          <div ref={stageWrapRef} className={isFullscreen ? "mx-auto w-full max-w-6xl" : ""}>
            {renderGame()}
          </div>

          {/* Recent Session Rounds */}
          {sessionBets.length > 0 && (
            <div className="rounded-2xl border border-slate-800/80 bg-[#0d1424] p-4">
              <div className="mb-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                {t.gameStage.recentPlays}
              </div>
              <div className="flex flex-wrap gap-2">
                {sessionBets.map((b) => {
                  const won = b.payout > 0;
                  return (
                    <div
                      key={b.roundId}
                      className={`rounded-xl border px-3 py-1.5 font-mono text-xs ${
                        won
                          ? "border-emerald-500/30 bg-emerald-950/30 text-emerald-300"
                          : "border-slate-800 bg-slate-900/70 text-slate-400"
                      }`}
                    >
                      {b.multiplier.toFixed(2)}x •{" "}
                      {won ? `+${formatMoney(b.payout)}` : `-${formatMoney(b.wager)}`}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      </div>

      <LiveBetsTable />
    </div>
  );
}
