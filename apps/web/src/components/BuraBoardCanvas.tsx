"use client";

import type {
  BuraAction,
  BuraPlaybackOverlay,
  BuraPlayerView,
  BuraRendererHandle,
} from "@casino/game-bura";
import { useEffect, useRef } from "react";

interface BuraBoardCanvasProps {
  readonly view: BuraPlayerView | null;
  readonly canAct: boolean;
  readonly locale?: "en" | "ka";
  readonly muted: boolean;
  readonly fullscreen?: boolean;
  readonly playback?: BuraPlaybackOverlay | null;
  readonly onAction: (action: BuraAction) => void;
}

export function BuraBoardCanvas({
  view,
  canAct,
  locale = "en",
  muted,
  fullscreen = false,
  playback = null,
  onAction,
}: BuraBoardCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<BuraRendererHandle | null>(null);
  const onActionRef = useRef(onAction);
  const latestRef = useRef({ view, canAct, locale, muted, playback });

  onActionRef.current = onAction;
  latestRef.current = { view, canAct, locale, muted, playback };

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const controller = new AbortController();
    let mounted = true;

    void (async () => {
      try {
        const { mountBuraRenderer } = await import("@casino/game-bura");
        if (!mounted || controller.signal.aborted) return;

        const handle = await mountBuraRenderer({
          container,
          signal: controller.signal,
          onAction: (action) => onActionRef.current(action),
        });

        if (!mounted || controller.signal.aborted) {
          handle.destroy();
          return;
        }

        handleRef.current = handle;
        handle.setMuted(latestRef.current.muted);
        handle.updateState(
          latestRef.current.view,
          latestRef.current.canAct,
          latestRef.current.locale,
          latestRef.current.playback,
        );
      } catch (err) {
        if (!controller.signal.aborted) {
          console.error("Failed to mount Bura Pixi renderer:", err);
        }
      }
    })();

    return () => {
      mounted = false;
      controller.abort();
      handleRef.current?.destroy();
      handleRef.current = null;
    };
  }, []);

  useEffect(() => {
    handleRef.current?.updateState(view, canAct, locale, playback);
  }, [view, canAct, locale, playback]);

  useEffect(() => {
    handleRef.current?.setMuted(muted);
  }, [muted]);

  return (
    <div
      ref={containerRef}
      className={`relative w-full touch-none select-none overflow-hidden rounded-2xl border border-amber-500/30 bg-[#1a0a10] shadow-2xl ${
        fullscreen ? "h-full min-h-[280px]" : "h-[440px] sm:h-[500px] lg:h-[540px]"
      }`}
    />
  );
}
