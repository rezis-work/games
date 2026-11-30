"use client";

import {
  type BlackjackAction,
  type BlackjackConfig,
  type BlackjackPublicState,
  type BlackjackRendererHandle,
  mountBlackjackRenderer,
} from "@casino/game-blackjack";
import { type GameTransport, type RoundOutcome, toMinorUnits } from "@casino/game-sdk";
import { useEffect, useRef, useState } from "react";

interface BlackjackPanelProps {
  transport: GameTransport;
  muted: boolean;
  onRoundUpdate: (round: RoundOutcome<BlackjackPublicState>) => void;
}

export function BlackjackPanel({ transport, muted, onRoundUpdate }: BlackjackPanelProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<BlackjackRendererHandle | null>(null);
  const mutedRef = useRef(muted);

  const [betDollars, setBetDollars] = useState("25");
  const [round, setRound] = useState<RoundOutcome<BlackjackPublicState> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const controller = new AbortController();

    void mountBlackjackRenderer({
      container: host,
      signal: controller.signal,
    }).then(async (handle) => {
      if (controller.signal.aborted) {
        handle.destroy();
        return;
      }
      rendererRef.current = handle;
      handle.setMuted(mutedRef.current);

      const existing = await transport.getActiveRound<BlackjackPublicState>("blackjack");
      if (!controller.signal.aborted && existing) {
        setRound(existing);
        handle.syncState(existing.state);
      }
    });

    return () => {
      controller.abort();
      rendererRef.current?.destroy();
      rendererRef.current = null;
    };
  }, [transport]);

  useEffect(() => {
    mutedRef.current = muted;
    rendererRef.current?.setMuted(muted);
  }, [muted]);

  const isActive = round?.status === "active";

  const handleDeal = async () => {
    if (busy || isActive) return;
    setError(null);
    setBusy(true);
    try {
      const wager = toMinorUnits(Number.parseFloat(betDollars) || 0);
      const next = await transport.placeBet<BlackjackConfig, BlackjackPublicState>(
        "blackjack",
        wager,
        { decks: 6 },
      );
      setRound(next);
      rendererRef.current?.syncState(next.state);
      onRoundUpdate(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to deal Blackjack");
    } finally {
      setBusy(false);
    }
  };

  const handleAction = async (type: BlackjackAction["type"]) => {
    if (!round || !isActive || busy) return;
    setError(null);
    setBusy(true);
    try {
      const next = await transport.sendAction<BlackjackAction, BlackjackPublicState>(
        "blackjack",
        round.roundId,
        { type },
      );
      setRound(next);
      rendererRef.current?.syncState(next.state);
      onRoundUpdate(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : `Action "${type}" failed`);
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
            htmlFor="bj-bet"
            className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
          >
            Hand Bet ($)
          </label>
          <div className="flex gap-1.5">
            <input
              id="bj-bet"
              type="number"
              min="0.1"
              step="5"
              disabled={isActive}
              value={betDollars}
              onChange={(e) => setBetDollars(e.target.value)}
              className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-white outline-none focus:border-emerald-500 disabled:opacity-50"
            />
            {[10, 25, 100].map((v) => (
              <button
                key={v}
                type="button"
                disabled={isActive}
                onClick={() => setBetDollars(String(v))}
                className="cursor-pointer rounded-lg bg-slate-800 px-2.5 text-xs font-bold text-slate-200 hover:bg-slate-700 disabled:opacity-40"
              >
                ${v}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-end gap-2 md:col-span-2">
          {isActive && round ? (
            <>
              <button
                type="button"
                disabled={busy || !round.state.canHit}
                onClick={() => void handleAction("hit")}
                className="flex-1 cursor-pointer rounded-xl bg-emerald-500 py-3 text-sm font-black uppercase tracking-wider text-slate-950 transition hover:bg-emerald-400 disabled:opacity-40"
              >
                Hit
              </button>
              <button
                type="button"
                disabled={busy || !round.state.canStand}
                onClick={() => void handleAction("stand")}
                className="flex-1 cursor-pointer rounded-xl bg-amber-400 py-3 text-sm font-black uppercase tracking-wider text-slate-950 transition hover:bg-amber-300 disabled:opacity-40"
              >
                Stand
              </button>
              <button
                type="button"
                disabled={busy || !round.state.canDouble}
                onClick={() => void handleAction("double")}
                className="flex-1 cursor-pointer rounded-xl bg-cyan-500 py-3 text-sm font-black uppercase tracking-wider text-slate-950 transition hover:bg-cyan-400 disabled:opacity-40"
              >
                Double
              </button>
              <button
                type="button"
                disabled={busy || !round.state.canSplit}
                onClick={() => void handleAction("split")}
                className="flex-1 cursor-pointer rounded-xl bg-violet-500 py-3 text-sm font-black uppercase tracking-wider text-white transition hover:bg-violet-400 disabled:opacity-40"
              >
                Split
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={handleDeal}
              className="w-full cursor-pointer rounded-xl bg-emerald-500 py-3 text-sm font-black uppercase tracking-wider text-slate-950 transition hover:bg-emerald-400 disabled:opacity-50"
            >
              Deal Blackjack Hand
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
