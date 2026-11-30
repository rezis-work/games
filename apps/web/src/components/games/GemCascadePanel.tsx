"use client";

import {
  type GemCascadeConfig,
  type GemCascadeOutcome,
  type GemCascadeRendererHandle,
  mountGemCascadeRenderer,
} from "@casino/game-gem-cascade";
import { type GameTransport, type RoundOutcome, formatMoney, toMinorUnits } from "@casino/game-sdk";
import { useEffect, useRef, useState } from "react";

interface GemCascadePanelProps {
  transport: GameTransport;
  muted: boolean;
  onRoundComplete: (round: RoundOutcome<GemCascadeOutcome>) => void;
}

export function GemCascadePanel({ transport, muted, onRoundComplete }: GemCascadePanelProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<GemCascadeRendererHandle | null>(null);
  const mutedRef = useRef(muted);

  const [betDollars, setBetDollars] = useState("10");
  const [busy, setBusy] = useState(false);
  const [lastSummary, setLastSummary] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const controller = new AbortController();

    void mountGemCascadeRenderer({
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
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const wager = toMinorUnits(Number.parseFloat(betDollars) || 0);
      const round = await transport.placeBet<GemCascadeConfig, GemCascadeOutcome>(
        "gem-cascade",
        wager,
        {},
      );
      await rendererRef.current?.playSpin(round.state);
      const cascades = round.state.cascades.length;
      setLastSummary(
        cascades > 0
          ? `${cascades} Cascade${cascades > 1 ? "s" : ""} • Max ${round.state.maxComboReached}x Combo • Won ${formatMoney(round.payout)}`
          : "No 8+ cluster match — spin again!",
      );
      onRoundComplete(round);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to spin Gem Cascade");
    } finally {
      setBusy(false);
    }
  };

  const wagerMinor = toMinorUnits(Number.parseFloat(betDollars) || 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="relative h-[460px] w-full overflow-hidden rounded-2xl border border-slate-800 bg-[#0b0a1a] shadow-2xl">
        <div ref={hostRef} className="h-full w-full" />
      </div>

      <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-800 bg-[#0f172a] p-4 md:grid-cols-3">
        <div className="space-y-2">
          <label
            htmlFor="gem-cascade-bet"
            className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
          >
            Spin Bet ($)
          </label>
          <div className="flex gap-1.5">
            <input
              id="gem-cascade-bet"
              type="number"
              min="0.1"
              step="1"
              disabled={busy}
              value={betDollars}
              onChange={(e) => setBetDollars(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-white outline-none focus:border-purple-400 disabled:opacity-50"
            />
            {[5, 10, 25].map((p) => (
              <button
                key={p}
                type="button"
                disabled={busy}
                onClick={() => setBetDollars(String(p))}
                className="cursor-pointer rounded-lg bg-slate-800 px-2.5 font-mono text-xs font-bold text-slate-300 hover:bg-slate-700 disabled:opacity-40"
              >
                ${p}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col justify-center space-y-1 text-xs">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Scatter-Pays Tumble Mechanics
          </div>
          <p className="text-slate-400">
            {lastSummary ??
              "8+ matching gems anywhere explode & tumble! Combo climbs 1x → 2x → 3x → 5x → 8x → 12x."}
          </p>
        </div>

        <div className="flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Max Spin Win (2,500x)</span>
            <span className="font-mono font-bold text-purple-300">
              {formatMoney(Math.floor(wagerMinor * 2500))}
            </span>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSpin()}
            className="w-full cursor-pointer rounded-xl bg-purple-500 py-3 text-sm font-black uppercase tracking-wider text-white transition hover:bg-purple-400 disabled:opacity-50"
          >
            {busy ? "Cascading..." : "Drop Gems"}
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
