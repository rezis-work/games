"use client";

import type { JokerCard, JokerPlayerView } from "@casino/game-joker/logic";
import type {
  JokerPlaybackOverlay,
  JokerRendererHandle,
  JokerSeatMeta,
} from "@casino/game-joker/renderer";
import { useEffect, useRef } from "react";

interface JokerBoardCanvasProps {
  readonly view: JokerPlayerView | null;
  readonly canAct: boolean;
  readonly seats: JokerSeatMeta[];
  readonly selectedCardId?: string | null;
  readonly playback?: JokerPlaybackOverlay | null;
  readonly locale?: "en" | "ka";
  readonly muted: boolean;
  readonly fullscreen?: boolean;
  readonly onSelectCard: (card: JokerCard) => void;
}

export function JokerBoardCanvas({
  view,
  canAct,
  seats,
  selectedCardId = null,
  playback = null,
  locale = "en",
  muted,
  fullscreen = false,
  onSelectCard,
}: JokerBoardCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<JokerRendererHandle | null>(null);
  const onSelectRef = useRef(onSelectCard);
  onSelectRef.current = onSelectCard;

  const latestRef = useRef({ view, canAct, seats, selectedCardId, playback, locale, muted });
  latestRef.current = { view, canAct, seats, selectedCardId, playback, locale, muted };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const ac = new AbortController();
    let mounted = true;

    void (async () => {
      try {
        const mod = await import("@casino/game-joker/renderer");
        if (!mounted || ac.signal.aborted) return;
        const handle = await mod.mountJokerRenderer({
          container: el,
          signal: ac.signal,
          onSelectCard: (card) => onSelectRef.current(card),
        });
        if (!mounted || ac.signal.aborted) {
          handle.destroy();
          return;
        }
        handleRef.current = handle;
        handle.setMuted(latestRef.current.muted);
        handle.updateState(
          latestRef.current.view,
          latestRef.current.canAct,
          latestRef.current.seats,
          latestRef.current.selectedCardId,
          latestRef.current.playback,
          latestRef.current.locale,
        );
      } catch (err) {
        if (!ac.signal.aborted) {
          console.error("Failed to mount Georgian Joker renderer", err);
        }
      }
    })();

    return () => {
      mounted = false;
      ac.abort();
      handleRef.current?.destroy();
      handleRef.current = null;
    };
  }, []);

  useEffect(() => {
    handleRef.current?.updateState(view, canAct, seats, selectedCardId, playback, locale);
  }, [view, canAct, seats, selectedCardId, playback, locale]);

  useEffect(() => {
    handleRef.current?.setMuted(muted);
  }, [muted]);

  return (
    <div
      ref={containerRef}
      className={`relative w-full touch-none select-none overflow-hidden rounded-2xl border border-purple-500/30 bg-[#090814] shadow-2xl shadow-purple-950/40 ${
        fullscreen ? "h-full min-h-[280px]" : "h-[440px] sm:h-[520px]"
      }`}
    />
  );
}
