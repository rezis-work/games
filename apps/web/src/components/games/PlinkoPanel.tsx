"use client";

import {
  PLINKO_RISK_OPTIONS,
  PLINKO_ROW_OPTIONS,
  type PlinkoConfig,
  type PlinkoOutcome,
  type PlinkoRendererHandle,
  type PlinkoRisk,
  type PlinkoRows,
  getPlinkoMultipliers,
  mountPlinkoRenderer,
} from "@casino/game-plinko";
import { type GameTransport, type RoundOutcome, toMinorUnits } from "@casino/game-sdk";
import { useEffect, useRef, useState } from "react";

interface PlinkoPanelProps {
  transport: GameTransport;
  muted: boolean;
  onRoundComplete: (round: RoundOutcome<PlinkoOutcome>) => void;
}

export function PlinkoPanel({ transport, muted, onRoundComplete }: PlinkoPanelProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<PlinkoRendererHandle | null>(null);
  const mutedRef = useRef(muted);

  const [betDollars, setBetDollars] = useState("10");
  const [rows, setRows] = useState<PlinkoRows>(12);
  const [risk, setRisk] = useState<PlinkoRisk>("medium");
  const [activeDrops, setActiveDrops] = useState(0);
  const [error, setError] = useState<string | null>(null);

  const edgeMax = getPlinkoMultipliers(rows, risk)[0] ?? 1;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const controller = new AbortController();

    void mountPlinkoRenderer({
      container: host,
      initialConfig: { rows: 12, risk: "medium" },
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
    rendererRef.current?.setConfig({ rows, risk });
  }, [rows, risk]);

  const dropSingleBall = async () => {
    setError(null);
    setActiveDrops((n) => n + 1);
    try {
      const wager = toMinorUnits(Number.parseFloat(betDollars) || 0);
      const round = await transport.placeBet<PlinkoConfig, PlinkoOutcome>("plinko", wager, {
        rows,
        risk,
      });
      await rendererRef.current?.dropBall(round.state);
      onRoundComplete(round);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to drop Plinko ball");
    } finally {
      setActiveDrops((n) => Math.max(0, n - 1));
    }
  };

  const handleMultiDrop = () => {
    for (let i = 0; i < 5; i++) {
      window.setTimeout(() => {
        void dropSingleBall();
      }, i * 140);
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
            htmlFor="plinko-bet"
            className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
          >
            Bet Per Ball ($)
          </label>
          <input
            id="plinko-bet"
            type="number"
            min="0.1"
            step="1"
            value={betDollars}
            onChange={(e) => setBetDollars(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-white outline-none focus:border-violet-500"
          />
          <div className="font-mono text-[11px] text-slate-400">
            Max Edge: <span className="font-bold text-violet-300">{edgeMax}x</span>
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Risk & Rows
          </div>
          <div className="flex gap-1.5">
            {PLINKO_RISK_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                disabled={activeDrops > 0}
                onClick={() => setRisk(opt)}
                className={`flex-1 cursor-pointer rounded-lg py-1.5 text-xs font-bold capitalize transition disabled:opacity-40 ${
                  risk === opt
                    ? "bg-violet-500 text-white"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
          <div className="flex gap-1.5">
            {PLINKO_ROW_OPTIONS.map((r) => (
              <button
                key={r}
                type="button"
                disabled={activeDrops > 0}
                onClick={() => setRows(r)}
                className={`flex-1 cursor-pointer rounded-lg py-1 font-mono text-xs font-bold transition disabled:opacity-40 ${
                  rows === r
                    ? "bg-slate-200 text-slate-950"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                {r}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col justify-end gap-2">
          <button
            type="button"
            onClick={() => void dropSingleBall()}
            className="w-full cursor-pointer rounded-xl bg-violet-500 py-2.5 text-sm font-black uppercase tracking-wider text-white transition hover:bg-violet-400"
          >
            Drop Ball {activeDrops > 0 ? `(${activeDrops} active)` : ""}
          </button>
          <button
            type="button"
            onClick={handleMultiDrop}
            className="w-full cursor-pointer rounded-lg border border-violet-500/40 bg-violet-500/15 py-1.5 text-xs font-bold uppercase tracking-wider text-violet-200 transition hover:bg-violet-500/25"
          >
            Drop 5× Burst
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
