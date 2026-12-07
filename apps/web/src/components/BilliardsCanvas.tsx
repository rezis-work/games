"use client";

import {
  type BilliardsGameState,
  type BilliardsRendererHandle,
  type BilliardsSeat,
  mountBilliardsRenderer,
} from "@casino/game-billiards";
import { useEffect, useRef } from "react";

interface BilliardsCanvasProps {
  state: BilliardsGameState | null;
  mySeat: BilliardsSeat | null;
  aimAngle: number;
  pullPower: number;
  spinX?: number;
  spinY?: number;
  muted: boolean;
  fullscreen?: boolean;
  onAimAngleChange: (angle: number) => void;
  onPlaceCue: (x: number, y: number) => void;
  onSelectCueBall: (ballId: number) => void;
  onPlaybackStateChange: (playing: boolean) => void;
}

export function BilliardsCanvas({
  state,
  mySeat,
  aimAngle,
  pullPower,
  spinX = 0,
  spinY = 0,
  muted,
  fullscreen = false,
  onAimAngleChange,
  onPlaceCue,
  onSelectCueBall,
  onPlaybackStateChange,
}: BilliardsCanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<BilliardsRendererHandle | null>(null);
  const callbacksRef = useRef({
    onAimAngleChange,
    onPlaceCue,
    onSelectCueBall,
    onPlaybackStateChange,
  });
  const latestRef = useRef({ state, mySeat, muted, aimAngle, pullPower, spinX, spinY });

  callbacksRef.current = {
    onAimAngleChange,
    onPlaceCue,
    onSelectCueBall,
    onPlaybackStateChange,
  };
  latestRef.current = { state, mySeat, muted, aimAngle, pullPower, spinX, spinY };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const controller = new AbortController();

    void mountBilliardsRenderer({
      container: host,
      signal: controller.signal,
      onAimAngleChange: (a) => callbacksRef.current.onAimAngleChange(a),
      onPlaceCue: (x, y) => callbacksRef.current.onPlaceCue(x, y),
      onSelectCueBall: (id) => callbacksRef.current.onSelectCueBall(id),
      onPlaybackStateChange: (p) => callbacksRef.current.onPlaybackStateChange(p),
    }).then((handle) => {
      if (controller.signal.aborted) {
        handle.destroy();
        return;
      }
      rendererRef.current = handle;
      handle.setMuted(latestRef.current.muted);
      handle.setAimControl(
        latestRef.current.aimAngle,
        latestRef.current.pullPower,
        latestRef.current.spinX,
        latestRef.current.spinY,
      );
      handle.updateState(latestRef.current.state, latestRef.current.mySeat);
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
    rendererRef.current?.updateState(state, mySeat);
  }, [state, mySeat]);

  useEffect(() => {
    rendererRef.current?.setAimControl(aimAngle, pullPower, spinX, spinY);
  }, [aimAngle, pullPower, spinX, spinY]);

  return (
    <div
      className={`relative w-full touch-none select-none overflow-hidden rounded-2xl border border-emerald-500/35 bg-[#050914] shadow-[0_0_50px_rgba(16,185,129,0.14)] ${
        fullscreen ? "h-full min-h-[300px]" : "aspect-[16/9] min-h-[260px] max-h-[620px]"
      }`}
    >
      <div ref={hostRef} className="h-full w-full cursor-crosshair touch-none select-none" />
    </div>
  );
}
