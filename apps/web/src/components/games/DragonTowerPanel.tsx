"use client";

import {
  DRAGON_TOWER_DIFFICULTIES,
  type DragonTowerAction,
  type DragonTowerConfig,
  type DragonTowerDifficulty,
  type DragonTowerPublicState,
  type DragonTowerRendererHandle,
  mountDragonTowerRenderer,
} from "@casino/game-dragon-tower";
import {
  type GameTransport,
  type RoundOutcome,
  calculatePayout,
  formatMoney,
  toMinorUnits,
} from "@casino/game-sdk";
import { useCallback, useEffect, useRef, useState } from "react";

interface DragonTowerPanelProps {
  transport: GameTransport;
  muted: boolean;
  onRoundUpdate: (round: RoundOutcome<DragonTowerPublicState>) => void;
}

export function DragonTowerPanel({ transport, muted, onRoundUpdate }: DragonTowerPanelProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<DragonTowerRendererHandle | null>(null);
  const mutedRef = useRef(muted);
  const roundRef = useRef<RoundOutcome<DragonTowerPublicState> | null>(null);

  const [betDollars, setBetDollars] = useState("10");
  const [difficulty, setDifficulty] = useState<DragonTowerDifficulty>("medium");
  const [round, setRound] = useState<RoundOutcome<DragonTowerPublicState> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    roundRef.current = round;
  }, [round]);

  const handlePickCol = useCallback(
    async (col: number) => {
      const current = roundRef.current;
      if (!current || current.status !== "active") return;
      setError(null);
      try {
        const next = await transport.sendAction<DragonTowerAction, DragonTowerPublicState>(
          "dragon-tower",
          current.roundId,
          { type: "pick", col },
        );
        setRound(next);
        rendererRef.current?.syncState(next.state);
        onRoundUpdate(next);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Tile pick failed");
      }
    },
    [transport, onRoundUpdate],
  );

  const pickRef = useRef(handlePickCol);
  useEffect(() => {
    pickRef.current = handlePickCol;
  }, [handlePickCol]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const controller = new AbortController();

    void mountDragonTowerRenderer({
      container: host,
      initialDifficulty: "medium",
      onPickCol: (col) => void pickRef.current(col),
      signal: controller.signal,
    }).then(async (handle) => {
      if (controller.signal.aborted) {
        handle.destroy();
        return;
      }
      rendererRef.current = handle;
      handle.setMuted(mutedRef.current);

      const existing = await transport.getActiveRound<DragonTowerPublicState>("dragon-tower");
      if (!controller.signal.aborted && existing) {
        setRound(existing);
        setDifficulty(existing.state.difficulty);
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

  useEffect(() => {
    rendererRef.current?.setPreviewDifficulty(difficulty);
  }, [difficulty]);

  const isActive = round?.status === "active";
  const canCashout = Boolean(isActive && round && round.state.picks.length > 0);
  const cashoutAmount =
    canCashout && round ? calculatePayout(round.wager, round.state.currentMultiplier) : 0;

  const handleStart = async () => {
    if (busy || isActive) return;
    setError(null);
    setBusy(true);
    try {
      const wager = toMinorUnits(Number.parseFloat(betDollars) || 0);
      const next = await transport.placeBet<DragonTowerConfig, DragonTowerPublicState>(
        "dragon-tower",
        wager,
        { difficulty },
      );
      setRound(next);
      rendererRef.current?.syncState(next.state);
      onRoundUpdate(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start Dragon Tower");
    } finally {
      setBusy(false);
    }
  };

  const handleCashout = async () => {
    if (!round || !canCashout || busy) return;
    setError(null);
    setBusy(true);
    try {
      const settled = await transport.sendAction<DragonTowerAction, DragonTowerPublicState>(
        "dragon-tower",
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
      <div className="relative h-[460px] w-full overflow-hidden rounded-2xl border border-slate-800 bg-[#0f172a] shadow-2xl">
        <div ref={hostRef} className="h-full w-full" />
      </div>

      <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-800 bg-[#0f172a] p-4 md:grid-cols-3">
        <div className="space-y-2">
          <label
            htmlFor="dt-bet"
            className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
          >
            Bet Amount ($)
          </label>
          <input
            id="dt-bet"
            type="number"
            min="0.1"
            step="1"
            disabled={isActive}
            value={betDollars}
            onChange={(e) => setBetDollars(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-white outline-none focus:border-orange-500 disabled:opacity-50"
          />
        </div>

        <div className="space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Difficulty
          </div>
          <div className="grid grid-cols-4 gap-1.5">
            {DRAGON_TOWER_DIFFICULTIES.map((diff) => (
              <button
                key={diff}
                type="button"
                disabled={isActive}
                onClick={() => setDifficulty(diff)}
                className={`cursor-pointer rounded-lg py-2 text-[11px] font-bold capitalize transition disabled:opacity-40 ${
                  difficulty === diff
                    ? "bg-orange-500 text-slate-950"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                {diff}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col justify-end">
          {isActive ? (
            <button
              type="button"
              disabled={!canCashout || busy}
              onClick={() => void handleCashout()}
              className="w-full cursor-pointer rounded-xl bg-amber-400 py-3 text-sm font-black uppercase tracking-wider text-slate-950 transition hover:bg-amber-300 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {canCashout
                ? `Cash Out ${formatMoney(cashoutAmount)} (${round?.state.currentMultiplier.toFixed(2)}x)`
                : "Pick a Tile on Floor 1"}
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleStart()}
              className="w-full cursor-pointer rounded-xl bg-orange-500 py-3 text-sm font-black uppercase tracking-wider text-slate-950 transition hover:bg-orange-400 disabled:opacity-50"
            >
              Start Climb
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
