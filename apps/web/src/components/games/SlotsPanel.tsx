"use client";

import { type GameTransport, type RoundOutcome, formatMoney, toMinorUnits } from "@casino/game-sdk";
import {
  type SlotsConfig,
  type SlotsOutcome,
  type SlotsRendererHandle,
  mountSlotsRenderer,
} from "@casino/game-slots";
import { useEffect, useRef, useState } from "react";

interface SlotsPanelProps {
  transport: GameTransport;
  muted: boolean;
  onRoundComplete: (round: RoundOutcome<SlotsOutcome>) => void;
}

export function SlotsPanel({ transport, muted, onRoundComplete }: SlotsPanelProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<SlotsRendererHandle | null>(null);
  const mutedRef = useRef(muted);

  const [betDollars, setBetDollars] = useState("10");
  const [spinning, setSpinning] = useState(false);
  const [lastWin, setLastWin] = useState<{ payout: number; mult: number; lines: number } | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const controller = new AbortController();

    void mountSlotsRenderer({
      container: host,
      signal: controller.signal,
    }).then((handle) => {
      if (controller.signal.aborted) {
        handle.destroy();
        return;
      }
      rendererRef.current = handle;
      handle.setMuted(mutedRef.current);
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

  const handleSpin = async () => {
    if (spinning) return;
    setError(null);
    setSpinning(true);
    try {
      const wager = toMinorUnits(Number.parseFloat(betDollars) || 0);
      const round = await transport.placeBet<SlotsConfig, SlotsOutcome>("slots", wager, {
        lines: 20,
      });
      await rendererRef.current?.spin(round.state);
      setLastWin({
        payout: round.payout,
        mult: round.multiplier,
        lines: round.state.winningLines.length,
      });
      onRoundComplete(round);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to spin slots");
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
          <label
            htmlFor="slots-bet"
            className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
          >
            Total Bet (20 Lines) ($)
          </label>
          <div className="flex gap-1.5">
            <input
              id="slots-bet"
              type="number"
              min="0.2"
              step="1"
              disabled={spinning}
              value={betDollars}
              onChange={(e) => setBetDollars(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-white outline-none focus:border-amber-500 disabled:opacity-50"
            />
            {[2, 10, 50].map((preset) => (
              <button
                key={preset}
                type="button"
                disabled={spinning}
                onClick={() => setBetDollars(String(preset))}
                className="cursor-pointer rounded-lg bg-slate-800 px-2.5 text-xs font-bold text-slate-200 hover:bg-slate-700 disabled:opacity-40"
              >
                ${preset}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col justify-center rounded-xl border border-slate-800 bg-slate-950/70 px-3.5 py-2 text-xs">
          <div className="text-[10px] uppercase tracking-wider text-slate-400">Last Spin</div>
          {lastWin ? (
            <div className="mt-0.5 flex items-baseline justify-between font-mono">
              <span
                className={
                  lastWin.payout > 0 ? "text-base font-bold text-emerald-400" : "text-slate-400"
                }
              >
                {lastWin.payout > 0 ? formatMoney(lastWin.payout) : "$0.00"}
              </span>
              <span className="text-[11px] text-amber-300">
                {lastWin.mult.toFixed(2)}x ({lastWin.lines} lines)
              </span>
            </div>
          ) : (
            <div className="mt-0.5 font-mono text-slate-500">WILD substitutes • 3+ STAR pays</div>
          )}
        </div>

        <div className="flex flex-col justify-end">
          <button
            type="button"
            disabled={spinning}
            onClick={handleSpin}
            className="w-full cursor-pointer rounded-xl bg-amber-500 py-3 text-sm font-black uppercase tracking-wider text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {spinning ? "Spinning..." : "Spin Reels"}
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
