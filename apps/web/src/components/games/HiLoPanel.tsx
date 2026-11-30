"use client";

import {
  type HiLoAction,
  type HiLoConfig,
  type HiLoGuess,
  type HiLoPublicState,
  type HiLoRendererHandle,
  mountHiLoRenderer,
} from "@casino/game-hilo";
import {
  type GameTransport,
  type RoundOutcome,
  calculatePayout,
  formatMoney,
  toMinorUnits,
} from "@casino/game-sdk";
import { useEffect, useRef, useState } from "react";

interface HiLoPanelProps {
  transport: GameTransport;
  muted: boolean;
  onRoundUpdate: (round: RoundOutcome<HiLoPublicState>) => void;
}

export function HiLoPanel({ transport, muted, onRoundUpdate }: HiLoPanelProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<HiLoRendererHandle | null>(null);
  const mutedRef = useRef(muted);

  const [betDollars, setBetDollars] = useState("10");
  const [round, setRound] = useState<RoundOutcome<HiLoPublicState> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const controller = new AbortController();

    void mountHiLoRenderer({
      container: host,
      signal: controller.signal,
    }).then(async (handle) => {
      if (controller.signal.aborted) {
        handle.destroy();
        return;
      }
      rendererRef.current = handle;
      handle.setMuted(mutedRef.current);

      const existing = await transport.getActiveRound<HiLoPublicState>("hilo");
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
  const publicState = round?.state ?? null;
  const cashoutPayout =
    isActive && round && publicState && publicState.streak > 0
      ? calculatePayout(round.wager, publicState.currentMultiplier)
      : 0;

  const handleStart = async () => {
    if (busy || isActive) return;
    setError(null);
    setBusy(true);
    try {
      const wager = toMinorUnits(Number.parseFloat(betDollars) || 0);
      const started = await transport.placeBet<HiLoConfig, HiLoPublicState>("hilo", wager, {});
      await rendererRef.current?.playTransition(started.state, "skip");
      setRound(started);
      onRoundUpdate(started);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to start Hi-Lo round");
    } finally {
      setBusy(false);
    }
  };

  const handleGuess = async (choice: HiLoGuess) => {
    if (busy || !isActive || !round) return;
    setError(null);
    setBusy(true);
    try {
      const next = await transport.sendAction<HiLoAction, HiLoPublicState>("hilo", round.roundId, {
        type: "guess",
        choice,
      });
      await rendererRef.current?.playTransition(next.state, "guess");
      setRound(next);
      onRoundUpdate(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Hi-Lo prediction failed");
    } finally {
      setBusy(false);
    }
  };

  const handleSkip = async () => {
    if (busy || !isActive || !round) return;
    setError(null);
    setBusy(true);
    try {
      const next = await transport.sendAction<HiLoAction, HiLoPublicState>("hilo", round.roundId, {
        type: "skip",
      });
      await rendererRef.current?.playTransition(next.state, "skip");
      setRound(next);
      onRoundUpdate(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Skip failed");
    } finally {
      setBusy(false);
    }
  };

  const handleCashout = async () => {
    if (busy || !isActive || !round || !publicState || publicState.streak <= 0) return;
    setError(null);
    setBusy(true);
    try {
      const settled = await transport.sendAction<HiLoAction, HiLoPublicState>(
        "hilo",
        round.roundId,
        { type: "cashout" },
      );
      await rendererRef.current?.playTransition(settled.state, "cashout");
      setRound(settled);
      onRoundUpdate(settled);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cashout failed");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="relative h-[460px] w-full overflow-hidden rounded-2xl border border-slate-800 bg-[#0b1024] shadow-2xl">
        <div ref={hostRef} className="h-full w-full" />
      </div>

      <div className="space-y-4 rounded-2xl border border-slate-800 bg-[#0f172a] p-4">
        {!isActive ? (
          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="space-y-2">
              <label
                htmlFor="hilo-bet"
                className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
              >
                Bet Amount ($)
              </label>
              <div className="flex gap-1.5">
                <input
                  id="hilo-bet"
                  type="number"
                  min="0.1"
                  step="1"
                  disabled={busy}
                  value={betDollars}
                  onChange={(e) => setBetDollars(e.target.value)}
                  className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-white outline-none focus:border-indigo-400 disabled:opacity-50"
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

            <div className="flex flex-col justify-center text-xs text-slate-400">
              <div className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                Streak Rules
              </div>
              <p>
                Ace is low (<span className="font-mono text-indigo-300">1</span>), King is high (
                <span className="font-mono text-indigo-300">13</span>). Skip up to 10 cards free and
                cash out after any winning prediction.
              </p>
            </div>

            <div className="flex items-end">
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleStart()}
                className="w-full cursor-pointer rounded-xl bg-indigo-500 py-3 text-sm font-black uppercase tracking-wider text-white transition hover:bg-indigo-400 disabled:opacity-50"
              >
                {busy ? "Dealing..." : "Deal Starting Card"}
              </button>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-4">
            <button
              type="button"
              disabled={busy}
              onClick={() => void handleGuess("higher")}
              className="cursor-pointer rounded-xl border border-emerald-400/50 bg-emerald-600/90 px-4 py-3 text-left text-white transition hover:bg-emerald-500 disabled:opacity-50"
            >
              <div className="text-xs font-black uppercase tracking-wider">
                ▲ {publicState?.odds.higherLabel ?? "Higher"}
              </div>
              <div className="mt-0.5 font-mono text-xs text-emerald-100">
                {publicState
                  ? `${publicState.odds.higherNextMultiplier.toFixed(2)}x (${(publicState.odds.higherChance * 100).toFixed(1)}%)`
                  : ""}
              </div>
            </button>

            <button
              type="button"
              disabled={busy}
              onClick={() => void handleGuess("lower")}
              className="cursor-pointer rounded-xl border border-rose-400/50 bg-rose-600/90 px-4 py-3 text-left text-white transition hover:bg-rose-500 disabled:opacity-50"
            >
              <div className="text-xs font-black uppercase tracking-wider">
                ▼ {publicState?.odds.lowerLabel ?? "Lower"}
              </div>
              <div className="mt-0.5 font-mono text-xs text-rose-100">
                {publicState
                  ? `${publicState.odds.lowerNextMultiplier.toFixed(2)}x (${(publicState.odds.lowerChance * 100).toFixed(1)}%)`
                  : ""}
              </div>
            </button>

            <button
              type="button"
              disabled={busy || (publicState?.skipsRemaining ?? 0) <= 0}
              onClick={() => void handleSkip()}
              className="cursor-pointer rounded-xl border border-amber-400/40 bg-slate-800 px-4 py-3 text-center text-amber-200 transition hover:bg-slate-700 disabled:opacity-40"
            >
              <div className="text-xs font-black uppercase tracking-wider">⏭ Skip Card</div>
              <div className="mt-0.5 font-mono text-[11px] text-slate-400">
                {publicState?.skipsRemaining ?? 0} left
              </div>
            </button>

            <button
              type="button"
              disabled={busy || (publicState?.streak ?? 0) <= 0}
              onClick={() => void handleCashout()}
              className="cursor-pointer rounded-xl bg-amber-400 px-4 py-3 text-center text-slate-950 transition hover:bg-amber-300 disabled:opacity-40"
            >
              <div className="text-xs font-black uppercase tracking-wider">Cash Out</div>
              <div className="mt-0.5 font-mono text-xs font-black">
                {cashoutPayout > 0
                  ? `${formatMoney(cashoutPayout)} (${publicState?.currentMultiplier.toFixed(2)}x)`
                  : "Win 1 to unlock"}
              </div>
            </button>
          </div>
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-4 py-2 text-xs text-rose-300">
          {error}
        </div>
      )}
    </div>
  );
}
