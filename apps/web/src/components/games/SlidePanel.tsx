"use client";

import { type GameTransport, type RoundOutcome, formatMoney, toMinorUnits } from "@casino/game-sdk";
import {
  type SlideConfig,
  type SlideOutcome,
  type SlideRendererHandle,
  type SlideRisk,
  getSlideTiers,
  mountSlideRenderer,
} from "@casino/game-slide";
import { useEffect, useRef, useState } from "react";

interface SlidePanelProps {
  transport: GameTransport;
  muted: boolean;
  onRoundComplete: (round: RoundOutcome<SlideOutcome>) => void;
}

const RISKS: readonly { id: SlideRisk; label: string; maxMult: string }[] = [
  { id: "classic", label: "Classic", maxMult: "25x" },
  { id: "standard", label: "Standard", maxMult: "100x" },
  { id: "high", label: "High Vault", maxMult: "250x" },
];

export function SlidePanel({ transport, muted, onRoundComplete }: SlidePanelProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<SlideRendererHandle | null>(null);
  const mutedRef = useRef(muted);

  const [betDollars, setBetDollars] = useState("10");
  const [risk, setRisk] = useState<SlideRisk>("standard");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const controller = new AbortController();

    void mountSlideRenderer({
      container: host,
      initialRisk: "standard",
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

  const handleRiskChange = (next: SlideRisk) => {
    if (busy) return;
    setRisk(next);
    rendererRef.current?.setRisk(next);
  };

  const handleSpin = async () => {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const wager = toMinorUnits(Number.parseFloat(betDollars) || 0);
      const round = await transport.placeBet<SlideConfig, SlideOutcome>("slide", wager, {
        risk,
      });
      await rendererRef.current?.playSlide(round.state);
      onRoundComplete(round);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to spin Prize Slide");
    } finally {
      setBusy(false);
    }
  };

  const tiers = getSlideTiers(risk);
  const maxTier = tiers[tiers.length - 1]!;
  const wagerMinor = toMinorUnits(Number.parseFloat(betDollars) || 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="relative h-[460px] w-full overflow-hidden rounded-2xl border border-slate-800 bg-[#090e1c] shadow-2xl">
        <div ref={hostRef} className="h-full w-full" />
      </div>

      <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-800 bg-[#0f172a] p-4 md:grid-cols-3">
        <div className="space-y-2">
          <label
            htmlFor="slide-bet"
            className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
          >
            Bet Amount ($)
          </label>
          <div className="flex gap-1.5">
            <input
              id="slide-bet"
              type="number"
              min="0.1"
              step="1"
              disabled={busy}
              value={betDollars}
              onChange={(e) => setBetDollars(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-white outline-none focus:border-amber-400 disabled:opacity-50"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                setBetDollars(Math.max(0.1, (Number.parseFloat(betDollars) || 0) / 2).toFixed(2))
              }
              className="cursor-pointer rounded-lg bg-slate-800 px-2.5 text-xs font-bold text-slate-300 hover:bg-slate-700 disabled:opacity-40"
            >
              ½
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setBetDollars(((Number.parseFloat(betDollars) || 0) * 2).toFixed(2))}
              className="cursor-pointer rounded-lg bg-slate-800 px-2.5 text-xs font-bold text-slate-300 hover:bg-slate-700 disabled:opacity-40"
            >
              2×
            </button>
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Case Tier Volatility
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {RISKS.map((r) => {
              const active = risk === r.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  disabled={busy}
                  onClick={() => handleRiskChange(r.id)}
                  className={`cursor-pointer rounded-lg border px-2 py-2 text-center transition disabled:opacity-40 ${
                    active
                      ? "border-amber-400/70 bg-amber-500/20 text-amber-200"
                      : "border-slate-700 bg-slate-900 text-slate-300 hover:bg-slate-800"
                  }`}
                >
                  <div className="text-xs font-bold">{r.label}</div>
                  <div className="font-mono text-[10px] text-amber-300/90">Max {r.maxMult}</div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Top Jackpot ({maxTier.label})</span>
            <span className="font-mono font-bold text-amber-300">
              {formatMoney(Math.floor(wagerMinor * maxTier.multiplier))}
            </span>
          </div>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleSpin()}
            className="w-full cursor-pointer rounded-xl bg-amber-400 py-3 text-sm font-black uppercase tracking-wider text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
          >
            {busy ? "Sliding Ribbon..." : "Spin Case Ribbon"}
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
