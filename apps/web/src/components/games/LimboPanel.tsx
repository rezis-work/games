"use client";

import {
  type LimboConfig,
  type LimboOutcome,
  type LimboRendererHandle,
  calculateLimboWinChance,
  mountLimboRenderer,
} from "@casino/game-limbo";
import { type GameTransport, type RoundOutcome, formatMoney, toMinorUnits } from "@casino/game-sdk";
import { useEffect, useRef, useState } from "react";

interface LimboPanelProps {
  transport: GameTransport;
  muted: boolean;
  onRoundComplete: (round: RoundOutcome<LimboOutcome>) => void;
}

export function LimboPanel({ transport, muted, onRoundComplete }: LimboPanelProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<LimboRendererHandle | null>(null);
  const mutedRef = useRef(muted);

  const [betDollars, setBetDollars] = useState("10");
  const [targetInput, setTargetInput] = useState("2.00");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsedTarget = Math.max(1.01, Math.min(1_000_000, Number.parseFloat(targetInput) || 2));
  const winChancePct = (calculateLimboWinChance(parsedTarget) * 100).toFixed(4);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const controller = new AbortController();

    void mountLimboRenderer({
      container: host,
      initialTarget: 2,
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

  useEffect(() => {
    rendererRef.current?.setTarget(parsedTarget);
  }, [parsedTarget]);

  const handlePlay = async () => {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const wager = toMinorUnits(Number.parseFloat(betDollars) || 0);
      const round = await transport.placeBet<LimboConfig, LimboOutcome>("limbo", wager, {
        targetMultiplier: parsedTarget,
      });
      await rendererRef.current?.playRoll(round.state);
      onRoundComplete(round);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to play Limbo");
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
            htmlFor="limbo-bet"
            className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
          >
            Bet Amount ($)
          </label>
          <input
            id="limbo-bet"
            type="number"
            min="0.1"
            step="1"
            disabled={busy}
            value={betDollars}
            onChange={(e) => setBetDollars(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-white outline-none focus:border-cyan-500 disabled:opacity-50"
          />
          <div className="font-mono text-[11px] text-slate-400">
            Win Chance: <span className="text-cyan-300">{winChancePct}%</span>
          </div>
        </div>

        <div className="space-y-2">
          <label
            htmlFor="limbo-target"
            className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
          >
            Target Multiplier (1.01x – 1,000,000x)
          </label>
          <div className="flex gap-1.5">
            <input
              id="limbo-target"
              type="number"
              min="1.01"
              max="1000000"
              step="0.5"
              disabled={busy}
              value={targetInput}
              onChange={(e) => setTargetInput(e.target.value)}
              className="w-28 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono text-sm text-white outline-none focus:border-cyan-500 disabled:opacity-50"
            />
            {[2, 5, 10, 100].map((p) => (
              <button
                key={p}
                type="button"
                disabled={busy}
                onClick={() => setTargetInput(p.toFixed(2))}
                className="flex-1 cursor-pointer rounded-lg bg-slate-800 py-1.5 font-mono text-xs font-bold text-slate-200 hover:bg-slate-700 disabled:opacity-40"
              >
                {p}x
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Target Payout</span>
            <span className="font-mono font-bold text-cyan-300">
              {formatMoney(
                Math.floor(toMinorUnits(Number.parseFloat(betDollars) || 0) * parsedTarget),
              )}
            </span>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handlePlay()}
            className="w-full cursor-pointer rounded-xl bg-cyan-400 py-3 text-sm font-black uppercase tracking-wider text-slate-950 transition hover:bg-cyan-300 disabled:opacity-50"
          >
            {busy ? "Launching..." : "Play Limbo"}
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
