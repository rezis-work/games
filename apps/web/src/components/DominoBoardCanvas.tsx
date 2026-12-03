"use client";

import type {
  DominoAction,
  DominoPlaybackOverlay,
  DominoPlayerView,
  DominoRendererHandle,
} from "@casino/game-domino";
import { useEffect, useRef } from "react";

interface DominoBoardCanvasProps {
  readonly view: DominoPlayerView | null;
  readonly canAct: boolean;
  readonly locale?: "en" | "ka";
  readonly muted: boolean;
  readonly fullscreen?: boolean;
  readonly playback?: DominoPlaybackOverlay | null;
  readonly onAction: (action: DominoAction) => void;
}

export function DominoBoardCanvas({
  view,
  canAct,
  locale = "en",
  muted,
  fullscreen = false,
  playback = null,
  onAction,
}: DominoBoardCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<DominoRendererHandle | null>(null);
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
        const { mountDominoRenderer } = await import("@casino/game-domino");
        if (!mounted || controller.signal.aborted) return;

        const handle = await mountDominoRenderer({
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
          console.error("Failed to mount Domino Pixi renderer:", err);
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
      className={`relative w-full touch-none select-none overflow-hidden rounded-2xl border border-emerald-500/30 bg-[#071512] shadow-2xl ${
        fullscreen ? "h-full min-h-[280px]" : "h-[450px] sm:h-[510px] lg:h-[550px]"
      }`}
    />
  );
}
