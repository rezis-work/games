"use client";

import {
  type ScratchCardConfig,
  type ScratchCardOutcome,
  type ScratchCardRendererHandle,
  mountScratchCardRenderer,
} from "@casino/game-scratch-card";
import { type GameTransport, type RoundOutcome, formatMoney, toMinorUnits } from "@casino/game-sdk";
import { useEffect, useRef, useState } from "react";

interface ScratchCardPanelProps {
  transport: GameTransport;
  muted: boolean;
  onRoundComplete: (round: RoundOutcome<ScratchCardOutcome>) => void;
}

export function ScratchCardPanel({ transport, muted, onRoundComplete }: ScratchCardPanelProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<ScratchCardRendererHandle | null>(null);
  const mutedRef = useRef(muted);

  const [betDollars, setBetDollars] = useState("10");
  const [phase, setPhase] = useState<"idle" | "buying" | "scratching" | "revealing">("idle");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const controller = new AbortController();

    void mountScratchCardRenderer({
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

  const handleBuyTicket = async () => {
    if (phase !== "idle") return;
    setError(null);
    setPhase("buying");
    try {
      const wager = toMinorUnits(Number.parseFloat(betDollars) || 0);
      const round = await transport.placeBet<ScratchCardConfig, ScratchCardOutcome>(
        "scratch-card",
        wager,
        { ticket: "gold" },
      );
      setPhase("scratching");
      rendererRef.current?.loadTicket(round.state, () => {
        setPhase("idle");
        onRoundComplete(round);
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to buy Gold Scratch Card");
      setPhase("idle");
    }
  };

  const handleRevealAll = async () => {
    if (phase !== "scratching") return;
    setPhase("revealing");
    await rendererRef.current?.revealAll();
  };

  const wagerMinor = toMinorUnits(Number.parseFloat(betDollars) || 0);

  return (
    <div className="flex flex-col gap-4">
      <div className="relative h-[460px] w-full overflow-hidden rounded-2xl border border-slate-800 bg-[#0b0f1c] shadow-2xl">
        <div ref={hostRef} className="h-full w-full cursor-pointer select-none" />
      </div>

      <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-800 bg-[#0f172a] p-4 md:grid-cols-3">
        <div className="space-y-2">
          <label
            htmlFor="scratch-bet"
            className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
          >
            Ticket Price ($)
          </label>
          <div className="flex gap-1.5">
            <input
              id="scratch-bet"
              type="number"
              min="0.1"
              step="1"
              disabled={phase !== "idle"}
              value={betDollars}
              onChange={(e) => setBetDollars(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-white outline-none focus:border-amber-400 disabled:opacity-50"
            />
            {[5, 10, 25].map((preset) => (
              <button
                key={preset}
                type="button"
                disabled={phase !== "idle"}
                onClick={() => setBetDollars(String(preset))}
                className="cursor-pointer rounded-lg bg-slate-800 px-2.5 font-mono text-xs font-bold text-slate-300 hover:bg-slate-700 disabled:opacity-40"
              >
                ${preset}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col justify-center space-y-1 text-xs text-slate-300">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            How to Play
          </div>
          <p className="text-slate-400">
            Drag your mouse or tap cells to peel off the gold foil. Match{" "}
            <span className="font-bold text-amber-300">3 identical symbols</span> anywhere to win up
            to <span className="font-mono font-bold text-amber-300">500x</span>.
          </p>
        </div>

        <div className="flex flex-col justify-between gap-2">
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span>Grand Vault Prize (500x)</span>
            <span className="font-mono font-bold text-amber-300">
              {formatMoney(Math.floor(wagerMinor * 500))}
            </span>
          </div>

          {phase === "scratching" || phase === "revealing" ? (
            <button
              type="button"
              disabled={phase === "revealing"}
              onClick={() => void handleRevealAll()}
              className="w-full cursor-pointer rounded-xl bg-emerald-400 py-3 text-sm font-black uppercase tracking-wider text-slate-950 transition hover:bg-emerald-300 disabled:opacity-50"
            >
              {phase === "revealing" ? "Revealing..." : "Scratch All Foil"}
            </button>
          ) : (
            <button
              type="button"
              disabled={phase === "buying"}
              onClick={() => void handleBuyTicket()}
              className="w-full cursor-pointer rounded-xl bg-amber-400 py-3 text-sm font-black uppercase tracking-wider text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
            >
              {phase === "buying" ? "Printing Ticket..." : "Buy Gold Ticket"}
            </button>
          )}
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
