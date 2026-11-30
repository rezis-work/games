"use client";

import {
  type MinesAction,
  type MinesConfig,
  type MinesPublicState,
  type MinesRendererHandle,
  mountMinesRenderer,
} from "@casino/game-mines";
import {
  type GameTransport,
  type RoundOutcome,
  calculatePayout,
  formatMoney,
  toMinorUnits,
} from "@casino/game-sdk";
import { useCallback, useEffect, useRef, useState } from "react";

interface MinesPanelProps {
  transport: GameTransport;
  muted: boolean;
  onRoundUpdate: (round: RoundOutcome<MinesPublicState>) => void;
}

export function MinesPanel({ transport, muted, onRoundUpdate }: MinesPanelProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<MinesRendererHandle | null>(null);
  const mutedRef = useRef(muted);
  const activeRoundRef = useRef<RoundOutcome<MinesPublicState> | null>(null);

  const [betDollars, setBetDollars] = useState("10");
  const [mineCount, setMineCount] = useState(3);
  const [round, setRound] = useState<RoundOutcome<MinesPublicState> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    activeRoundRef.current = round;
  }, [round]);

  const handleRevealTile = useCallback(
    async (tileIndex: number) => {
      const current = activeRoundRef.current;
      if (!current || current.status !== "active") return;
      setError(null);
      try {
        const next = await transport.sendAction<MinesAction, MinesPublicState>(
          "mines",
          current.roundId,
          { type: "reveal", tile: tileIndex },
        );
        setRound(next);
        rendererRef.current?.syncState(next.state);
        onRoundUpdate(next);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Reveal failed");
      }
    },
    [transport, onRoundUpdate],
  );

  const handleRevealRef = useRef(handleRevealTile);
  useEffect(() => {
    handleRevealRef.current = handleRevealTile;
  }, [handleRevealTile]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const controller = new AbortController();

    void mountMinesRenderer({
      container: host,
      onTileClick: (tile) => {
        void handleRevealRef.current(tile);
      },
      signal: controller.signal,
    }).then(async (handle) => {
      if (controller.signal.aborted) {
        handle.destroy();
        return;
      }
      rendererRef.current = handle;
      handle.setMuted(mutedRef.current);

      const existing = await transport.getActiveRound<MinesPublicState>("mines");
      if (!controller.signal.aborted && existing) {
        setRound(existing);
        handle.syncState(existing.state);
      }
    });

    return () => {
      controller.abort();
      rendererRef.current?.destroy();
      rendererRef.current = null;
    };
  }, [transport]);

  useEffect(() => {
    mutedRef.current = muted;
    rendererRef.current?.setMuted(muted);
  }, [muted]);

  const isActive = round?.status === "active";
  const canCashout = Boolean(isActive && round && round.state.revealedSafe.length > 0);
  const currentCashoutAmount =
    isActive && round ? calculatePayout(round.wager, round.state.currentMultiplier) : 0;

  const handleStart = async () => {
    if (busy || isActive) return;
    setError(null);
    setBusy(true);
    try {
      const wager = toMinorUnits(Number.parseFloat(betDollars) || 0);
      const next = await transport.placeBet<MinesConfig, MinesPublicState>("mines", wager, {
        mineCount,
      });
      setRound(next);
      rendererRef.current?.syncState(next.state);
      onRoundUpdate(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start round");
    } finally {
      setBusy(false);
    }
  };

  const handleCashout = async () => {
    if (!round || !canCashout || busy) return;
    setError(null);
    setBusy(true);
    try {
      const settled = await transport.sendAction<MinesAction, MinesPublicState>(
        "mines",
        round.roundId,
        { type: "cashout" },
      );
      setRound(settled);
      rendererRef.current?.syncState(settled.state);
      onRoundUpdate(settled);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cashout failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="relative h-[440px] w-full overflow-hidden rounded-2xl border border-slate-800 bg-[#0f172a] shadow-2xl">
        <div ref={hostRef} className="h-full w-full" />
      </div>

      <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-800 bg-[#0f172a] p-4 md:grid-cols-3">
        <div className="space-y-2">
          <label
            htmlFor="mines-bet"
            className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
          >
            Bet Amount ($)
          </label>
          <input
            id="mines-bet"
            type="number"
            min="0.1"
            step="1"
            disabled={isActive}
            value={betDollars}
            onChange={(e) => setBetDollars(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-white outline-none focus:border-cyan-500 disabled:opacity-50"
          />
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
            <span>Mines: {mineCount}</span>
            <span className="font-mono text-cyan-400">{25 - mineCount} Gems</span>
          </div>
          <div className="flex gap-1.5">
            {[1, 3, 5, 10, 20].map((preset) => (
              <button
                key={preset}
                type="button"
                disabled={isActive}
                onClick={() => setMineCount(preset)}
                className={`flex-1 cursor-pointer rounded-lg py-1.5 font-mono text-xs font-bold transition disabled:opacity-40 ${
                  mineCount === preset
                    ? "bg-cyan-500 text-slate-950"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                {preset}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col justify-end gap-2">
          {isActive ? (
            <button
              type="button"
              disabled={!canCashout || busy}
              onClick={handleCashout}
              className="w-full cursor-pointer rounded-xl bg-amber-400 py-3 text-sm font-black uppercase tracking-wider text-slate-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {canCashout
                ? `Cash Out ${formatMoney(currentCashoutAmount)} (${round?.state.currentMultiplier.toFixed(2)}x)`
                : "Pick a Tile on Grid"}
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={handleStart}
              className="w-full cursor-pointer rounded-xl bg-cyan-500 py-3 text-sm font-black uppercase tracking-wider text-slate-950 transition hover:bg-cyan-400 disabled:opacity-50"
            >
              Start Mines Round
            </button>
          )}
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-2 text-xs text-rose-300">
          {error}
        </div>
      )}
    </div>
  );
}
