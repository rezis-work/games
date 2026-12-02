import { PixiStage, SoundEngine, drawRoundedPanel } from "@casino/engine";
import { Container, Graphics, Text, TextStyle } from "pixi.js";
import {
  type BackgammonBoardState,
  type BackgammonColor,
  type BackgammonMove,
  type BackgammonPointFrom,
  getLegalMoves,
} from "./logic.js";

export interface BackgammonRendererOptions {
  readonly container: HTMLElement;
  readonly myColor: BackgammonColor;
  readonly onRollClick?: () => void;
  readonly onMoveClick?: (move: BackgammonMove) => void;
  readonly signal?: AbortSignal;
}

export interface BackgammonRendererHandle {
  updateState(board: BackgammonBoardState | null, myColor: BackgammonColor, canAct: boolean): void;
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

function drawDieSprite(value: number, size: number, used: boolean): Container {
  const c = new Container();
  const h = size / 2;
  const g = new Graphics();
  g.roundRect(-h + 2, -h + 3, size, size, 8).fill({ color: 0x000000, alpha: used ? 0.15 : 0.4 });
  g.roundRect(-h, -h, size, size, 8)
    .fill({ color: used ? 0x94a3b8 : 0xfefce8, alpha: used ? 0.45 : 1 })
    .stroke({ color: used ? 0x64748b : 0xf59e0b, width: 1.8 });

  const pips = PIP_COORDS[value] ?? PIP_COORDS[1]!;
  for (const [px, py] of pips) {
    g.circle(px * size, py * size, size * 0.095).fill(used ? 0x334155 : 0x0f172a);
  }
  c.addChild(g);
  return c;
}

function drawCheckerSprite(
  color: BackgammonColor,
  radius: number,
  options?: { selected?: boolean; movable?: boolean; countLabel?: number },
): Container {
  const c = new Container();
  const g = new Graphics();

  // Outer drop shadow
  g.circle(0, 2.5, radius).fill({ color: 0x000000, alpha: 0.4 });

  if (options?.selected) {
    g.circle(0, 0, radius + 4).stroke({ color: 0xfde047, width: 3 });
  } else if (options?.movable) {
    g.circle(0, 0, radius + 2.5).stroke({ color: 0x34d399, width: 2, alpha: 0.9 });
  }

  if (color === "white") {
    g.circle(0, 0, radius).fill(0xfef3c7).stroke({ color: 0xd97706, width: 2 });
    g.circle(0, 0, radius * 0.72).stroke({ color: 0xf59e0b, width: 1.4, alpha: 0.65 });
    g.circle(-radius * 0.25, -radius * 0.25, radius * 0.22).fill({ color: 0xffffff, alpha: 0.6 });
  } else {
    g.circle(0, 0, radius).fill(0x1e293b).stroke({ color: 0xf43f5e, width: 2 });
    g.circle(0, 0, radius * 0.72).stroke({ color: 0x9f1239, width: 1.4, alpha: 0.75 });
    g.circle(-radius * 0.25, -radius * 0.25, radius * 0.2).fill({ color: 0x94a3b8, alpha: 0.3 });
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
  readonly fromX: number;
  readonly fromY: number;
  readonly toX: number;
  readonly toY: number;
  elapsed: number;
  readonly duration: number;
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - (1 - c) ** 3;
}

export async function mountBackgammonRenderer(
  options: BackgammonRendererOptions,
): Promise<BackgammonRendererHandle> {
  const sound = new SoundEngine();
  let stageRef: PixiStage | null = null;
  let board: BackgammonBoardState | null = null;
  let myColor: BackgammonColor = options.myColor;
  let canAct = false;
  let selectedFrom: BackgammonPointFrom | null = null;
  let prevMoveCount = -1;
  let prevWinner: BackgammonColor | null = null;
  let lastRenderSig = "";
  let lastBoardW = 0;
  let lastBoardH = 0;
  let lastBoardColor: BackgammonColor | null = null;
  let activeTweens: CheckerTween[] = [];

  const boardLayer = new Container();
  const checkersLayer = new Container();
  const overlayLayer = new Container();
  const interactiveLayer = new Container();

  function stepTweens(deltaMs: number): void {
    if (activeTweens.length === 0) return;
    const dt = Math.min(0.05, deltaMs / 1000);
    const remaining: CheckerTween[] = [];
    for (const tw of activeTweens) {
      if (tw.node.destroyed) continue;
      tw.elapsed += dt;
      const raw = Math.min(1, tw.elapsed / tw.duration);
      const t = easeOutCubic(raw);
      tw.node.position.set(tw.fromX + (tw.toX - tw.fromX) * t, tw.fromY + (tw.toY - tw.fromY) * t);
      if (raw < 1) {
        remaining.push(tw);
      }
    }
    activeTweens = remaining;
  }

  const stage = await PixiStage.create({
    container: options.container,
    backgroundColor: 0x0b101d,
    signal: options.signal,
    onResize: () => render(false),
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
      // White home = 0..5 at bottom-right (slots 11..6), 6..11 bottom-left (slots 5..0)
      // Top: 12..23 left-to-right (slots 0..11)
      if (index >= 12) {
        return { isTop: true, slot: index - 12 };
      }
      return { isTop: false, slot: 11 - index };
    }
    // Black home = 18..23 at bottom-right (slots 6..11), 12..17 bottom-left (slots 0..5)
    // Top: 11..0 left-to-right (slots 0..11)
    if (index < 12) {
      return { isTop: true, slot: 11 - index };
    }
    return { isTop: false, slot: index - 12 };
  }

  function render(animateLastMove = false): void {
    if (!stageRef) return;
    const w = stageRef.width;
    const h = stageRef.height;

    activeTweens = [];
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

    const lastAnimatedMove = animateLastMove ? activeBoard.lastMove : null;
    const barCenterXRef = barX + barW / 2;
    const getFromOrigin = (from: BackgammonPointFrom, moverColor: BackgammonColor) => {
      if (from === "bar") {
        return {
          x: barCenterXRef,
          y: moverColor === myColor ? playY + playH * 0.62 : playY + playH * 0.38,
        };
      }
      const vis = pointToVisual(from);
      const countAtFrom = Math.abs(activeBoard.points[from] ?? 0);
      const k = Math.min(4, countAtFrom);
      return {
        x: slotCenterX(vis.slot),
        y: vis.isTop
          ? playY + checkerR + 4 + k * stackStep
          : playY + playH - checkerR - 4 - k * stackStep,
      };
    };

    // Draw checkers on 24 points
    let animatedDestChecker: Container | null = null;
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
          const sprite = drawCheckerSprite(color, checkerR, {
            selected: isOuter && isSelected,
            movable: isOuter && isMovable,
            countLabel: isOuter && count > 5 ? count : undefined,
          });
          if (isOuter && lastAnimatedMove && lastAnimatedMove.to === idx) {
            const orig = getFromOrigin(lastAnimatedMove.from, color);
            sprite.position.set(orig.x, orig.y);
            activeTweens.push({
              node: sprite,
              fromX: orig.x,
              fromY: orig.y,
              toX: cx,
              toY: cy,
              elapsed: 0,
              duration: 0.28,
            });
            animatedDestChecker = sprite;
          } else {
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
          .fill({ color: destMove.hit ? 0xf43f5e : 0x10b981, alpha: 0.25 })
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
            sound.cardFlip();
            options.onMoveClick?.(destMove);
            render();
          } else if (movableFromSet.has(idx)) {
            selectedFrom = selectedFrom === idx ? null : idx;
            sound.click();
            render();
          }
        });
        interactiveLayer.addChild(hit);
      }
    }

    // Draw Bar checkers (opponent top half of bar, mine bottom half of bar)
    const oppColor: BackgammonColor = myColor === "white" ? "black" : "white";
    const barCenterX = barX + barW / 2;

    const myBarCount = activeBoard.bar[myColor];
    if (myBarCount > 0) {
      const visible = Math.min(3, myBarCount);
      for (let k = 0; k < visible; k++) {
        const isTopChecker = k === visible - 1;
        const sprite = drawCheckerSprite(myColor, Math.min(checkerR, barW * 0.44), {
          selected: isTopChecker && selectedFrom === "bar",
          movable: isTopChecker && movableFromSet.has("bar"),
          countLabel: isTopChecker && myBarCount > 3 ? myBarCount : undefined,
        });
        sprite.position.set(barCenterX, playY + playH * 0.62 + k * 24);
        checkersLayer.addChild(sprite);
      }
      if (movableFromSet.has("bar")) {
        const barHit = new Graphics();
        barHit
          .rect(barX, playY + playH * 0.5, barW, playH * 0.5)
          .fill({ color: 0xffffff, alpha: 0.001 });
        barHit.eventMode = "static";
        barHit.cursor = "pointer";
        barHit.on("pointertap", () => {
          selectedFrom = selectedFrom === "bar" ? null : "bar";
          sound.click();
          render();
        });
        interactiveLayer.addChild(barHit);
      }
    }

    const oppBarCount = activeBoard.bar[oppColor];
    if (oppBarCount > 0) {
      const visible = Math.min(3, oppBarCount);
      for (let k = 0; k < visible; k++) {
        const sprite = drawCheckerSprite(oppColor, Math.min(checkerR, barW * 0.44), {
          countLabel: k === visible - 1 && oppBarCount > 3 ? oppBarCount : undefined,
        });
        sprite.position.set(barCenterX, playY + playH * 0.38 - k * 24);
        checkersLayer.addChild(sprite);
      }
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
        sound.gem(4);
        options.onMoveClick?.(bearOffMove);
        render();
      });
      interactiveLayer.addChild(hit);
    }

    // Center Felt Dice Display OR Interactive "ROLL DICE" Button
    const centerY = playY + playH / 2;
    const diceAnchorX = activeBoard.turn === myColor ? rightHalfX + halfW / 2 : playX + halfW / 2;

    if (activeBoard.phase === "rolling" && canAct && activeBoard.turn === myColor) {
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
        sound.bet();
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
      const gap = compact ? 5 : 8;
      const totalW = diceToDraw.length * dieSize + (diceToDraw.length - 1) * gap;
      const startX = diceAnchorX - totalW / 2 + dieSize / 2;

      for (let i = 0; i < diceToDraw.length; i++) {
        const d = diceToDraw[i]!;
        const sprite = drawDieSprite(d.val, dieSize, d.used);
        sprite.position.set(startX + i * (dieSize + gap), centerY);
        overlayLayer.addChild(sprite);
      }
    }
    if (animatedDestChecker) {
      checkersLayer.addChild(animatedDestChecker);
    }
  }

  render(false);

  return {
    updateState(nextBoard, nextColor, nextCanAct) {
      const sig = nextBoard
        ? `${nextBoard.moveCount}|${nextBoard.stepSeq ?? 0}|${nextBoard.turn}|${nextBoard.phase}|${nextBoard.dice?.join(",") ?? ""}|${nextBoard.remainingDice.join(",")}|${nextBoard.points.join(",")}|${nextBoard.bar.white},${nextBoard.bar.black}|${nextBoard.borneOff.white},${nextBoard.borneOff.black}|${nextColor}|${nextCanAct ? 1 : 0}`
        : `null|${nextColor}|${nextCanAct ? 1 : 0}`;
      if (sig === lastRenderSig) {
        return;
      }
      lastRenderSig = sig;

      if (nextBoard !== null && prevMoveCount > 0 && nextBoard.moveCount < prevMoveCount) {
        prevMoveCount = 0;
        prevWinner = null;
      }

      const moved = nextBoard !== null && prevMoveCount >= 0 && nextBoard.moveCount > prevMoveCount;
      const justHit = moved && nextBoard?.lastMove?.hit === true;
      const justFinished = nextBoard !== null && nextBoard.winner !== null && prevWinner === null;

      board = nextBoard;
      myColor = nextColor;
      canAct = nextCanAct;
      prevMoveCount = nextBoard?.moveCount ?? -1;
      prevWinner = nextBoard?.winner ?? null;

      if (!canAct || board?.turn !== myColor || board?.phase !== "moving") {
        selectedFrom = null;
      }

      render(moved);

      if (justFinished && stageRef && nextBoard?.winner) {
        if (nextBoard.winner === myColor) {
          sound.bigWin();
          stageRef.particles.burst({
            x: stageRef.width / 2,
            y: stageRef.height / 2,
            count: 46,
            colors: [0xfde047, 0x34d399, 0x38bdf8, 0xffffff],
            speedMin: 120,
            speedMax: 320,
          });
        } else {
          sound.lose();
        }
      } else if (justHit) {
        sound.boom();
      } else if (moved) {
        sound.tick(1.05);
      }
    },

    setMuted(muted) {
      sound.setMuted(muted);
    },

    destroy() {
      stage.destroy();
    },
  };
}
