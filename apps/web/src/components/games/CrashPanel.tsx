"use client";

import {
  type CrashConfig,
  type CrashOutcome,
  type CrashRendererHandle,
  mountCrashRenderer,
} from "@casino/game-crash";
import { type GameTransport, type RoundOutcome, formatMoney, toMinorUnits } from "@casino/game-sdk";
import { useEffect, useRef, useState } from "react";

interface CrashPanelProps {
  transport: GameTransport;
  muted: boolean;
  onRoundComplete: (round: RoundOutcome<CrashOutcome>) => void;
}

export function CrashPanel({ transport, muted, onRoundComplete }: CrashPanelProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<CrashRendererHandle | null>(null);
  const mutedRef = useRef(muted);

  const [betDollars, setBetDollars] = useState("10");
  const [targetInput, setTargetInput] = useState("2.00");
  const [flying, setFlying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const parsedTarget = Math.max(1.01, Math.min(1000, Number.parseFloat(targetInput) || 2));

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const controller = new AbortController();

    void mountCrashRenderer({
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
    rendererRef.current?.setTargetMultiplier(parsedTarget);
  }, [parsedTarget]);

  const handleLaunch = async () => {
    if (flying) return;
    setError(null);
    setFlying(true);
    try {
      const wager = toMinorUnits(Number.parseFloat(betDollars) || 0);
      const round = await transport.placeBet<CrashConfig, CrashOutcome>("crash", wager, {
        targetMultiplier: parsedTarget,
      });
      await rendererRef.current?.playFlight(round.state);
      onRoundComplete(round);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to launch Crash round");
    } finally {
      setFlying(false);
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
            htmlFor="crash-bet"
            className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
          >
            Bet Amount ($)
          </label>
          <input
            id="crash-bet"
            type="number"
            min="0.1"
            step="1"
            disabled={flying}
            value={betDollars}
            onChange={(e) => setBetDollars(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-white outline-none focus:border-amber-500 disabled:opacity-50"
          />
        </div>

        <div className="space-y-2">
          <label
            htmlFor="crash-target"
            className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
          >
            Auto Cashout Multiplier (x)
          </label>
          <div className="flex gap-1.5">
            <input
              id="crash-target"
              type="number"
              min="1.01"
              max="1000"
              step="0.1"
              disabled={flying}
              value={targetInput}
              onChange={(e) => setTargetInput(e.target.value)}
              className="w-24 rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-2 font-mono text-sm text-white outline-none focus:border-amber-500 disabled:opacity-50"
            />
            {[1.5, 2, 5, 10].map((preset) => (
              <button
                key={preset}
                type="button"
                disabled={flying}
                onClick={() => setTargetInput(preset.toFixed(2))}
                className="flex-1 cursor-pointer rounded-lg bg-slate-800 py-1.5 font-mono text-xs font-bold text-slate-200 hover:bg-slate-700 disabled:opacity-40"
              >
                {preset}x
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Target Win Payout</span>
            <span className="font-mono font-bold text-amber-300">
              {formatMoney(
                Math.floor(toMinorUnits(Number.parseFloat(betDollars) || 0) * parsedTarget),
              )}
            </span>
          </div>
          <button
            type="button"
            disabled={flying}
            onClick={handleLaunch}
            className="w-full cursor-pointer rounded-xl bg-amber-500 py-3 text-sm font-black uppercase tracking-wider text-slate-950 transition hover:bg-amber-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {flying ? "Rocket Flying..." : "Launch Rocket"}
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
