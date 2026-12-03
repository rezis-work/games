"use client";

import {
  type BackgammonBoardState,
  type BackgammonColor,
  type BackgammonMove,
  type BackgammonRendererHandle,
  type BackgammonUndoAnimation,
  mountBackgammonRenderer,
} from "@casino/game-backgammon";
import { useEffect, useRef } from "react";

interface BackgammonBoardCanvasProps {
  board: BackgammonBoardState | null;
  myColor: BackgammonColor;
  canAct: boolean;
  canUndo?: boolean;
  canConfirm?: boolean;
  undoEvent?: BackgammonUndoAnimation | null;
  muted: boolean;
  fullscreen?: boolean;
  onRoll: () => void;
  onMove: (move: BackgammonMove) => void;
  onUndo?: () => void;
  onConfirm?: () => void;
}

export function BackgammonBoardCanvas({
  board,
  myColor,
  canAct,
  canUndo = false,
  canConfirm = false,
  undoEvent = null,
  muted,
  fullscreen = false,
  onRoll,
  onMove,
  onUndo,
  onConfirm,
}: BackgammonBoardCanvasProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const rendererRef = useRef<BackgammonRendererHandle | null>(null);
  const onRollRef = useRef(onRoll);
  const onMoveRef = useRef(onMove);
  const onUndoRef = useRef(onUndo);
  const onConfirmRef = useRef(onConfirm);
  const latestPropsRef = useRef({
    board,
    myColor,
    canAct,
    canUndo,
    canConfirm,
    undoEvent,
    muted,
  });

  onRollRef.current = onRoll;
  onMoveRef.current = onMove;
  onUndoRef.current = onUndo;
  onConfirmRef.current = onConfirm;
  latestPropsRef.current = {
    board,
    myColor,
    canAct,
    canUndo,
    canConfirm,
    undoEvent,
    muted,
  };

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
      onUndoClick: () => onUndoRef.current?.(),
      onConfirmClick: () => onConfirmRef.current?.(),
    }).then((handle) => {
      if (controller.signal.aborted) {
        handle.destroy();
        return;
      }
      rendererRef.current = handle;
      const cur = latestPropsRef.current;
      handle.setMuted(cur.muted);
      handle.updateState(cur.board, cur.myColor, cur.canAct, {
        canUndo: cur.canUndo,
        canConfirm: cur.canConfirm,
        undoEvent: cur.undoEvent,
      });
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
    rendererRef.current?.updateState(board, myColor, canAct, {
      canUndo,
      canConfirm,
      undoEvent,
    });
  }, [board, myColor, canAct, canUndo, canConfirm, undoEvent]);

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
