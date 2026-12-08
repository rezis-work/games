import { PixiStage, SoundEngine, drawRoundedPanel } from "@casino/engine";
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import {
  type BackgammonBoardState,
  type BackgammonColor,
  type BackgammonMove,
  type BackgammonPointFrom,
  getLegalMoves,
} from "./logic.js";

export interface BackgammonUndoAnimation {
  readonly seq: number;
  readonly move: BackgammonMove;
  readonly color: BackgammonColor;
}

export interface BackgammonRendererExtras {
  readonly canUndo?: boolean;
  readonly canConfirm?: boolean;
  readonly undoEvent?: BackgammonUndoAnimation | null;
}

export interface BackgammonRendererOptions {
  readonly container: HTMLElement;
  readonly myColor: BackgammonColor;
  readonly onRollClick?: () => void;
  readonly onMoveClick?: (move: BackgammonMove) => void;
  readonly onUndoClick?: () => void;
  readonly onConfirmClick?: () => void;
  readonly signal?: AbortSignal;
}

export interface BackgammonRendererHandle {
  updateState(
    board: BackgammonBoardState | null,
    myColor: BackgammonColor,
    canAct: boolean,
    extras?: BackgammonRendererExtras,
  ): void;
  setMuted(muted: boolean): void;
  destroy(): void;
}

const PIP_COORDS: Record<number, readonly [number, number][]> = {
  1: [[0, 0]],
  2: [
    [-0.26, -0.26],
    [0.26, 0.26],
  ],
  3: [
    [-0.26, -0.26],
    [0, 0],
    [0.26, 0.26],
  ],
  4: [
    [-0.26, -0.26],
    [0.26, -0.26],
    [-0.26, 0.26],
    [0.26, 0.26],
  ],
  5: [
    [-0.26, -0.26],
    [0.26, -0.26],
    [0, 0],
    [-0.26, 0.26],
    [0.26, 0.26],
  ],
  6: [
    [-0.26, -0.28],
    [0.26, -0.28],
    [-0.26, 0],
    [0.26, 0],
    [-0.26, 0.28],
    [0.26, 0.28],
  ],
};

function drawDieFaceGraphics(
  g: Graphics,
  value: number,
  size: number,
  used: boolean,
  highlightConfirm = false,
): void {
  g.clear();
  const h = size / 2;
  const r = Math.max(5, Math.round(size * 0.21));
  if (highlightConfirm && !used) {
    g.roundRect(-h - 3, -h - 3, size + 6, size + 6, r + 2).stroke({
      color: 0x34d399,
      width: 2.2,
      alpha: 0.7,
    });
  }
  // Subtle ivory body with beveled rim
  g.roundRect(-h, -h, size, size, r)
    .fill({ color: used ? 0x94a3b8 : 0xfefce8, alpha: used ? 0.45 : 1 })
    .stroke({ color: used ? 0x64748b : 0xd97706, width: 1.9 });
  if (!used) {
    g.roundRect(-h + 2, -h + 2, size - 4, size * 0.42, Math.max(3, r - 2)).fill({
      color: 0xffffff,
      alpha: 0.42,
    });
  }

  const pips = PIP_COORDS[value] ?? PIP_COORDS[1]!;
  for (const [px, py] of pips) {
    g.circle(px * size, py * size, size * 0.095).fill(used ? 0x334155 : 0x0f172a);
  }
}

function drawDieSprite(
  value: number,
  size: number,
  used: boolean,
  highlightConfirm = false,
): { container: Container; face: Graphics; staticShadow: Graphics } {
  const container = new Container();
  const h = size / 2;
  const r = Math.max(5, Math.round(size * 0.21));
  const staticShadow = new Graphics();
  staticShadow
    .roundRect(-h + 2, -h + 3.5, size, size, r)
    .fill({ color: 0x000000, alpha: used ? 0.14 : 0.38 });
  const face = new Graphics();
  drawDieFaceGraphics(face, value, size, used, highlightConfirm);
  container.addChild(staticShadow, face);
  return { container, face, staticShadow };
}

function drawCheckerSprite(
  color: BackgammonColor,
  radius: number,
  options?: { selected?: boolean; movable?: boolean; countLabel?: number; hideShadow?: boolean },
): Container {
  const c = new Container();
  const g = new Graphics();

  // Outer drop shadow
  if (!options?.hideShadow) {
    g.circle(0, 2.5, radius).fill({ color: 0x000000, alpha: 0.42 });
  }

  if (options?.selected) {
    g.circle(0, 0, radius + 4).stroke({ color: 0xfde047, width: 3 });
  } else if (options?.movable) {
    g.circle(0, 0, radius + 2.5).stroke({ color: 0x34d399, width: 2, alpha: 0.9 });
  }

  if (color === "white") {
    g.circle(0, 0, radius).fill(0xfef3c7).stroke({ color: 0xd97706, width: 2 });
    g.circle(0, 0, radius * 0.72).stroke({ color: 0xf59e0b, width: 1.4, alpha: 0.65 });
    g.circle(0, 0, radius * 0.42).stroke({ color: 0xfde68a, width: 1, alpha: 0.55 });
    g.circle(-radius * 0.25, -radius * 0.25, radius * 0.22).fill({ color: 0xffffff, alpha: 0.65 });
  } else {
    g.circle(0, 0, radius).fill(0x1e293b).stroke({ color: 0xf43f5e, width: 2 });
    g.circle(0, 0, radius * 0.72).stroke({ color: 0x9f1239, width: 1.4, alpha: 0.75 });
    g.circle(0, 0, radius * 0.42).stroke({ color: 0x475569, width: 1, alpha: 0.6 });
    g.circle(-radius * 0.25, -radius * 0.25, radius * 0.2).fill({ color: 0x94a3b8, alpha: 0.32 });
  }
  c.addChild(g);

  if (options?.countLabel && options.countLabel > 5) {
    const txt = new Text({
      text: `${options.countLabel}`,
      style: new TextStyle({
        fontFamily: "JetBrains Mono, ui-monospace, monospace",
        fontSize: Math.max(11, Math.round(radius * 0.72)),
        fontWeight: "900",
        fill: color === "white" ? 0x78350f : 0xfef08a,
      }),
    });
    txt.anchor.set(0.5);
    c.addChild(txt);
  }

  return c;
}

interface CheckerTween {
  readonly node: Container;
  readonly shadow: Graphics | null;
  readonly fromX: number;
  readonly fromY: number;
  readonly toX: number;
  readonly toY: number;
  readonly arcHeight: number;
  readonly spin: number;
  readonly endScale: number;
  readonly removeOnEnd: boolean;
  elapsed: number;
  readonly duration: number;
  readonly onComplete?: () => void;
}

interface DieTween {
  readonly node: Container;
  readonly face: Graphics;
  readonly shadow: Graphics;
  readonly staticShadow: Graphics;
  readonly dieSize: number;
  readonly finalValue: number;
  readonly used: boolean;
  readonly fromX: number;
  readonly fromY: number;
  readonly toX: number;
  readonly toY: number;
  readonly startRot: number;
  readonly endRot: number;
  readonly delay: number;
  readonly duration: number;
  elapsed: number;
  lastSwapAt: number;
  snapped: boolean;
  readonly onLanded?: () => void;
}

interface RenderAnimMode {
  readonly animateLastMove?: boolean;
  readonly animateDiceRoll?: boolean;
  readonly undoEvent?: BackgammonUndoAnimation | null;
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - (1 - c) ** 3;
}

function easeOutQuart(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - (1 - c) ** 4;
}

function diceBounceArc(raw: number): number {
  if (raw < 0.56) {
    return Math.sin((raw / 0.56) * Math.PI) * 56;
  }
  if (raw < 0.84) {
    return Math.sin(((raw - 0.56) / 0.28) * Math.PI) * 22;
  }
  return Math.sin(((raw - 0.84) / 0.16) * Math.PI) * 6.5;
}

export async function mountBackgammonRenderer(
  options: BackgammonRendererOptions,
): Promise<BackgammonRendererHandle> {
  const sound = new SoundEngine();
  let stageRef: PixiStage | null = null;
  let board: BackgammonBoardState | null = null;
  let myColor: BackgammonColor = options.myColor;
  let canAct = false;
  let canUndo = false;
  let canConfirm = false;
  let selectedFrom: BackgammonPointFrom | null = null;
  let prevMoveCount = -1;
  let prevStepSeq = -1;
  let prevTurn: BackgammonColor | null = null;
  let prevPhase: string | null = null;
  let prevDiceKey = "";
  let prevWinner: BackgammonColor | null = null;
  let lastUndoSeq = 0;
  let lastRenderSig = "";
  let lastBoardW = 0;
  let lastBoardH = 0;
  let lastBoardColor: BackgammonColor | null = null;
  let activeTweens: CheckerTween[] = [];
  let activeDieTweens: DieTween[] = [];

  const boardLayer = new Container();
  const checkersLayer = new Container();
  const overlayLayer = new Container();
  const interactiveLayer = new Container();

  function stepTweens(deltaMs: number): void {
    const dt = Math.min(0.05, deltaMs / 1000);

    if (activeTweens.length > 0) {
      const remaining: CheckerTween[] = [];
      for (const tw of activeTweens) {
        if (tw.node.destroyed) {
          if (tw.shadow && !tw.shadow.destroyed) tw.shadow.destroy();
          continue;
        }
        tw.elapsed += dt;
        const raw = Math.min(1, tw.elapsed / tw.duration);
        const t = easeOutCubic(raw);
        const x = tw.fromX + (tw.toX - tw.fromX) * t;
        const y = tw.fromY + (tw.toY - tw.fromY) * t;
        const lift = Math.sin(Math.PI * raw) * tw.arcHeight;
        const baseScale = 1 + (tw.endScale - 1) * t;
        const scale = baseScale * (1 + Math.sin(Math.PI * raw) * 0.18);

        tw.node.position.set(x, y - lift);
        tw.node.scale.set(scale);
        if (tw.spin !== 0) {
          tw.node.rotation = tw.spin * t;
        }
        if (tw.shadow && !tw.shadow.destroyed) {
          tw.shadow.position.set(x + lift * 0.16, y + 3 + lift * 0.14);
          tw.shadow.scale.set(baseScale * (1 + lift * 0.004));
          tw.shadow.alpha = Math.max(0.12, 0.38 - (lift / 90) * 0.22);
        }

        if (raw < 1) {
          remaining.push(tw);
        } else {
          if (tw.shadow && !tw.shadow.destroyed) {
            tw.shadow.destroy();
          }
          if (tw.removeOnEnd) {
            tw.node.destroy({ children: true });
          } else {
            tw.node.position.set(tw.toX, tw.toY);
            tw.node.scale.set(tw.endScale);
            tw.node.rotation = 0;
          }
          tw.onComplete?.();
        }
      }
      activeTweens = remaining;
    }

    if (activeDieTweens.length > 0) {
      const remainingDice: DieTween[] = [];
      for (const dw of activeDieTweens) {
        if (dw.node.destroyed) {
          if (!dw.shadow.destroyed) dw.shadow.destroy();
          continue;
        }
        dw.elapsed += dt;
        const activeTime = dw.elapsed - dw.delay;
        if (activeTime < 0) {
          dw.node.visible = false;
          dw.shadow.visible = false;
          remainingDice.push(dw);
          continue;
        }
        dw.node.visible = true;
        dw.shadow.visible = true;

        const raw = Math.min(1, activeTime / dw.duration);
        const tx = easeOutQuart(raw);
        const ty = easeOutCubic(raw);
        const x = dw.fromX + (dw.toX - dw.fromX) * tx;
        const y = dw.fromY + (dw.toY - dw.fromY) * ty;
        const lift = diceBounceArc(raw);
        const scale = 1 + (lift / 56) * 0.24;

        dw.node.position.set(x, y - lift);
        dw.node.scale.set(scale);
        dw.node.rotation = dw.startRot + (dw.endRot - dw.startRot) * easeOutCubic(raw);

        if (!dw.shadow.destroyed) {
          dw.shadow.position.set(x + lift * 0.18 + 2, y + 3.5 + lift * 0.14);
          dw.shadow.scale.set(1 + (lift / 56) * 0.14);
          dw.shadow.alpha = Math.max(0.12, 0.4 - (lift / 70) * 0.24);
        }

        // Cycle random tumbling faces in mid-air, then lock onto true value on final bounce
        if (raw < 0.7 && activeTime - dw.lastSwapAt >= 0.055) {
          dw.lastSwapAt = activeTime;
          const randFace = ((Math.floor(Math.random() * 6) + 1) % 6) + 1;
          drawDieFaceGraphics(dw.face, randFace, dw.dieSize, dw.used, false);
        } else if (raw >= 0.7 && !dw.snapped) {
          dw.snapped = true;
          drawDieFaceGraphics(dw.face, dw.finalValue, dw.dieSize, dw.used, false);
        }

        if (raw < 1) {
          remainingDice.push(dw);
        } else {
          dw.node.position.set(dw.toX, dw.toY);
          dw.node.scale.set(1);
          dw.node.rotation = dw.endRot;
          dw.staticShadow.visible = true;
          if (!dw.shadow.destroyed) {
            dw.shadow.destroy();
          }
          if (!dw.snapped) {
            dw.snapped = true;
            drawDieFaceGraphics(dw.face, dw.finalValue, dw.dieSize, dw.used, false);
          }
          dw.onLanded?.();
        }
      }
      activeDieTweens = remainingDice;
    }
  }

  const stage = await PixiStage.create({
    container: options.container,
    backgroundColor: 0x0b101d,
    signal: options.signal,
    onResize: (w, h) => {
      if (Math.abs(w - lastBoardW) < 2 && Math.abs(h - lastBoardH) < 2) {
        return;
      }
      render({});
    },
    onTick: (deltaMs) => stepTweens(deltaMs),
  });
  stageRef = stage;

  stage.root.addChild(boardLayer, checkersLayer, overlayLayer, interactiveLayer);

  function clearContainer(c: Container): void {
    const removed = c.removeChildren();
    for (const child of removed) {
      child.destroy({ children: true });
    }
  }

  /**
   * Maps logical board index (0..23) to visual slot:
   * top row (isTop=true): slot 0..11 left-to-right (0..5 left half, 6..11 right half)
   * bottom row (isTop=false): slot 0..11 left-to-right (0..5 left half, 6..11 right half)
   * Oriented so `myColor`'s home board is ALWAYS bottom-right!
   */
  function pointToVisual(index: number): { isTop: boolean; slot: number } {
    if (myColor === "white") {
      if (index >= 12) {
        return { isTop: true, slot: index - 12 };
      }
      return { isTop: false, slot: 11 - index };
    }
    if (index < 12) {
      return { isTop: true, slot: 11 - index };
    }
    return { isTop: false, slot: index - 12 };
  }

  function render(mode: RenderAnimMode = {}): void {
    if (!stageRef) return;
    const w = stageRef.width;
    const h = stageRef.height;

    activeTweens = [];
    activeDieTweens = [];
    clearContainer(checkersLayer);
    clearContainer(overlayLayer);
    clearContainer(interactiveLayer);

    const compact = w < 640;
    const padX = compact ? 4 : Math.max(12, Math.floor((w - 880) / 2));
    const padY = compact ? 6 : 12;
    const boardW = Math.min(w - padX * 2, 880);
    const boardH = h - padY * 2;
    const bx = Math.floor((w - boardW) / 2);
    const by = padY;

    const frameThickness = compact ? 8 : 14;
    const trayGap = compact ? 5 : 10;
    const trayW = compact
      ? Math.max(30, Math.floor(boardW * 0.08))
      : Math.max(54, Math.floor(boardW * 0.075));
    const barW = compact
      ? Math.max(20, Math.floor(boardW * 0.055))
      : Math.max(38, Math.floor(boardW * 0.055));
    const playX = bx + frameThickness;
    const playY = by + frameThickness;
    const playH = boardH - frameThickness * 2;
    const playW = boardW - frameThickness * 2 - trayW - trayGap;
    const halfW = Math.floor((playW - barW) / 2);
    const colW = halfW / 6;
    const triH = Math.floor(playH * 0.42);
    const barX = playX + halfW;
    const rightHalfX = barX + barW;
    const trayX = rightHalfX + halfW + trayGap;
    const trayHalfH = Math.floor((playH - 12) / 2);

    const slotCenterX = (slot: number): number =>
      slot < 6 ? playX + slot * colW + colW / 2 : rightHalfX + (slot - 6) * colW + colW / 2;

    // Cache static cabinet & felt — only rebuild on resize or color flip (zero flicker!)
    if (lastBoardW !== w || lastBoardH !== h || lastBoardColor !== myColor) {
      lastBoardW = w;
      lastBoardH = h;
      lastBoardColor = myColor;
      clearContainer(boardLayer);

      const outer = drawRoundedPanel({
        width: boardW,
        height: boardH,
        radius: 18,
        fill: 0x3b1f14,
        stroke: 0xd97706,
        strokeWidth: 2.2,
      });
      outer.position.set(bx, by);
      boardLayer.addChild(outer);

      const leftFelt = new Graphics();
      leftFelt
        .roundRect(playX, playY, halfW, playH, 8)
        .fill(0x063d2d)
        .stroke({ color: 0x0f5e46, width: 1.5 });
      const rightFelt = new Graphics();
      rightFelt
        .roundRect(rightHalfX, playY, halfW, playH, 8)
        .fill(0x063d2d)
        .stroke({ color: 0x0f5e46, width: 1.5 });

      const barBg = new Graphics();
      barBg.rect(barX, playY, barW, playH).fill(0x26140c).stroke({ color: 0x78350f, width: 1.5 });

      const trayG = new Graphics();
      trayG
        .roundRect(trayX, playY, trayW, trayHalfH, 8)
        .fill(0x1a0e0a)
        .stroke({ color: 0x78350f, width: 1.4 });
      trayG
        .roundRect(trayX, playY + trayHalfH + 12, trayW, trayHalfH, 8)
        .fill(0x1a0e0a)
        .stroke({ color: 0xf59e0b, width: 1.5, alpha: 0.75 });

      boardLayer.addChild(leftFelt, rightFelt, barBg, trayG);

      const ptsG = new Graphics();
      for (let idx = 0; idx < 24; idx++) {
        const { isTop, slot } = pointToVisual(idx);
        const cx = slotCenterX(slot);
        const x1 = cx - colW / 2 + 2;
        const x2 = cx + colW / 2 - 2;
        const isEven = idx % 2 === 0;
        const fill = isEven ? 0xb45309 : 0x1e293b;
        const stroke = isEven ? 0xf59e0b : 0x475569;

        if (isTop) {
          ptsG
            .poly([x1, playY + 2, x2, playY + 2, cx, playY + triH])
            .fill({ color: fill, alpha: 0.9 })
            .stroke({ color: stroke, width: 1, alpha: 0.65 });
        } else {
          ptsG
            .poly([x1, playY + playH - 2, x2, playY + playH - 2, cx, playY + playH - triH])
            .fill({ color: fill, alpha: 0.9 })
            .stroke({ color: stroke, width: 1, alpha: 0.65 });
        }

        const num = new Text({
          text: `${idx + 1}`,
          style: new TextStyle({
            fontFamily: "JetBrains Mono, ui-monospace, monospace",
            fontSize: compact ? 7 : 9,
            fontWeight: "700",
            fill: 0x94a3b8,
          }),
        });
        num.anchor.set(0.5);
        num.position.set(cx, isTop ? playY - (compact ? 4 : 7) : playY + playH + (compact ? 4 : 7));
        boardLayer.addChild(num);
      }
      boardLayer.addChild(ptsG);
    }

    if (!board) {
      const waiting = new Text({
        text: "AGREE ON STAKE & READY UP TO START BACKGAMMON",
        style: new TextStyle({
          fontFamily: "Inter, system-ui, sans-serif",
          fontSize: 13,
          fontWeight: "900",
          letterSpacing: 1.4,
          fill: 0xfde68a,
        }),
      });
      waiting.anchor.set(0.5);
      waiting.position.set(bx + boardW / 2, by + boardH / 2);
      overlayLayer.addChild(waiting);
      return;
    }

    const activeBoard = board;
    const legalMoves =
      canAct && activeBoard.turn === myColor && activeBoard.phase === "moving"
        ? getLegalMoves(activeBoard)
        : [];
    const movableFromSet = new Set<BackgammonPointFrom>(legalMoves.map((m) => m.from));

    // Clear stale selection if no longer legal
    if (selectedFrom !== null && !movableFromSet.has(selectedFrom)) {
      selectedFrom = null;
    }

    const selectedMoves =
      selectedFrom !== null ? legalMoves.filter((m) => m.from === selectedFrom) : [];

    const checkerR = Math.max(
      compact ? 8.5 : 13,
      Math.min(20, Math.floor(colW * 0.43), Math.floor(triH / 9.5)),
    );
    const stackStep = Math.max(
      checkerR * 1.15,
      Math.min(checkerR * 1.9, (triH - checkerR * 2) / 4),
    );

    const oppColor: BackgammonColor = myColor === "white" ? "black" : "white";
    const barCenterX = barX + barW / 2;

    const getPointSlotPos = (idx: number, stackIndex: number) => {
      const vis = pointToVisual(idx);
      const k = Math.max(0, Math.min(4, stackIndex));
      return {
        x: slotCenterX(vis.slot),
        y: vis.isTop
          ? playY + checkerR + 4 + k * stackStep
          : playY + playH - checkerR - 4 - k * stackStep,
      };
    };

    const getBarPos = (color: BackgammonColor, stackIndex: number) => {
      const k = Math.max(0, Math.min(2, stackIndex));
      return {
        x: barCenterX,
        y: color === myColor ? playY + playH * 0.62 + k * 24 : playY + playH * 0.38 - k * 24,
      };
    };

    const getTrayPos = (color: BackgammonColor) => ({
      x: trayX + trayW / 2,
      y: color === myColor ? playY + trayHalfH + 12 + trayHalfH * 0.55 : playY + trayHalfH * 0.45,
    });

    const getFromOrigin = (from: BackgammonPointFrom, moverColor: BackgammonColor) => {
      if (from === "bar") {
        return getBarPos(moverColor, activeBoard.bar[moverColor]);
      }
      const countAtFrom = Math.abs(activeBoard.points[from] ?? 0);
      return getPointSlotPos(from, Math.min(4, countAtFrom));
    };

    const spawnFlyingChecker = (params: {
      sprite: Container;
      fromX: number;
      fromY: number;
      toX: number;
      toY: number;
      radius: number;
      duration?: number;
      arcBoost?: number;
      spin?: number;
      endScale?: number;
      removeOnEnd?: boolean;
      onComplete?: () => void;
    }) => {
      const dist = Math.hypot(params.toX - params.fromX, params.toY - params.fromY);
      const arcHeight = Math.max(24, Math.min(64, dist * 0.14 + (params.arcBoost ?? 12)));
      const shadow = new Graphics();
      shadow.circle(0, 0, params.radius * 0.96).fill({ color: 0x000000, alpha: 0.38 });
      shadow.position.set(params.fromX, params.fromY + 3);
      checkersLayer.addChild(shadow);

      params.sprite.position.set(params.fromX, params.fromY);
      activeTweens.push({
        node: params.sprite,
        shadow,
        fromX: params.fromX,
        fromY: params.fromY,
        toX: params.toX,
        toY: params.toY,
        arcHeight,
        spin: params.spin ?? 0,
        endScale: params.endScale ?? 1,
        removeOnEnd: params.removeOnEnd ?? false,
        elapsed: 0,
        duration: params.duration ?? 0.31,
        onComplete: params.onComplete,
      });
    };

    const lastAnimatedMove = mode.animateLastMove ? activeBoard.lastMove : null;
    const undoAnim = mode.undoEvent ?? null;
    const floatingSprites: Container[] = [];

    // Draw checkers on 24 points
    for (let idx = 0; idx < 24; idx++) {
      const val = activeBoard.points[idx] ?? 0;
      const { isTop, slot } = pointToVisual(idx);
      const cx = slotCenterX(slot);

      if (val !== 0) {
        const color: BackgammonColor = val > 0 ? "white" : "black";
        const count = Math.abs(val);
        const visible = Math.min(5, count);
        const isMovable = movableFromSet.has(idx);
        const isSelected = selectedFrom === idx;

        for (let k = 0; k < visible; k++) {
          const isOuter = k === visible - 1;
          const cy = isTop
            ? playY + checkerR + 4 + k * stackStep
            : playY + playH - checkerR - 4 - k * stackStep;

          // Case 1: Forward move landing on this point
          if (isOuter && lastAnimatedMove && lastAnimatedMove.to === idx) {
            const orig = getFromOrigin(lastAnimatedMove.from, color);
            const sprite = drawCheckerSprite(color, checkerR, {
              selected: isSelected,
              movable: isMovable,
              countLabel: count > 5 ? count : undefined,
              hideShadow: true,
            });
            const hitSparkX = cx;
            const hitSparkY = cy;
            const wasHit = lastAnimatedMove.hit;
            spawnFlyingChecker({
              sprite,
              fromX: orig.x,
              fromY: orig.y,
              toX: cx,
              toY: cy,
              radius: checkerR,
              duration: wasHit ? 0.3 : 0.29,
              onComplete: () => {
                if (wasHit && stageRef) {
                  stageRef.particles.burst({
                    x: hitSparkX,
                    y: hitSparkY,
                    count: 18,
                    colors: [0xf43f5e, 0xfb923c, 0xfde047, 0xffffff],
                    speedMin: 65,
                    speedMax: 195,
                  });
                }
              },
            });
            floatingSprites.push(sprite);
          } else if (
            // Case 2: Undo move returning checker back to its origin point!
            isOuter &&
            undoAnim &&
            undoAnim.move.from === idx &&
            color === undoAnim.color
          ) {
            const startPos =
              undoAnim.move.to === "off"
                ? getTrayPos(undoAnim.color)
                : getPointSlotPos(
                    undoAnim.move.to,
                    undoAnim.move.hit ? 0 : Math.abs(activeBoard.points[undoAnim.move.to] ?? 0),
                  );
            const sprite = drawCheckerSprite(color, checkerR, {
              selected: isSelected,
              movable: isMovable,
              countLabel: count > 5 ? count : undefined,
              hideShadow: true,
            });
            spawnFlyingChecker({
              sprite,
              fromX: startPos.x,
              fromY: startPos.y,
              toX: cx,
              toY: cy,
              radius: checkerR,
              duration: 0.25,
              arcBoost: 8,
            });
            floatingSprites.push(sprite);
          } else if (
            // Case 3: Undo move restoring a previously hit opponent blot from the bar!
            isOuter &&
            undoAnim &&
            undoAnim.move.hit &&
            undoAnim.move.to === idx &&
            color !== undoAnim.color
          ) {
            const oppBarOrigin = getBarPos(color, activeBoard.bar[color]);
            const sprite = drawCheckerSprite(color, checkerR, {
              countLabel: count > 5 ? count : undefined,
              hideShadow: true,
            });
            spawnFlyingChecker({
              sprite,
              fromX: oppBarOrigin.x,
              fromY: oppBarOrigin.y,
              toX: cx,
              toY: cy,
              radius: checkerR,
              duration: 0.28,
              arcBoost: 14,
            });
            floatingSprites.push(sprite);
          } else {
            const sprite = drawCheckerSprite(color, checkerR, {
              selected: isOuter && isSelected,
              movable: isOuter && isMovable,
              countLabel: isOuter && count > 5 ? count : undefined,
            });
            sprite.position.set(cx, cy);
            checkersLayer.addChild(sprite);
          }
        }
      }

      // Highlight if this point is a legal destination for the selected checker
      const destMove = selectedMoves.find((m) => m.to === idx);
      if (destMove) {
        const hl = new Graphics();
        const tipY = isTop ? playY + triH - 14 : playY + playH - triH + 14;
        const zoneY = isTop ? playY + 2 : playY + playH - triH;
        hl.roundRect(cx - colW / 2 + 3, zoneY, colW - 6, triH - 2, 6)
          .fill({ color: destMove.hit ? 0xf43f5e : 0x10b981, alpha: 0.26 })
          .stroke({ color: destMove.hit ? 0xfda4af : 0x34d399, width: 2.2 });
        hl.circle(cx, tipY, 12).fill(destMove.hit ? 0xe11d48 : 0x10b981);
        const dieLbl = new Text({
          text: `${destMove.die}`,
          style: new TextStyle({
            fontFamily: "JetBrains Mono, ui-monospace, monospace",
            fontSize: 11,
            fontWeight: "900",
            fill: 0xffffff,
          }),
        });
        dieLbl.anchor.set(0.5);
        dieLbl.position.set(cx, tipY);
        overlayLayer.addChild(hl, dieLbl);
      }

      // Clickable hit area for either moving to this destination OR selecting this point
      if (destMove || movableFromSet.has(idx)) {
        const hit = new Graphics();
        const hitY = isTop ? playY : playY + playH - triH;
        hit.rect(cx - colW / 2, hitY, colW, triH).fill({ color: 0xffffff, alpha: 0.001 });
        hit.eventMode = "static";
        hit.cursor = "pointer";
        hit.on("pointertap", () => {
          if (destMove) {
            selectedFrom = null;
            options.onMoveClick?.(destMove);
          } else if (movableFromSet.has(idx)) {
            selectedFrom = selectedFrom === idx ? null : idx;
            sound.click();
            render({});
          }
        });
        interactiveLayer.addChild(hit);
      }
    }

    // Draw Bar checkers (opponent top half of bar, mine bottom half of bar)
    const barCheckerR = Math.min(checkerR, barW * 0.44);
    const drawBarSide = (sideColor: BackgammonColor, count: number) => {
      if (count <= 0) return;
      const visible = Math.min(3, count);
      for (let k = 0; k < visible; k++) {
        const isTopChecker = k === visible - 1;
        const pos = getBarPos(sideColor, k);

        // Did this bar checker JUST get hit onto the bar by the opponent's move?
        const justKnockedHere =
          isTopChecker &&
          lastAnimatedMove &&
          lastAnimatedMove.hit &&
          typeof lastAnimatedMove.to === "number" &&
          ((activeBoard.points[lastAnimatedMove.to] ?? 0) > 0 ? "black" : "white") === sideColor;

        // Did an Undo just return our checker back onto the bar?
        const justUndoneToBar =
          isTopChecker && undoAnim && undoAnim.move.from === "bar" && undoAnim.color === sideColor;

        if (justKnockedHere && lastAnimatedMove && typeof lastAnimatedMove.to === "number") {
          const hitOrigin = getPointSlotPos(lastAnimatedMove.to, 0);
          const sprite = drawCheckerSprite(sideColor, barCheckerR, {
            selected: sideColor === myColor && selectedFrom === "bar",
            movable: sideColor === myColor && movableFromSet.has("bar"),
            countLabel: count > 3 ? count : undefined,
            hideShadow: true,
          });
          spawnFlyingChecker({
            sprite,
            fromX: hitOrigin.x,
            fromY: hitOrigin.y,
            toX: pos.x,
            toY: pos.y,
            radius: barCheckerR,
            duration: 0.4,
            arcBoost: 28,
            spin: Math.PI * 1.2,
          });
          floatingSprites.push(sprite);
        } else if (justUndoneToBar && undoAnim) {
          const fromPos =
            undoAnim.move.to === "off"
              ? getTrayPos(sideColor)
              : getPointSlotPos(
                  undoAnim.move.to,
                  Math.abs(activeBoard.points[undoAnim.move.to] ?? 0),
                );
          const sprite = drawCheckerSprite(sideColor, barCheckerR, {
            selected: sideColor === myColor && selectedFrom === "bar",
            movable: sideColor === myColor && movableFromSet.has("bar"),
            countLabel: count > 3 ? count : undefined,
            hideShadow: true,
          });
          spawnFlyingChecker({
            sprite,
            fromX: fromPos.x,
            fromY: fromPos.y,
            toX: pos.x,
            toY: pos.y,
            radius: barCheckerR,
            duration: 0.25,
          });
          floatingSprites.push(sprite);
        } else {
          const sprite = drawCheckerSprite(sideColor, barCheckerR, {
            selected: isTopChecker && sideColor === myColor && selectedFrom === "bar",
            movable: isTopChecker && sideColor === myColor && movableFromSet.has("bar"),
            countLabel: isTopChecker && count > 3 ? count : undefined,
          });
          sprite.position.set(pos.x, pos.y);
          checkersLayer.addChild(sprite);
        }
      }
    };

    drawBarSide(myColor, activeBoard.bar[myColor]);
    drawBarSide(oppColor, activeBoard.bar[oppColor]);

    if (activeBoard.bar[myColor] > 0 && movableFromSet.has("bar")) {
      const barHit = new Graphics();
      barHit
        .rect(barX, playY + playH * 0.5, barW, playH * 0.5)
        .fill({ color: 0xffffff, alpha: 0.001 });
      barHit.eventMode = "static";
      barHit.cursor = "pointer";
      barHit.on("pointertap", () => {
        selectedFrom = selectedFrom === "bar" ? null : "bar";
        sound.click();
        render({});
      });
      interactiveLayer.addChild(barHit);
    }

    // Bear-off flying checker animation when a checker was just borne off!
    if (lastAnimatedMove && lastAnimatedMove.to === "off") {
      // Determine mover color: if remainingDice still exists or turn stayed same, it's activeBoard.turn;
      // if turn flipped, it's the opponent of activeBoard.turn (unless winner is set).
      const moverColor: BackgammonColor =
        activeBoard.winner ??
        (activeBoard.phase === "rolling" ? opponentColorLocal(activeBoard.turn) : activeBoard.turn);
      const orig = getFromOrigin(lastAnimatedMove.from, moverColor);
      const dest = getTrayPos(moverColor);
      const flySprite = drawCheckerSprite(moverColor, checkerR, { hideShadow: true });
      spawnFlyingChecker({
        sprite: flySprite,
        fromX: orig.x,
        fromY: orig.y,
        toX: dest.x,
        toY: dest.y,
        radius: checkerR,
        duration: 0.34,
        endScale: 0.55,
        removeOnEnd: true,
        onComplete: () => {
          if (stageRef) {
            stageRef.particles.burst({
              x: dest.x,
              y: dest.y,
              count: 14,
              colors: [0x34d399, 0xfde047, 0xffffff],
              speedMin: 45,
              speedMax: 135,
            });
          }
        },
      });
      floatingSprites.push(flySprite);
    }

    // Draw Bear-Off Tray chips (top = opponent, bottom = mine)
    const drawTrayStack = (color: BackgammonColor, count: number, topY: number, trayH: number) => {
      const sliceH = Math.min(10, Math.floor((trayH - 28) / 15));
      for (let i = 0; i < count; i++) {
        const g = new Graphics();
        g.roundRect(trayX + 8, topY + trayH - 12 - (i + 1) * (sliceH + 1.5), trayW - 16, sliceH, 3)
          .fill(color === "white" ? 0xfef3c7 : 0x334155)
          .stroke({ color: color === "white" ? 0xd97706 : 0xf43f5e, width: 1 });
        checkersLayer.addChild(g);
      }
      const lbl = new Text({
        text: `${count}/15`,
        style: new TextStyle({
          fontFamily: "JetBrains Mono, ui-monospace, monospace",
          fontSize: 10,
          fontWeight: "900",
          fill: color === "white" ? 0xfde68a : 0xfda4af,
        }),
      });
      lbl.anchor.set(0.5);
      lbl.position.set(trayX + trayW / 2, topY + 12);
      checkersLayer.addChild(lbl);
    };

    drawTrayStack(oppColor, activeBoard.borneOff[oppColor], playY, trayHalfH);
    drawTrayStack(myColor, activeBoard.borneOff[myColor], playY + trayHalfH + 12, trayHalfH);

    // Bear-Off Destination Highlight when selected checker can bear off!
    const bearOffMove = selectedMoves.find((m) => m.to === "off");
    if (bearOffMove) {
      const myTrayY = playY + trayHalfH + 12;
      const hl = new Graphics();
      hl.roundRect(trayX - 2, myTrayY - 2, trayW + 4, trayHalfH + 4, 10)
        .fill({ color: 0x10b981, alpha: 0.25 })
        .stroke({ color: 0x34d399, width: 2.5 });
      const offTxt = new Text({
        text: `OFF\n(${bearOffMove.die})`,
        style: new TextStyle({
          fontFamily: "JetBrains Mono, ui-monospace, monospace",
          fontSize: 11,
          fontWeight: "900",
          align: "center",
          fill: 0x6ee7b7,
        }),
      });
      offTxt.anchor.set(0.5);
      offTxt.position.set(trayX + trayW / 2, myTrayY + trayHalfH / 2);
      overlayLayer.addChild(hl, offTxt);

      const hit = new Graphics();
      hit.rect(trayX, myTrayY, trayW, trayHalfH).fill({ color: 0xffffff, alpha: 0.001 });
      hit.eventMode = "static";
      hit.cursor = "pointer";
      hit.on("pointertap", () => {
        selectedFrom = null;
        options.onMoveClick?.(bearOffMove);
      });
      interactiveLayer.addChild(hit);
    }

    // Center Felt Dice Display OR Interactive "ROLL DICE" Button
    const centerY = playY + playH / 2;
    const isMyBoardTurn = activeBoard.turn === myColor;
    const diceAnchorX = isMyBoardTurn ? rightHalfX + halfW / 2 : playX + halfW / 2;
    const actionAnchorX = playX + halfW / 2;

    if (activeBoard.phase === "rolling" && canAct && isMyBoardTurn) {
      const btnW = compact ? Math.min(116, Math.floor(halfW * 0.94)) : 148;
      const btnH = compact ? 34 : 40;
      const btn = new Container();
      btn.position.set(diceAnchorX - btnW / 2, centerY - btnH / 2);
      const bg = drawRoundedPanel({
        width: btnW,
        height: btnH,
        radius: 10,
        fill: 0x10b981,
        stroke: 0xa7f3d0,
        strokeWidth: 2,
      });
      const lbl = new Text({
        text: compact ? "🎲 ROLL" : "🎲  ROLL DICE",
        style: new TextStyle({
          fontFamily: "Inter, system-ui, sans-serif",
          fontSize: compact ? 11 : 13,
          fontWeight: "900",
          letterSpacing: 0.8,
          fill: 0x022c22,
        }),
      });
      lbl.anchor.set(0.5);
      lbl.position.set(btnW / 2, btnH / 2);
      btn.addChild(bg, lbl);
      btn.eventMode = "static";
      btn.cursor = "pointer";
      btn.on("pointertap", () => {
        options.onRollClick?.();
      });
      interactiveLayer.addChild(btn);
    } else if (activeBoard.dice) {
      const [d1, d2] = activeBoard.dice;
      const isDoubles = d1 === d2;
      const rem = [...activeBoard.remainingDice];
      const diceToDraw: { val: number; used: boolean }[] = [];

      if (isDoubles) {
        const remCount = rem.length;
        for (let i = 0; i < 4; i++) {
          diceToDraw.push({ val: d1, used: i >= remCount });
        }
      } else {
        const remCopy = [...rem];
        const idx1 = remCopy.indexOf(d1);
        const used1 = idx1 === -1;
        if (!used1) remCopy.splice(idx1, 1);
        const idx2 = remCopy.indexOf(d2);
        const used2 = idx2 === -1;
        diceToDraw.push({ val: d1, used: used1 }, { val: d2, used: used2 });
      }

      const dieSize = compact
        ? isDoubles
          ? Math.max(20, Math.min(26, Math.floor((halfW - 18) / 4)))
          : 28
        : isDoubles
          ? 32
          : 38;
      const gap = compact ? 5 : 9;
      const totalW = diceToDraw.length * dieSize + (diceToDraw.length - 1) * gap;
      const startX = diceAnchorX - totalW / 2 + dieSize / 2;

      const tapDiceConfirms =
        canAct && isMyBoardTurn && activeBoard.phase === "moving" && canConfirm;

      for (let i = 0; i < diceToDraw.length; i++) {
        const d = diceToDraw[i]!;
        const targetX = startX + i * (dieSize + gap);
        const targetY = centerY;
        const { container, face, staticShadow } = drawDieSprite(
          d.val,
          dieSize,
          d.used,
          tapDiceConfirms,
        );

        if (mode.animateDiceRoll) {
          staticShadow.visible = false;
          const throwDir = isMyBoardTurn ? 1 : -1;
          const fromX = targetX + throwDir * Math.min(165, halfW * 0.72) + i * 10;
          const fromY = targetY - 22 + (i % 2 === 0 ? -18 : 18);
          const endRot = (i % 2 === 0 ? -1 : 1) * 0.05;
          const startRot = throwDir * (Math.PI * 3.1 + i * 0.9);
          const dynShadow = new Graphics();
          const r = Math.max(5, Math.round(dieSize * 0.21));
          dynShadow
            .roundRect(-dieSize / 2, -dieSize / 2, dieSize, dieSize, r)
            .fill({ color: 0x000000, alpha: 0.4 });
          dynShadow.position.set(fromX, fromY);
          overlayLayer.addChild(dynShadow);

          container.position.set(fromX, fromY);
          overlayLayer.addChild(container);

          const isLastDie = i === diceToDraw.length - 1;
          activeDieTweens.push({
            node: container,
            face,
            shadow: dynShadow,
            staticShadow,
            dieSize,
            finalValue: d.val,
            used: d.used,
            fromX,
            fromY,
            toX: targetX,
            toY: targetY,
            startRot,
            endRot,
            delay: i * 0.05,
            duration: 0.52,
            elapsed: 0,
            lastSwapAt: -1,
            snapped: false,
            onLanded:
              isLastDie && isDoubles
                ? () => {
                    if (stageRef) {
                      stageRef.particles.burst({
                        x: diceAnchorX,
                        y: centerY,
                        count: 26,
                        colors: [0xfde047, 0xf59e0b, 0x34d399, 0xffffff],
                        speedMin: 60,
                        speedMax: 190,
                      });
                    }
                  }
                : undefined,
          });
        } else {
          container.position.set(targetX, targetY);
          container.rotation = (i % 2 === 0 ? -1 : 1) * 0.04;
          overlayLayer.addChild(container);
        }
      }

      // Tap dice to confirm when all playable dice are spent!
      if (tapDiceConfirms) {
        const diceHit = new Graphics();
        diceHit
          .roundRect(
            startX - dieSize / 2 - 8,
            centerY - dieSize / 2 - 8,
            totalW + 16,
            dieSize + 16,
            10,
          )
          .fill({ color: 0xffffff, alpha: 0.001 });
        diceHit.eventMode = "static";
        diceHit.cursor = "pointer";
        diceHit.on("pointertap", () => {
          sound.turnConfirm();
          options.onConfirmClick?.();
        });
        interactiveLayer.addChild(diceHit);
      }
    }

    // On-Board Tactile Undo & Confirm Buttons (sits cleanly in the open left felt corridor on my turn!)
    if (canAct && isMyBoardTurn && activeBoard.phase === "moving" && (canUndo || canConfirm)) {
      const btnH = compact ? 30 : 34;
      const gap = compact ? 6 : 10;
      const showBoth = canUndo && canConfirm;
      const undoW = compact
        ? showBoth
          ? Math.min(62, Math.floor((halfW - gap - 8) / 2))
          : 82
        : 90;
      const confirmW = compact
        ? showBoth
          ? Math.min(72, Math.floor((halfW - gap - 8) / 2))
          : 92
        : 108;
      const totalBtnsW = (canUndo ? undoW : 0) + (canConfirm ? confirmW : 0) + (showBoth ? gap : 0);
      let cursorX = actionAnchorX - totalBtnsW / 2;

      if (canUndo) {
        const undoBtn = new Container();
        undoBtn.position.set(cursorX, centerY - btnH / 2);
        const bg = drawRoundedPanel({
          width: undoW,
          height: btnH,
          radius: 9,
          fill: 0x451a03,
          stroke: 0xf59e0b,
          strokeWidth: 1.8,
        });
        const lbl = new Text({
          text: compact ? "↩" : "↩ UNDO",
          style: new TextStyle({
            fontFamily: "Inter, system-ui, sans-serif",
            fontSize: compact ? 13 : 11,
            fontWeight: "900",
            letterSpacing: 0.6,
            fill: 0xfde68a,
          }),
        });
        lbl.anchor.set(0.5);
        lbl.position.set(undoW / 2, btnH / 2);
        undoBtn.addChild(bg, lbl);
        undoBtn.eventMode = "static";
        undoBtn.cursor = "pointer";
        undoBtn.on("pointertap", () => {
          options.onUndoClick?.();
        });
        interactiveLayer.addChild(undoBtn);
        cursorX += undoW + gap;
      }

      if (canConfirm) {
        const okBtn = new Container();
        okBtn.position.set(cursorX, centerY - btnH / 2);
        const bg = drawRoundedPanel({
          width: confirmW,
          height: btnH,
          radius: 9,
          fill: 0x10b981,
          stroke: 0xa7f3d0,
          strokeWidth: 2,
        });
        const lbl = new Text({
          text: compact ? "✓ OK" : "✓ DONE",
          style: new TextStyle({
            fontFamily: "Inter, system-ui, sans-serif",
            fontSize: compact ? 11 : 12,
            fontWeight: "900",
            letterSpacing: 0.8,
            fill: 0x022c22,
          }),
        });
        lbl.anchor.set(0.5);
        lbl.position.set(confirmW / 2, btnH / 2);
        okBtn.addChild(bg, lbl);
        okBtn.eventMode = "static";
        okBtn.cursor = "pointer";
        okBtn.on("pointertap", () => {
          sound.turnConfirm();
          options.onConfirmClick?.();
        });
        interactiveLayer.addChild(okBtn);
      }
    }

    // Add flying checkers last so they soar cleanly above all stationary stacks
    for (const sp of floatingSprites) {
      checkersLayer.addChild(sp);
    }
  }

  render({});

  return {
    updateState(nextBoard, nextColor, nextCanAct, extras) {
      const nextCanUndo = Boolean(extras?.canUndo);
      const nextCanConfirm = Boolean(extras?.canConfirm);
      const undoSeq = extras?.undoEvent?.seq ?? 0;

      const sig = nextBoard
        ? `${nextBoard.moveCount}|${nextBoard.stepSeq ?? 0}|${nextBoard.turn}|${nextBoard.phase}|${nextBoard.dice?.join(",") ?? ""}|${nextBoard.remainingDice.join(",")}|${(nextBoard.homeHitLockedPoints ?? []).join(",")}|${nextBoard.points.join(",")}|${nextBoard.bar.white},${nextBoard.bar.black}|${nextBoard.borneOff.white},${nextBoard.borneOff.black}|${nextColor}|${nextCanAct ? 1 : 0}|${nextCanUndo ? 1 : 0}|${nextCanConfirm ? 1 : 0}|${undoSeq}`
        : `null|${nextColor}|${nextCanAct ? 1 : 0}`;
      if (sig === lastRenderSig) {
        return;
      }
      const isFirstHydration = lastRenderSig === "";
      lastRenderSig = sig;

      const isUndo = Boolean(extras?.undoEvent && undoSeq > lastUndoSeq);
      if (isUndo) {
        lastUndoSeq = undoSeq;
      }

      if (
        !isUndo &&
        nextBoard !== null &&
        prevMoveCount > 0 &&
        nextBoard.moveCount < prevMoveCount
      ) {
        prevMoveCount = 0;
        prevWinner = null;
      }

      const nextStepSeq = nextBoard?.stepSeq ?? nextBoard?.moveCount ?? -1;
      const nextDiceKey = nextBoard?.dice ? `${nextBoard.dice[0]}-${nextBoard.dice[1]}` : "";

      const moved =
        !isUndo && nextBoard !== null && prevMoveCount >= 0 && nextBoard.moveCount > prevMoveCount;
      const justHit = moved && nextBoard?.lastMove?.hit === true;
      const justBearOff = moved && nextBoard?.lastMove?.to === "off";
      const justFinished = nextBoard !== null && nextBoard.winner !== null && prevWinner === null;

      // Detect fresh dice roll (opening roll, rolling->moving transition, turn flip with new dice, or replay roll step)
      const justRolledDice =
        !isUndo &&
        !moved &&
        nextBoard !== null &&
        nextBoard.dice !== null &&
        ((nextBoard.phase === "moving" &&
          ((isFirstHydration && nextBoard.moveCount === 0) ||
            prevPhase === "rolling" ||
            prevDiceKey === "" ||
            (prevTurn !== null && prevTurn !== nextBoard.turn))) ||
          (prevStepSeq >= 0 && nextStepSeq > prevStepSeq && nextBoard.moveCount === prevMoveCount));

      board = nextBoard;
      myColor = nextColor;
      canAct = nextCanAct;
      canUndo = nextCanUndo;
      canConfirm = nextCanConfirm;
      prevMoveCount = nextBoard?.moveCount ?? -1;
      prevStepSeq = nextStepSeq;
      prevTurn = nextBoard?.turn ?? null;
      prevPhase = nextBoard?.phase ?? null;
      prevDiceKey = nextDiceKey;
      prevWinner = nextBoard?.winner ?? null;

      if (!canAct || board?.turn !== myColor || board?.phase !== "moving") {
        selectedFrom = null;
      }

      render({
        animateLastMove: moved,
        animateDiceRoll: justRolledDice,
        undoEvent: isUndo ? extras?.undoEvent : null,
      });

      // Trigger rich Backgammon audio!
      if (justFinished && stageRef && nextBoard?.winner) {
        if (nextBoard.winner === myColor) {
          sound.bigWin();
          stageRef.particles.burst({
            x: stageRef.width / 2,
            y: stageRef.height / 2,
            count: 48,
            colors: [0xfde047, 0x34d399, 0x38bdf8, 0xffffff],
            speedMin: 120,
            speedMax: 320,
          });
        } else {
          sound.lose();
        }
      } else if (isUndo) {
        sound.undoMove();
      } else if (justRolledDice && nextBoard?.dice) {
        sound.diceRoll(nextBoard.dice[0] === nextBoard.dice[1]);
      } else if (justHit) {
        sound.checkerHit();
      } else if (justBearOff) {
        sound.bearOff();
      } else if (moved) {
        sound.woodClack(0.94 + Math.random() * 0.14);
      }
    },

    setMuted(muted) {
      sound.setMuted(muted);
    },

    destroy() {
      sound.destroy();
      stage.destroy();
    },
  };
}

function opponentColorLocal(color: BackgammonColor): BackgammonColor {
  return color === "white" ? "black" : "white";
}
