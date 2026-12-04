"use client";

import {
  type ImpostorRendererHandle,
  type PublicImpostorState,
  mountImpostorRenderer,
} from "@casino/game-impostor";
import { useEffect, useRef } from "react";

interface ImpostorCanvasProps {
  state: PublicImpostorState | null;
  muted: boolean;
  fullscreen?: boolean;
  localVelocity: { vx: number; vy: number };
  onVentJump: (targetVentId: string) => void;
  onTaskClick: (taskId: string) => void;
  onSabotageFixClick: () => void;
  onEmergencyClick: () => void;
}

export function ImpostorCanvas({
  state,
  muted,
  fullscreen = false,
  localVelocity,
  onVentJump,
  onTaskClick,
  onSabotageFixClick,
  onEmergencyClick,
}: ImpostorCanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<ImpostorRendererHandle | null>(null);
  const callbacksRef = useRef({
    onVentJump,
    onTaskClick,
    onSabotageFixClick,
    onEmergencyClick,
  });
  const latestRef = useRef({ state, muted });

  callbacksRef.current = { onVentJump, onTaskClick, onSabotageFixClick, onEmergencyClick };
  latestRef.current = { state, muted };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const controller = new AbortController();

    void mountImpostorRenderer({
      container: host,
      signal: controller.signal,
      onVentJump: (vid) => callbacksRef.current.onVentJump(vid),
      onTaskClick: (tid) => callbacksRef.current.onTaskClick(tid),
      onSabotageFixClick: () => callbacksRef.current.onSabotageFixClick(),
      onEmergencyClick: () => callbacksRef.current.onEmergencyClick(),
    }).then((handle) => {
      if (controller.signal.aborted) {
        handle.destroy();
        return;
      }
      rendererRef.current = handle;
      handle.setMuted(latestRef.current.muted);
      handle.updateState(latestRef.current.state);
    });

    return () => {
      controller.abort();
      rendererRef.current?.destroy();
      rendererRef.current = null;
    };
  }, []);

  useEffect(() => {
    rendererRef.current?.setMuted(muted);
  }, [muted]);

  useEffect(() => {
    rendererRef.current?.updateState(state);
  }, [state]);

  useEffect(() => {
    rendererRef.current?.setLocalVelocityHint(localVelocity.vx, localVelocity.vy);
  }, [localVelocity.vx, localVelocity.vy]);

  return (
    <div
      className={`relative w-full touch-none select-none overflow-hidden rounded-2xl border border-cyan-500/30 bg-[#030712] shadow-2xl ${
        fullscreen ? "h-full min-h-[280px]" : "h-[410px] sm:h-[520px] lg:h-[580px]"
      }`}
    >
      <div ref={hostRef} className="h-full w-full touch-none select-none" />
    </div>
  );
}
