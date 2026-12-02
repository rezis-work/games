"use client";

import {
  type ChessBoardState,
  type ChessColor,
  type ChessRendererHandle,
  mountChessRenderer,
} from "@casino/game-chess";
import { useEffect, useRef } from "react";

interface ChessBoardCanvasProps {
  board: ChessBoardState | null;
  myColor: ChessColor;
  canAct: boolean;
  muted: boolean;
  fullscreen?: boolean;
  onMove: (move: { from: number; to: number; needsPromotion: boolean }) => void;
}

export function ChessBoardCanvas({
  board,
  myColor,
  canAct,
  muted,
  fullscreen = false,
  onMove,
}: ChessBoardCanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<ChessRendererHandle | null>(null);
  const onMoveRef = useRef(onMove);
  const latestPropsRef = useRef({ board, myColor, canAct, muted });

  onMoveRef.current = onMove;
  latestPropsRef.current = { board, myColor, canAct, muted };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const controller = new AbortController();

    void mountChessRenderer({
      container: host,
      myColor: latestPropsRef.current.myColor,
      signal: controller.signal,
      onMove: (move) => onMoveRef.current(move),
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
      className={`relative w-full touch-none select-none overflow-hidden rounded-2xl border border-amber-500/35 bg-[#120d0a] shadow-2xl ${
        fullscreen ? "h-full min-h-[260px]" : "aspect-square max-h-[600px]"
      }`}
    >
      <div ref={hostRef} className="h-full w-full touch-none select-none" />
    </div>
  );
}
