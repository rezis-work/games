"use client";

import {
  type BackgammonBoardState,
  type BackgammonColor,
  type BackgammonMove,
  type BackgammonRendererHandle,
  mountBackgammonRenderer,
} from "@casino/game-backgammon";
import { useEffect, useRef } from "react";

interface BackgammonBoardCanvasProps {
  board: BackgammonBoardState | null;
  myColor: BackgammonColor;
  canAct: boolean;
  muted: boolean;
  fullscreen?: boolean;
  onRoll: () => void;
  onMove: (move: BackgammonMove) => void;
}

export function BackgammonBoardCanvas({
  board,
  myColor,
  canAct,
  muted,
  fullscreen = false,
  onRoll,
  onMove,
}: BackgammonBoardCanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<BackgammonRendererHandle | null>(null);
  const onRollRef = useRef(onRoll);
  const onMoveRef = useRef(onMove);
  const latestPropsRef = useRef({ board, myColor, canAct, muted });

  onRollRef.current = onRoll;
  onMoveRef.current = onMove;
  latestPropsRef.current = { board, myColor, canAct, muted };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const controller = new AbortController();

    void mountBackgammonRenderer({
      container: host,
      myColor: latestPropsRef.current.myColor,
      signal: controller.signal,
      onRollClick: () => onRollRef.current(),
      onMoveClick: (move) => onMoveRef.current(move),
    }).then((handle) => {
      if (controller.signal.aborted) {
        handle.destroy();
        return;
      }
      rendererRef.current = handle;
      const cur = latestPropsRef.current;
      handle.setMuted(cur.muted);
      handle.updateState(cur.board, cur.myColor, cur.canAct);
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
    rendererRef.current?.updateState(board, myColor, canAct);
  }, [board, myColor, canAct]);

  return (
    <div
      className={`relative w-full touch-manipulation select-none overflow-hidden rounded-2xl border border-amber-500/30 bg-[#0b101d] shadow-2xl ${
        fullscreen ? "h-full min-h-[260px]" : "h-[340px] sm:h-[440px] lg:h-[500px]"
      }`}
    >
      <div ref={hostRef} className="h-full w-full touch-manipulation select-none" />
    </div>
  );
}
