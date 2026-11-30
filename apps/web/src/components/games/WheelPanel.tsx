"use client";

import { type GameTransport, type RoundOutcome, toMinorUnits } from "@casino/game-sdk";
import {
  WHEEL_RISK_OPTIONS,
  WHEEL_SEGMENT_OPTIONS,
  type WheelConfig,
  type WheelOutcome,
  type WheelRendererHandle,
  type WheelRisk,
  type WheelSegments,
  getWheelLayout,
  mountWheelRenderer,
} from "@casino/game-wheel";
import { useEffect, useRef, useState } from "react";

interface WheelPanelProps {
  transport: GameTransport;
  muted: boolean;
  onRoundComplete: (round: RoundOutcome<WheelOutcome>) => void;
}

export function WheelPanel({ transport, muted, onRoundComplete }: WheelPanelProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<WheelRendererHandle | null>(null);
  const mutedRef = useRef(muted);

  const [betDollars, setBetDollars] = useState("10");
  const [segments, setSegments] = useState<WheelSegments>(20);
  const [risk, setRisk] = useState<WheelRisk>("medium");
  const [spinning, setSpinning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const maxMult = Math.max(...getWheelLayout(segments, risk));

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const controller = new AbortController();

    void mountWheelRenderer({
      container: host,
      initialConfig: { segments: 20, risk: "medium" },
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
    rendererRef.current?.setConfig({ segments, risk });
  }, [segments, risk]);

  const handleSpin = async () => {
    if (spinning) return;
    setError(null);
    setSpinning(true);
    try {
      const wager = toMinorUnits(Number.parseFloat(betDollars) || 0);
      const round = await transport.placeBet<WheelConfig, WheelOutcome>("wheel", wager, {
        segments,
        risk,
      });
      await rendererRef.current?.spin(round.state);
      onRoundComplete(round);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to spin Wheel");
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
            htmlFor="wheel-bet"
            className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
          >
            Bet Amount ($)
          </label>
          <input
            id="wheel-bet"
            type="number"
            min="0.1"
            step="1"
            disabled={spinning}
            value={betDollars}
            onChange={(e) => setBetDollars(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-white outline-none focus:border-pink-500 disabled:opacity-50"
          />
          <div className="font-mono text-[11px] text-slate-400">
            Top Wedge: <span className="font-bold text-pink-300">{maxMult}x</span>
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Risk & Segments
          </div>
          <div className="flex gap-1.5">
            {WHEEL_RISK_OPTIONS.map((opt) => (
              <button
                key={opt}
                type="button"
                disabled={spinning}
                onClick={() => setRisk(opt)}
                className={`flex-1 cursor-pointer rounded-lg py-1.5 text-xs font-bold capitalize transition disabled:opacity-40 ${
                  risk === opt
                    ? "bg-pink-500 text-white"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                {opt}
              </button>
            ))}
          </div>
          <div className="flex gap-1.5">
            {WHEEL_SEGMENT_OPTIONS.map((s) => (
              <button
                key={s}
                type="button"
                disabled={spinning}
                onClick={() => setSegments(s)}
                className={`flex-1 cursor-pointer rounded-lg py-1 font-mono text-xs font-bold transition disabled:opacity-40 ${
                  segments === s
                    ? "bg-slate-200 text-slate-950"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col justify-end">
          <button
            type="button"
            disabled={spinning}
            onClick={handleSpin}
            className="w-full cursor-pointer rounded-xl bg-pink-500 py-3 text-sm font-black uppercase tracking-wider text-white transition hover:bg-pink-400 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {spinning ? "Spinning..." : "Spin Wheel"}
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
