"use client";

import {
  type BaccaratBets,
  type BaccaratConfig,
  type BaccaratOutcome,
  type BaccaratRendererHandle,
  mountBaccaratRenderer,
} from "@casino/game-baccarat";
import { type GameTransport, type RoundOutcome, formatMoney } from "@casino/game-sdk";
import { useEffect, useRef, useState } from "react";

interface BaccaratPanelProps {
  transport: GameTransport;
  muted: boolean;
  onRoundComplete: (round: RoundOutcome<BaccaratOutcome>) => void;
}

const CHIPS = [
  { label: "$1", value: 100, color: "bg-slate-600 border-slate-400" },
  { label: "$5", value: 500, color: "bg-rose-600 border-rose-300" },
  { label: "$25", value: 2500, color: "bg-emerald-600 border-emerald-300" },
  { label: "$100", value: 10000, color: "bg-amber-600 border-amber-300" },
] as const;

export function BaccaratPanel({ transport, muted, onRoundComplete }: BaccaratPanelProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<BaccaratRendererHandle | null>(null);
  const mutedRef = useRef(muted);

  const [chip, setChip] = useState<number>(500);
  const [bets, setBets] = useState<BaccaratBets>({ player: 0, banker: 1000, tie: 0 });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const controller = new AbortController();

    void mountBaccaratRenderer({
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

  const totalWager = bets.player + bets.banker + bets.tie;

  const addBet = (spot: keyof BaccaratBets) => {
    if (busy) return;
    setBets((prev) => ({ ...prev, [spot]: prev[spot] + chip }));
  };

  const clearBets = () => {
    if (busy) return;
    setBets({ player: 0, banker: 0, tie: 0 });
  };

  const handleDeal = async () => {
    if (busy || totalWager <= 0) return;
    setError(null);
    setBusy(true);
    try {
      const round = await transport.placeBet<BaccaratConfig, BaccaratOutcome>(
        "baccarat",
        totalWager,
        { bets },
      );
      await rendererRef.current?.playDeal(round.state);
      onRoundComplete(round);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to deal Baccarat");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="relative h-[460px] w-full overflow-hidden rounded-2xl border border-slate-800 bg-[#051c16] shadow-2xl">
        <div ref={hostRef} className="h-full w-full" />
      </div>

      <div className="space-y-4 rounded-2xl border border-slate-800 bg-[#0f172a] p-4">
        {/* Betting Spots */}
        <div className="grid grid-cols-3 gap-3">
          <button
            type="button"
            disabled={busy}
            onClick={() => addBet("player")}
            className={`cursor-pointer rounded-xl border p-3 text-center transition disabled:opacity-50 ${
              bets.player > 0
                ? "border-blue-400 bg-blue-950/60 ring-1 ring-blue-400/50"
                : "border-blue-500/30 bg-blue-950/25 hover:bg-blue-950/45"
            }`}
          >
            <div className="text-xs font-black uppercase tracking-wider text-blue-300">Player</div>
            <div className="font-mono text-[11px] text-slate-400">Pays 2.00x (1:1)</div>
            <div className="mt-1.5 font-mono text-sm font-black text-white">
              {formatMoney(bets.player)}
            </div>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => addBet("tie")}
            className={`cursor-pointer rounded-xl border p-3 text-center transition disabled:opacity-50 ${
              bets.tie > 0
                ? "border-emerald-400 bg-emerald-950/60 ring-1 ring-emerald-400/50"
                : "border-emerald-500/30 bg-emerald-950/25 hover:bg-emerald-950/45"
            }`}
          >
            <div className="text-xs font-black uppercase tracking-wider text-emerald-300">Tie</div>
            <div className="font-mono text-[11px] text-slate-400">Pays 9.00x (8:1)</div>
            <div className="mt-1.5 font-mono text-sm font-black text-white">
              {formatMoney(bets.tie)}
            </div>
          </button>

          <button
            type="button"
            disabled={busy}
            onClick={() => addBet("banker")}
            className={`cursor-pointer rounded-xl border p-3 text-center transition disabled:opacity-50 ${
              bets.banker > 0
                ? "border-rose-400 bg-rose-950/60 ring-1 ring-rose-400/50"
                : "border-rose-500/30 bg-rose-950/25 hover:bg-rose-950/45"
            }`}
          >
            <div className="text-xs font-black uppercase tracking-wider text-rose-300">Banker</div>
            <div className="font-mono text-[11px] text-slate-400">Pays 1.95x (0.95:1)</div>
            <div className="mt-1.5 font-mono text-sm font-black text-white">
              {formatMoney(bets.banker)}
            </div>
          </button>
        </div>

        {/* Chip Selector & Action Row */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Chip
            </span>
            {CHIPS.map((c) => {
              const active = chip === c.value;
              return (
                <button
                  key={c.value}
                  type="button"
                  disabled={busy}
                  onClick={() => setChip(c.value)}
                  className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border-2 font-mono text-[11px] font-black text-white transition disabled:opacity-40 ${c.color} ${
                    active ? "scale-110 ring-2 ring-amber-300" : "opacity-75 hover:opacity-100"
                  }`}
                >
                  {c.label}
                </button>
              );
            })}
            <button
              type="button"
              disabled={busy}
              onClick={clearBets}
              className="ml-1 cursor-pointer rounded-lg border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-bold text-slate-300 hover:bg-slate-800 disabled:opacity-40"
            >
              Clear
            </button>
          </div>

          <div className="flex items-center gap-3">
            <div className="text-right">
              <div className="text-[10px] uppercase tracking-wider text-slate-400">Total Bet</div>
              <div className="font-mono text-sm font-black text-amber-300">
                {formatMoney(totalWager)}
              </div>
            </div>
            <button
              type="button"
              disabled={busy || totalWager <= 0}
              onClick={() => void handleDeal()}
              className="cursor-pointer rounded-xl bg-emerald-500 px-7 py-3 text-sm font-black uppercase tracking-wider text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
            >
              {busy ? "Dealing..." : "Deal Cards"}
            </button>
          </div>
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
