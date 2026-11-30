"use client";

import { type GameTransport, type RoundOutcome, toMinorUnits } from "@casino/game-sdk";
import {
  type VideoPokerAction,
  type VideoPokerConfig,
  type VideoPokerPublicState,
  type VideoPokerRendererHandle,
  mountVideoPokerRenderer,
} from "@casino/game-video-poker";
import { useCallback, useEffect, useRef, useState } from "react";

interface VideoPokerPanelProps {
  transport: GameTransport;
  muted: boolean;
  onRoundUpdate: (round: RoundOutcome<VideoPokerPublicState>) => void;
}

export function VideoPokerPanel({ transport, muted, onRoundUpdate }: VideoPokerPanelProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<VideoPokerRendererHandle | null>(null);
  const mutedRef = useRef(muted);

  const [betDollars, setBetDollars] = useState("10");
  const [round, setRound] = useState<RoundOutcome<VideoPokerPublicState> | null>(null);
  const [holds, setHolds] = useState<[boolean, boolean, boolean, boolean, boolean]>([
    false,
    false,
    false,
    false,
    false,
  ]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const toggleHold = useCallback((idx: number) => {
    setHolds((prev) => {
      const next = [...prev] as [boolean, boolean, boolean, boolean, boolean];
      next[idx] = !next[idx];
      return next;
    });
  }, []);

  const toggleRef = useRef(toggleHold);
  useEffect(() => {
    toggleRef.current = toggleHold;
  }, [toggleHold]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const controller = new AbortController();

    void mountVideoPokerRenderer({
      container: host,
      onToggleHold: (idx) => toggleRef.current(idx),
      signal: controller.signal,
    }).then(async (handle) => {
      if (controller.signal.aborted) {
        handle.destroy();
        return;
      }
      rendererRef.current = handle;
      handle.setMuted(mutedRef.current);

      const existing = await transport.getActiveRound<VideoPokerPublicState>("video-poker");
      if (!controller.signal.aborted && existing) {
        setRound(existing);
        handle.syncState(existing.state, [false, false, false, false, false]);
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

  useEffect(() => {
    if (round) {
      rendererRef.current?.syncState(round.state, holds);
    }
  }, [round, holds]);

  const isActive = round?.status === "active";

  const handleDeal = async () => {
    if (busy || isActive) return;
    setError(null);
    setBusy(true);
    try {
      const wager = toMinorUnits(Number.parseFloat(betDollars) || 0);
      const next = await transport.placeBet<VideoPokerConfig, VideoPokerPublicState>(
        "video-poker",
        wager,
        { variant: "jacks_or_better" },
      );
      // Pre-hold winning cards automatically if dealt a made hand
      const autoHolds: [boolean, boolean, boolean, boolean, boolean] = [
        false,
        false,
        false,
        false,
        false,
      ];
      for (const idx of next.state.evaluation.winningIndices) {
        autoHolds[idx] = true;
      }
      setHolds(autoHolds);
      setRound(next);
      onRoundUpdate(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to deal Video Poker");
    } finally {
      setBusy(false);
    }
  };

  const handleDraw = async () => {
    if (!round || !isActive || busy) return;
    setError(null);
    setBusy(true);
    try {
      const next = await transport.sendAction<VideoPokerAction, VideoPokerPublicState>(
        "video-poker",
        round.roundId,
        { type: "draw", holds },
      );
      setRound(next);
      onRoundUpdate(next);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to draw cards");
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
            htmlFor="vp-bet"
            className="block text-[11px] font-bold uppercase tracking-wider text-slate-400"
          >
            Bet Amount ($)
          </label>
          <input
            id="vp-bet"
            type="number"
            min="0.1"
            step="1"
            disabled={isActive}
            value={betDollars}
            onChange={(e) => setBetDollars(e.target.value)}
            className="w-full rounded-lg border border-slate-700 bg-slate-950 px-3 py-2 font-mono text-sm text-white outline-none focus:border-blue-500 disabled:opacity-50"
          />
        </div>

        <div className="space-y-2">
          <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            Quick Hold Toggles
          </div>
          <div className="flex gap-1.5">
            {[0, 1, 2, 3, 4].map((idx) => (
              <button
                key={idx}
                type="button"
                disabled={!isActive}
                onClick={() => toggleHold(idx)}
                className={`flex-1 cursor-pointer rounded-lg py-2 font-mono text-xs font-bold transition disabled:opacity-35 ${
                  holds[idx] && isActive
                    ? "bg-amber-400 text-slate-950"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                {idx + 1}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-col justify-end">
          {isActive ? (
            <button
              type="button"
              disabled={busy}
              onClick={handleDraw}
              className="w-full cursor-pointer rounded-xl bg-amber-400 py-3 text-sm font-black uppercase tracking-wider text-slate-950 transition hover:bg-amber-300 disabled:opacity-50"
            >
              Draw Replacements
            </button>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={handleDeal}
              className="w-full cursor-pointer rounded-xl bg-blue-500 py-3 text-sm font-black uppercase tracking-wider text-white transition hover:bg-blue-400 disabled:opacity-50"
            >
              Deal 5 Cards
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
