"use client";

import {
  type DiceConfig,
  type DiceDirection,
  type DiceOutcome,
  type DiceRendererHandle,
  calculateDiceMultiplier,
  calculateDiceWinChance,
  mountDiceRenderer,
} from "@casino/game-dice";
import { type GameTransport, type RoundOutcome, formatMoney, toMinorUnits } from "@casino/game-sdk";
import { useEffect, useRef, useState } from "react";

interface DicePanelProps {
  transport: GameTransport;
  muted: boolean;
  onRoundComplete: (round: RoundOutcome<DiceOutcome>) => void;
}

export function DicePanel({ transport, muted, onRoundComplete }: DicePanelProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<DiceRendererHandle | null>(null);
  const mutedRef = useRef(muted);

  const [betDollars, setBetDollars] = useState("10");
  const [target, setTarget] = useState(50);
  const [direction, setDirection] = useState<DiceDirection>("over");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const multiplier = calculateDiceMultiplier(target, direction);
  const winChance = (calculateDiceWinChance(target, direction) * 100).toFixed(2);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const controller = new AbortController();

    void mountDiceRenderer({
      container: host,
      initialConfig: { target: 50, direction: "over" },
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
    rendererRef.current?.setConfig({ target, direction });
  }, [target, direction]);

  const handleRoll = async () => {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const wager = toMinorUnits(Number.parseFloat(betDollars) || 0);
      const config: DiceConfig = { target, direction };
      const round = await transport.placeBet<DiceConfig, DiceOutcome>("dice", wager, config);
      await rendererRef.current?.playRoll(round.state);
      onRoundComplete(round);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to roll dice");
    } finally {
      setBusy(false);
    }
  };

  const adjustBet = (factor: number) => {
    const current = Number.parseFloat(betDollars) || 1;
    setBetDollars(Math.max(0.1, Math.round(current * factor * 100) / 100).toString());
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="relative h-[440px] w-full overflow-hidden rounded-2xl border border-slate-800 bg-[#0f172a] shadow-2xl">
        <div ref={hostRef} className="h-full w-full" />
      </div>

      <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-800 bg-[#0f172a] p-4 md:grid-cols-3">
        {/* Bet Amount */}
        <div className="space-y-2">
          <label
            htmlFor="dice-bet"
            className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
          >
            Bet Amount ($)
          </label>
          <div className="flex gap-1.5">
            <input
              id="dice-bet"
              type="number"
              min="0.1"
              step="1"
              value={betDollars}
              onChange={(e) => setBetDollars(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-white outline-none focus:border-emerald-500"
            />
            <button
              type="button"
              onClick={() => adjustBet(0.5)}
              className="cursor-pointer rounded-lg bg-slate-800 px-2.5 text-xs font-bold text-slate-200 hover:bg-slate-700"
            >
              ½
            </button>
            <button
              type="button"
              onClick={() => adjustBet(2)}
              className="cursor-pointer rounded-lg bg-slate-800 px-2.5 text-xs font-bold text-slate-200 hover:bg-slate-700"
            >
              2×
            </button>
          </div>
        </div>

        {/* Target & Direction */}
        <div className="space-y-2">
          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-slate-400">
            <span>Target: {target.toFixed(0)}</span>
            <button
              type="button"
              onClick={() => setDirection((d) => (d === "over" ? "under" : "over"))}
              className="cursor-pointer rounded bg-slate-800 px-2 py-0.5 text-[10px] text-emerald-300 hover:bg-slate-700"
            >
              {direction === "over" ? "Roll Over ⇄" : "Roll Under ⇄"}
            </button>
          </div>
          <input
            type="range"
            min={2}
            max={98}
            step={1}
            value={target}
            onChange={(e) => setTarget(Number(e.target.value))}
            className="w-full accent-emerald-500"
          />
          <div className="flex justify-between font-mono text-[11px] text-slate-400">
            <span>Chance: {winChance}%</span>
            <span className="text-emerald-400">Payout: {multiplier.toFixed(4)}x</span>
          </div>
        </div>

        {/* Roll CTA */}
        <div className="flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Est. Win Payout</span>
            <span className="font-mono font-bold text-emerald-300">
              {formatMoney(
                Math.floor(toMinorUnits(Number.parseFloat(betDollars) || 0) * multiplier),
              )}
            </span>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={handleRoll}
            className="w-full cursor-pointer rounded-xl bg-emerald-500 py-3 text-sm font-black uppercase tracking-wider text-slate-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? "Rolling..." : "Roll Dice"}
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
