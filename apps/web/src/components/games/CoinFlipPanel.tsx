"use client";

import {
  type CoinFlipAction,
  type CoinFlipConfig,
  type CoinFlipPublicState,
  type CoinFlipRendererHandle,
  type CoinSide,
  mountCoinFlipRenderer,
} from "@casino/game-coin-flip";
import {
  type GameTransport,
  type RoundOutcome,
  calculatePayout,
  formatMoney,
  toMinorUnits,
} from "@casino/game-sdk";
import { useEffect, useRef, useState } from "react";

interface CoinFlipPanelProps {
  transport: GameTransport;
  muted: boolean;
  onRoundUpdate: (round: RoundOutcome<CoinFlipPublicState>) => void;
}

export function CoinFlipPanel({ transport, muted, onRoundUpdate }: CoinFlipPanelProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<CoinFlipRendererHandle | null>(null);
  const mutedRef = useRef(muted);

  const [betDollars, setBetDollars] = useState("10");
  const [round, setRound] = useState<RoundOutcome<CoinFlipPublicState> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const controller = new AbortController();

    void mountCoinFlipRenderer({
      container: host,
      signal: controller.signal,
    }).then(async (handle) => {
      if (controller.signal.aborted) {
        handle.destroy();
        return;
      }
      rendererRef.current = handle;
      handle.setMuted(mutedRef.current);

      const existing = await transport.getActiveRound<CoinFlipPublicState>("coin-flip");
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
  const cashoutAmount =
    isActive && round ? calculatePayout(round.wager, round.state.currentMultiplier) : 0;

  const handleFlip = async (side: CoinSide) => {
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      let next: RoundOutcome<CoinFlipPublicState>;
      if (isActive && round) {
        next = await transport.sendAction<CoinFlipAction, CoinFlipPublicState>(
          "coin-flip",
          round.roundId,
          { type: "flip", side },
        );
      } else {
        const wager = toMinorUnits(Number.parseFloat(betDollars) || 0);
        next = await transport.placeBet<CoinFlipConfig, CoinFlipPublicState>("coin-flip", wager, {
          side,
        });
      }
      await rendererRef.current?.playFlip(next.state);
      setRound(next);
      onRoundUpdate(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Coin flip failed");
    } finally {
      setBusy(false);
    }
  };

  const handleCashout = async () => {
    if (!round || !isActive || busy) return;
    setError(null);
    setBusy(true);
    try {
      const settled = await transport.sendAction<CoinFlipAction, CoinFlipPublicState>(
        "coin-flip",
        round.roundId,
        { type: "cashout" },
      );
      setRound(settled);
      rendererRef.current?.syncState(settled.state);
      onRoundUpdate(settled);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Cashout failed");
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
            htmlFor="cf-bet"
            className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
          >
            Bet Amount ($)
          </label>
          <input
            id="cf-bet"
            type="number"
            min="0.1"
            step="1"
            disabled={isActive}
            value={betDollars}
            onChange={(e) => setBetDollars(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-white outline-none focus:border-amber-500 disabled:opacity-50"
          />
        </div>

        <div className="flex items-end gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleFlip("heads")}
            className="flex-1 cursor-pointer rounded-xl bg-amber-400 py-3 text-sm font-black uppercase tracking-wider text-slate-950 transition hover:bg-amber-300 disabled:opacity-40"
          >
            👑 Heads
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void handleFlip("tails")}
            className="flex-1 cursor-pointer rounded-xl bg-emerald-500 py-3 text-sm font-black uppercase tracking-wider text-slate-950 transition hover:bg-emerald-400 disabled:opacity-40"
          >
            💎 Tails
          </button>
        </div>

        <div className="flex flex-col justify-end">
          <button
            type="button"
            disabled={!isActive || busy}
            onClick={() => void handleCashout()}
            className="w-full cursor-pointer rounded-xl border border-amber-400/50 bg-amber-500/20 py-3 text-sm font-black uppercase tracking-wider text-amber-200 transition hover:bg-amber-500/30 disabled:cursor-not-allowed disabled:opacity-35"
          >
            {isActive && round
              ? `Cash Out ${formatMoney(cashoutAmount)} (${round.state.currentMultiplier.toFixed(2)}x)`
              : "Win a Flip to Cash Out"}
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
