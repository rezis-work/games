"use client";

import type {
  DurakAction,
  DurakPlaybackOverlay,
  DurakPlayerView,
  DurakRendererHandle,
} from "@casino/game-durak";
import { useEffect, useRef } from "react";

interface DurakBoardCanvasProps {
  readonly view: DurakPlayerView | null;
  readonly canAct: boolean;
  readonly locale?: "en" | "ka";
  readonly muted: boolean;
  readonly fullscreen?: boolean;
  readonly playback?: DurakPlaybackOverlay | null;
  readonly onAction: (action: DurakAction) => void;
}

export function DurakBoardCanvas({
  view,
  canAct,
  locale = "en",
  muted,
  fullscreen = false,
  playback = null,
  onAction,
}: DurakBoardCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<DurakRendererHandle | null>(null);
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
        const { mountDurakRenderer } = await import("@casino/game-durak");
        if (!mounted || controller.signal.aborted) return;

        const handle = await mountDurakRenderer({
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
          console.error("Failed to mount Durak Pixi renderer:", err);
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
      className={`relative w-full touch-none select-none overflow-hidden rounded-2xl border border-rose-500/25 bg-[#071318] shadow-2xl ${
        fullscreen ? "h-full min-h-[280px]" : "h-[440px] sm:h-[500px] lg:h-[540px]"
      }`}
    />
  );
}
