"use client";

import {
  KENO_BOARD_SIZE,
  KENO_MAX_PICKS,
  KENO_RISK_OPTIONS,
  type KenoConfig,
  type KenoOutcome,
  type KenoRendererHandle,
  type KenoRisk,
  mountKenoRenderer,
} from "@casino/game-keno";
import { type GameTransport, type RoundOutcome, toMinorUnits } from "@casino/game-sdk";
import { useCallback, useEffect, useRef, useState } from "react";

interface KenoPanelProps {
  transport: GameTransport;
  muted: boolean;
  onRoundComplete: (round: RoundOutcome<KenoOutcome>) => void;
}

export function KenoPanel({ transport, muted, onRoundComplete }: KenoPanelProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<KenoRendererHandle | null>(null);
  const mutedRef = useRef(muted);

  const [betDollars, setBetDollars] = useState("10");
  const [picks, setPicks] = useState<number[]>([4, 12, 19, 27, 34]);
  const [risk, setRisk] = useState<KenoRisk>("medium");
  const [drawing, setDrawing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleNumber = useCallback((num: number) => {
    setPicks((prev) => {
      if (prev.includes(num)) {
        return prev.filter((n) => n !== num);
      }
      if (prev.length >= KENO_MAX_PICKS) {
        return prev;
      }
      return [...prev, num].sort((a, b) => a - b);
    });
  }, []);

  const toggleRef = useRef(toggleNumber);
  useEffect(() => {
    toggleRef.current = toggleNumber;
  }, [toggleNumber]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const controller = new AbortController();

    void mountKenoRenderer({
      container: host,
      initialPicks: [4, 12, 19, 27, 34],
      initialRisk: "medium",
      onToggleNumber: (n) => toggleRef.current(n),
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
    rendererRef.current?.setSelection(picks, risk);
  }, [picks, risk]);

  const handleQuickPick = () => {
    if (drawing) return;
    const pool = Array.from({ length: KENO_BOARD_SIZE }, (_, i) => i + 1);
    const chosen: number[] = [];
    const targetCount = Math.max(1, picks.length || 5);
    while (chosen.length < targetCount && pool.length > 0) {
      const idx = Math.floor(Math.random() * pool.length);
      chosen.push(pool.splice(idx, 1)[0]!);
    }
    setPicks(chosen.sort((a, b) => a - b));
  };

  const handlePlay = async () => {
    if (drawing || picks.length === 0) return;
    setError(null);
    setDrawing(true);
    try {
      const wager = toMinorUnits(Number.parseFloat(betDollars) || 0);
      const round = await transport.placeBet<KenoConfig, KenoOutcome>("keno", wager, {
        picks,
        risk,
      });
      await rendererRef.current?.playDraw(round.state);
      onRoundComplete(round);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to draw Keno");
    } finally {
      setDrawing(false);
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
            htmlFor="keno-bet"
            className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
          >
            Bet Amount ($)
          </label>
          <input
            id="keno-bet"
            type="number"
            min="0.1"
            step="1"
            disabled={drawing}
            value={betDollars}
            onChange={(e) => setBetDollars(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-white outline-none focus:border-teal-500 disabled:opacity-50"
          />
          <div className="font-mono text-[11px] text-slate-400">
            Selected: <span className="font-bold text-teal-300">{picks.length}/10</span>
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Risk & Board Tools
          </div>
          <div className="flex gap-1.5">
            {KENO_RISK_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                disabled={drawing}
                onClick={() => setRisk(opt)}
                className={`flex-1 cursor-pointer rounded-lg py-1.5 text-xs font-bold capitalize transition disabled:opacity-40 ${
                  risk === opt
                    ? "bg-teal-500 text-slate-950"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
          <div className="flex gap-1.5">
            <button
              type="button"
              disabled={drawing}
              onClick={handleQuickPick}
              className="flex-1 cursor-pointer rounded-lg bg-slate-800 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40"
            >
              Auto Pick
            </button>
            <button
              type="button"
              disabled={drawing}
              onClick={() => setPicks([])}
              className="flex-1 cursor-pointer rounded-lg bg-slate-800 py-1.5 text-xs font-semibold text-slate-200 hover:bg-slate-700 disabled:opacity-40"
            >
              Clear Board
            </button>
          </div>
        </div>

        <div className="flex flex-col justify-end">
          <button
            type="button"
            disabled={drawing || picks.length === 0}
            onClick={handlePlay}
            className="w-full cursor-pointer rounded-xl bg-teal-500 py-3 text-sm font-black uppercase tracking-wider text-slate-950 transition hover:bg-teal-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {drawing ? "Drawing..." : picks.length === 0 ? "Pick Numbers First" : "Draw 10 Numbers"}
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
