"use client";

import {
  type ImpostorRendererHandle,
  type LocalPositionSyncPayload,
  type PublicImpostorState,
  mountImpostorRenderer,
} from "@casino/game-impostor";
import { useEffect, useRef } from "react";

interface ImpostorCanvasProps {
  state: PublicImpostorState | null;
  muted: boolean;
  fullscreen?: boolean;
  cctvCamId: string | null;
  onRendererReady?: (handle: ImpostorRendererHandle | null) => void;
  onVentJump: (targetVentId: string) => void;
  onTaskClick: (taskId: string) => void;
  onSabotageFixClick: () => void;
  onEmergencyClick: () => void;
  onUtilityClick: (utilityId: "cams" | "admin_map" | "vitals") => void;
  onKillClick: (targetId: string) => void;
  onLocalPositionSync: (payload: LocalPositionSyncPayload) => void;
}

export function ImpostorCanvas({
  state,
  muted,
  fullscreen = false,
  cctvCamId,
  onRendererReady,
  onVentJump,
  onTaskClick,
  onSabotageFixClick,
  onEmergencyClick,
  onUtilityClick,
  onKillClick,
  onLocalPositionSync,
}: ImpostorCanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<ImpostorRendererHandle | null>(null);
  const callbacksRef = useRef({
    onRendererReady,
    onVentJump,
    onTaskClick,
    onSabotageFixClick,
    onEmergencyClick,
    onUtilityClick,
    onKillClick,
    onLocalPositionSync,
  });
  const latestRef = useRef({ state, muted, cctvCamId });

  callbacksRef.current = {
    onRendererReady,
    onVentJump,
    onTaskClick,
    onSabotageFixClick,
    onEmergencyClick,
    onUtilityClick,
    onKillClick,
    onLocalPositionSync,
  };
  latestRef.current = { state, muted, cctvCamId };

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
      onUtilityClick: (uid) => callbacksRef.current.onUtilityClick(uid),
      onKillClick: (targetId) => callbacksRef.current.onKillClick(targetId),
      onLocalPositionSync: (payload) => callbacksRef.current.onLocalPositionSync(payload),
    }).then((handle) => {
      if (controller.signal.aborted) {
        handle.destroy();
        return;
      }
      rendererRef.current = handle;
      handle.setMuted(latestRef.current.muted);
      handle.setCctvCamera(latestRef.current.cctvCamId);
      handle.updateState(latestRef.current.state);
      callbacksRef.current.onRendererReady?.(handle);
    });

    return () => {
      controller.abort();
      callbacksRef.current.onRendererReady?.(null);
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
    rendererRef.current?.setCctvCamera(cctvCamId);
  }, [cctvCamId]);

  return (
    <div
      className={`relative w-full touch-none select-none overflow-hidden rounded-2xl border border-cyan-500/35 bg-[#030712] shadow-[0_0_50px_rgba(6,182,212,0.12)] ${
        fullscreen ? "h-full min-h-[300px]" : "h-[470px] sm:h-[590px] lg:h-[660px]"
      }`}
    >
      <div ref={hostRef} className="h-full w-full touch-none select-none" />
    </div>
  );
}
