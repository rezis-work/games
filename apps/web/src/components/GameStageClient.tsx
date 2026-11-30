"use client";

import { CASINO_CATALOG, type CatalogGame } from "@/lib/catalog";
import { type RoundOutcome, formatMoney } from "@casino/game-sdk";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useState } from "react";
import { useCasino } from "./CasinoProvider";
import { GameIcon } from "./GameIcon";
import { LiveBetsTable } from "./LiveBetsTable";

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
  const { user, transport, muted, loginAsGuest, setAuthModalOpen } = useCasino();
  const [sessionBets, setSessionBets] = useState<RoundOutcome[]>([]);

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
            <div className="text-sm font-bold text-emerald-200">
              Sign in or start a 1-click Guest session to place bets
            </div>
            <div className="text-xs text-slate-400">
              Every player starts with $1,000.00 play-money credits.
            </div>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => void loginAsGuest()}
              className="cursor-pointer rounded-xl bg-emerald-500 px-4 py-2 text-xs font-black text-slate-950 hover:bg-emerald-400"
            >
              Instant Guest ($1,000)
            </button>
            <button
              type="button"
              onClick={() => setAuthModalOpen(true)}
              className="cursor-pointer rounded-xl border border-slate-700 bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-800"
            >
              Sign In
            </button>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[230px_1fr]">
        {/* Quick Game Switcher Sidebar */}
        <aside className="hidden space-y-1.5 rounded-2xl border border-slate-800/80 bg-[#0d1424] p-3 lg:block">
          <div className="px-2 pb-1 text-[10px] font-bold uppercase tracking-widest text-slate-400">
            All {CASINO_CATALOG.length} Games
          </div>
          {CASINO_CATALOG.map((item) => {
            const active = item.slug === game.slug;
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
                  <span className="truncate">{item.name}</span>
                </span>
                <span className="font-mono text-[10px] text-slate-400">
                  {(item.rtp * 100).toFixed(1)}%
                </span>
              </Link>
            );
          })}
        </aside>

        {/* Main Game Stage */}
        <div className="space-y-4">
          {/* Game Header Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-slate-800/80 bg-[#0d1424] px-5 py-3.5">
            <div className="flex items-center gap-3">
              <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-700/70 bg-slate-900/90 p-1.5">
                <GameIcon slug={game.slug} className="h-8 w-8" />
              </span>
              <div>
                <div className="flex items-center gap-2">
                  <h1 className="text-base font-black text-white">{game.name}</h1>
                  <span className="rounded-md bg-emerald-500/15 px-2 py-0.5 font-mono text-[10px] font-bold text-emerald-300">
                    {(game.rtp * 100).toFixed(2)}% RTP
                  </span>
                </div>
                <p className="text-xs text-slate-400">{game.tagline}</p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              <span className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 font-mono text-[11px] font-semibold text-amber-300">
                Max Win {game.maxPayoutMultiplier.toLocaleString()}x
              </span>
            </div>
          </div>

          {renderGame()}

          {/* Recent Session Rounds */}
          {sessionBets.length > 0 && (
            <div className="rounded-2xl border border-slate-800/80 bg-[#0d1424] p-4">
              <div className="mb-2.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Your Recent Plays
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
