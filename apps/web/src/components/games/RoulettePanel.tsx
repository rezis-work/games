"use client";

import {
  type RouletteBet,
  type RouletteConfig,
  type RouletteOutcome,
  type RouletteRendererHandle,
  type RouletteSpot,
  betKey,
  mountRouletteRenderer,
} from "@casino/game-roulette";
import {
  type GameTransport,
  type MinorUnits,
  type RoundOutcome,
  formatMoney,
} from "@casino/game-sdk";
import { useCallback, useEffect, useRef, useState } from "react";

interface RoulettePanelProps {
  transport: GameTransport;
  muted: boolean;
  onRoundComplete: (round: RoundOutcome<RouletteOutcome>) => void;
}

const CHIP_VALUES: readonly MinorUnits[] = [100, 500, 2500, 10000];

export function RoulettePanel({ transport, muted, onRoundComplete }: RoulettePanelProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<RouletteRendererHandle | null>(null);
  const mutedRef = useRef(muted);

  const [chipValue, setChipValue] = useState<MinorUnits>(500);
  const chipRef = useRef<MinorUnits>(500);
  const [bets, setBets] = useState<RouletteBet[]>([{ type: "red", amount: 500 }]);
  const [lastBets, setLastBets] = useState<RouletteBet[]>([]);
  const [spinning, setSpinning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    chipRef.current = chipValue;
  }, [chipValue]);

  const handleSpotClick = useCallback((spot: RouletteSpot) => {
    const amount = chipRef.current;
    setBets((prev) => {
      const targetKey = betKey(spot);
      const idx = prev.findIndex((b) => betKey(b) === targetKey);
      if (idx >= 0) {
        const updated = [...prev];
        const existing = updated[idx]!;
        updated[idx] = { ...existing, amount: existing.amount + amount };
        return updated;
      }
      return [...prev, { type: spot.type, numbers: spot.numbers, amount }];
    });
  }, []);

  const spotClickRef = useRef(handleSpotClick);
  useEffect(() => {
    spotClickRef.current = handleSpotClick;
  }, [handleSpotClick]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const controller = new AbortController();

    void mountRouletteRenderer({
      container: host,
      onSpotClick: (spot) => spotClickRef.current(spot),
      signal: controller.signal,
    }).then((handle) => {
      if (controller.signal.aborted) {
        handle.destroy();
        return;
      }
      rendererRef.current = handle;
      handle.setMuted(mutedRef.current);
      handle.setPlacedBets([{ type: "red", amount: 500 }]);
    });

    return () => {
      controller.abort();
      rendererRef.current?.destroy();
      rendererRef.current = null;
    };
  }, []);

  useEffect(() => {
    mutedRef.current = muted;
    rendererRef.current?.setMuted(muted);
  }, [muted]);

  useEffect(() => {
    rendererRef.current?.setPlacedBets(bets);
  }, [bets]);

  const totalStake = bets.reduce((sum, b) => sum + b.amount, 0);

  const handleSpin = async () => {
    if (spinning || bets.length === 0) return;
    setError(null);
    setSpinning(true);
    try {
      const round = await transport.placeBet<RouletteConfig, RouletteOutcome>(
        "roulette",
        totalStake,
        { bets },
      );
      setLastBets(bets);
      await rendererRef.current?.spin(round.state);
      onRoundComplete(round);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to spin Roulette");
    } finally {
      setSpinning(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="relative h-[460px] w-full overflow-hidden rounded-2xl border border-slate-800 bg-[#0f172a] shadow-2xl">
        <div ref={hostRef} className="h-full w-full" />
      </div>

      <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-800 bg-[#0f172a] p-4 md:grid-cols-3">
        <div className="space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Select Chip Value
          </div>
          <div className="flex gap-1.5">
            {CHIP_VALUES.map((val) => (
              <button
                key={val}
                type="button"
                disabled={spinning}
                onClick={() => setChipValue(val)}
                className={`flex-1 cursor-pointer rounded-full py-2 font-mono text-xs font-black transition disabled:opacity-40 ${
                  chipValue === val
                    ? "bg-amber-400 text-slate-950 ring-2 ring-white"
                    : "bg-slate-800 text-slate-200 hover:bg-slate-700"
                }`}
              >
                ${val / 100}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
            <span>Table Chips ({bets.length})</span>
            <span className="font-mono text-emerald-400">{formatMoney(totalStake)}</span>
          </div>
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={spinning || bets.length === 0}
              onClick={() => setBets((prev) => prev.slice(0, -1))}
              className="flex-1 cursor-pointer rounded-lg bg-slate-800 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40"
            >
              Undo
            </button>
            <button
              type="button"
              disabled={spinning || bets.length === 0}
              onClick={() => setBets([])}
              className="flex-1 cursor-pointer rounded-lg bg-slate-800 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40"
            >
              Clear
            </button>
            <button
              type="button"
              disabled={spinning || lastBets.length === 0}
              onClick={() => setBets(lastBets)}
              className="flex-1 cursor-pointer rounded-lg bg-slate-800 py-2 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40"
            >
              Rebet
            </button>
          </div>
        </div>

        <div className="flex flex-col justify-end">
          <button
            type="button"
            disabled={spinning || bets.length === 0}
            onClick={handleSpin}
            className="w-full cursor-pointer rounded-xl bg-rose-500 py-3 text-sm font-black uppercase tracking-wider text-white transition hover:bg-rose-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {spinning ? "Wheel Spinning..." : `Spin (${formatMoney(totalStake)})`}
          </button>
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
