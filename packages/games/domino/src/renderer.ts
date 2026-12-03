import { PixiStage, SoundEngine, drawRoundedPanel } from "@casino/engine";
import {
  Container,
  type FederatedPointerEvent,
  Graphics,
  Rectangle,
  Text,
  TextStyle,
} from "pixi.js";
import type {
  DominoAction,
  DominoChainTile,
  DominoEnd,
  DominoPlayerView,
  DominoTile,
} from "./logic.js";

export interface DominoPlaybackOverlay {
  readonly chain?: readonly DominoChainTile[];
  readonly anchorIndex?: number;
  readonly highlightTileId?: string | null;
  readonly myHand?: readonly DominoTile[];
  readonly oppTileCount?: number;
  readonly boneyardCount?: number;
  readonly bannerText?: string | null;
  readonly bannerTone?: "win" | "loss" | "info" | "knock" | "domino";
  readonly holdHands?: boolean;
}

export interface DominoRendererOptions {
  readonly container: HTMLElement;
  readonly onAction?: (action: DominoAction) => void;
  readonly signal?: AbortSignal;
}

export interface DominoRendererHandle {
  updateState(
    view: DominoPlayerView | null,
    canAct: boolean,
    locale?: "en" | "ka",
    playback?: DominoPlaybackOverlay | null,
  ): void;
  setMuted(muted: boolean): void;
  destroy(): void;
}

/** Authentic tournament enamel pip colors for instant visual recognition */
const PIP_COLORS: Record<number, number> = {
  1: 0xdc2626, // Crimson
  2: 0x059669, // Emerald
  3: 0x2563eb, // Cobalt
  4: 0xd97706, // Amber
  5: 0x7c3aed, // Violet
  6: 0x0f172a, // Deep Onyx
};

/** 3x3 normalized pip coordinates inside a single half-square (-1..+1) */
const PIP_LAYOUTS: Record<number, readonly [number, number][]> = {
  0: [],
  1: [[0, 0]],
  2: [
    [-0.56, -0.56],
    [0.56, 0.56],
  ],
  3: [
    [-0.56, -0.56],
    [0, 0],
    [0.56, 0.56],
  ],
  4: [
    [-0.56, -0.56],
    [0.56, -0.56],
    [-0.56, 0.56],
    [0.56, 0.56],
  ],
  5: [
    [-0.56, -0.56],
    [0.56, -0.56],
    [0, 0],
    [-0.56, 0.56],
    [0.56, 0.56],
  ],
  6: [
    [-0.56, -0.58],
    [0.56, -0.58],
    [-0.56, 0],
    [0.56, 0],
    [-0.56, 0.58],
    [0.56, 0.58],
  ],
};

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - (1 - c) ** 3;
}

function drawPipsInHalf(
  g: Graphics,
  pips: number,
  cx: number,
  cy: number,
  halfSize: number,
  horizontal: boolean,
) {
  const coords = PIP_LAYOUTS[pips] ?? [];
  const color = PIP_COLORS[pips] ?? 0x0f172a;
  const r = Math.max(2.1, halfSize * 0.145);
  const spread = halfSize * 0.5;
  for (const [nx, ny] of coords) {
    // Rotate 6-pip layout along the long axis so it looks balanced in both orientations
    const px = horizontal ? cx + ny * spread : cx + nx * spread;
    const py = horizontal ? cy + nx * spread : cy + ny * spread;
    g.circle(px, py + 0.6, r);
    g.fill({ color: 0x000000, alpha: 0.14 });
    g.circle(px, py, r);
    g.fill({ color });
  }
}

/**
 * Draws a sculpted ivory domino tile centered at (0,0).
 * - If orientation === "vertical": `firstPip` is on TOP, `secondPip` is on BOTTOM.
 * - If orientation === "horizontal": `firstPip` is on LEFT, `secondPip` is on RIGHT.
 */
function drawDominoTile(
  firstPip: number,
  secondPip: number,
  shortSide: number,
  orientation: "horizontal" | "vertical",
  options: {
    playable?: boolean;
    selected?: boolean;
    highlighted?: boolean;
    dimmed?: boolean;
  } = {},
): Container {
  const wrap = new Container();
  const longSide = shortSide * 2;
  const w = orientation === "horizontal" ? longSide : shortSide;
  const h = orientation === "horizontal" ? shortSide : longSide;
  const radius = Math.max(4, shortSide * 0.18);

  // Drop shadow
  const shadow = new Graphics();
  shadow.roundRect(-w / 2 + 2.5, -h / 2 + 4, w, h, radius);
  shadow.fill({ color: 0x000000, alpha: 0.48 });
  wrap.addChild(shadow);

  // Selection / playable / newly played highlight halo
  if (options.selected || options.highlighted || options.playable) {
    const glow = new Graphics();
    const glowColor = options.selected ? 0xfbbf24 : options.highlighted ? 0x34d399 : 0x38bdf8;
    glow.roundRect(-w / 2 - 3, -h / 2 - 3, w + 6, h + 6, radius + 2.5);
    glow.fill({
      color: glowColor,
      alpha: options.selected || options.highlighted ? 0.52 : 0.22,
    });
    wrap.addChild(glow);
  }

  // Sculpted ivory body + bevel
  const body = new Graphics();
  body.roundRect(-w / 2, -h / 2, w, h, radius);
  body.fill({ color: 0xfaf6eb });
  body.stroke({
    width: options.selected ? 2.6 : options.highlighted ? 2.4 : options.playable ? 2 : 1.3,
    color: options.selected
      ? 0xf59e0b
      : options.highlighted
        ? 0x10b981
        : options.playable
          ? 0x38bdf8
          : 0xb8a88a,
  });

  // Subtle top glossy rim
  body.roundRect(-w / 2 + 1.5, -h / 2 + 1.5, w - 3, h - 3, Math.max(3, radius - 1.5));
  body.stroke({ width: 1, color: 0xffffff, alpha: 0.65 });

  // Center brass divider bar + spinner pin
  if (orientation === "horizontal") {
    body.moveTo(0, -h / 2 + 4);
    body.lineTo(0, h / 2 - 4);
    body.stroke({ width: 1.5, color: 0xc2a36b });
  } else {
    body.moveTo(-w / 2 + 4, 0);
    body.lineTo(w / 2 - 4, 0);
    body.stroke({ width: 1.5, color: 0xc2a36b });
  }
  body.circle(0, 0, Math.max(1.8, shortSide * 0.065));
  body.fill({ color: 0xd4af37 });

  // Draw pips on both halves
  const halfOffset = shortSide / 2;
  if (orientation === "horizontal") {
    drawPipsInHalf(body, firstPip, -halfOffset, 0, shortSide, true);
    drawPipsInHalf(body, secondPip, halfOffset, 0, shortSide, true);
  } else {
    drawPipsInHalf(body, firstPip, 0, -halfOffset, shortSide, false);
    drawPipsInHalf(body, secondPip, 0, halfOffset, shortSide, false);
  }

  wrap.addChild(body);
  if (options.dimmed) {
    wrap.alpha = 0.56;
  }
  return wrap;
}

function drawDominoBack(w: number, h: number): Container {
  const wrap = new Container();
  const r = Math.max(4, Math.min(w, h) * 0.18);
  const g = new Graphics();
  g.roundRect(-w / 2 + 2, -h / 2 + 3, w, h, r);
  g.fill({ color: 0x000000, alpha: 0.42 });
  g.roundRect(-w / 2, -h / 2, w, h, r);
  g.fill({ color: 0x1a2634 });
  g.stroke({ width: 1.4, color: 0xd4a348 });
  g.roundRect(-w / 2 + 3.5, -h / 2 + 3.5, w - 7, h - 7, Math.max(2, r - 2));
  g.stroke({ width: 0.9, color: 0xfbbf24, alpha: 0.45 });
  // Decorative diamond emblem
  const s = Math.min(w, h) * 0.2;
  g.poly([0, -s, s, 0, 0, s, -s, 0]);
  g.fill({ color: 0xd4a348, alpha: 0.65 });
  wrap.addChild(g);
  return wrap;
}

type Dir = "E" | "W" | "N" | "S";

interface PlacedTileLayout {
  readonly tile: DominoChainTile;
  readonly cx: number;
  readonly cy: number;
  readonly orientation: "horizontal" | "vertical";
  /** Value rendered in the visual top/left half */
  readonly firstPip: number;
  /** Value rendered in the visual bottom/right half */
  readonly secondPip: number;
  readonly w: number;
  readonly h: number;
}

interface DropTargetLayout {
  readonly end: DominoEnd;
  readonly cx: number;
  readonly cy: number;
  readonly w: number;
  readonly h: number;
  readonly openPip: number;
}

/**
 * Computes clean snake layout with perpendicular doubles and 90-degree corner turns
 * when reaching left/right table bounds — guarantees up to all 28 tiles fit cleanly!
 */
function layoutDominoChain(
  chain: readonly DominoChainTile[],
  anchorIndex: number,
  tileShort: number,
  maxHalfWidth: number,
): {
  placed: PlacedTileLayout[];
  leftDrop: DropTargetLayout | null;
  rightDrop: DropTargetLayout | null;
} {
  if (chain.length === 0) {
    return {
      placed: [],
      leftDrop: {
        end: "left",
        cx: 0,
        cy: 0,
        w: tileShort * 2,
        h: tileShort,
        openPip: -1,
      },
      rightDrop: null,
    };
  }

  const gap = 3;
  const tileLong = tileShort * 2;
  const safeAnchor = Math.max(0, Math.min(chain.length - 1, anchorIndex));
  const anchorTile = chain[safeAnchor]!;

  const placed: PlacedTileLayout[] = [];
  const anchorOrient: "horizontal" | "vertical" = anchorTile.isDouble ? "vertical" : "horizontal";
  const anchorW = anchorOrient === "horizontal" ? tileLong : tileShort;
  const anchorH = anchorOrient === "horizontal" ? tileShort : tileLong;

  placed.push({
    tile: anchorTile,
    cx: 0,
    cy: 0,
    orientation: anchorOrient,
    firstPip: anchorTile.left,
    secondPip: anchorTile.right,
    w: anchorW,
    h: anchorH,
  });

  // Helper to advance one arm (right arm starts going E; left arm starts going W)
  function placeArm(
    indices: number[],
    armSide: "right" | "left",
    startDir: Dir,
    startEdgeX: number,
    startEdgeY: number,
  ): DropTargetLayout {
    let dir: Dir = startDir;
    let edgeX = startEdgeX;
    let edgeY = startEdgeY;
    let vertStepsLeft = 0;
    let nextHorizDir: Dir = startDir === "E" ? "W" : "E";
    const turnDir: Dir = armSide === "right" ? "S" : "N";

    const stepSizeFor = (isDouble: boolean, d: Dir) => {
      const horizTravel = d === "E" || d === "W";
      const orient: "horizontal" | "vertical" = isDouble
        ? horizTravel
          ? "vertical"
          : "horizontal"
        : horizTravel
          ? "horizontal"
          : "vertical";
      const w = orient === "horizontal" ? tileLong : tileShort;
      const h = orient === "horizontal" ? tileShort : tileLong;
      return { orient, w, h };
    };

    for (const idx of indices) {
      const tile = chain[idx]!;
      // Check if horizontal travel is approaching the wall -> turn 90 degrees!
      if (
        (dir === "E" && edgeX + tileLong > maxHalfWidth) ||
        (dir === "W" && edgeX - tileLong < -maxHalfWidth)
      ) {
        nextHorizDir = dir === "E" ? "W" : "E";
        // Shift start edge slightly inward so the vertical corner connects cleanly to the last tile's side
        edgeX = dir === "E" ? edgeX - tileShort * 0.5 : edgeX + tileShort * 0.5;
        edgeY = turnDir === "S" ? edgeY + tileShort * 0.5 : edgeY - tileShort * 0.5;
        dir = turnDir;
        vertStepsLeft = 2;
      } else if ((dir === "S" || dir === "N") && vertStepsLeft <= 0) {
        edgeX = nextHorizDir === "E" ? edgeX + tileShort * 0.5 : edgeX - tileShort * 0.5;
        edgeY = dir === "S" ? edgeY - tileShort * 0.5 : edgeY + tileShort * 0.5;
        dir = nextHorizDir;
      }

      const { orient, w, h } = stepSizeFor(tile.isDouble, dir);
      let cx = edgeX;
      let cy = edgeY;

      if (dir === "E") {
        cx = edgeX + gap + w / 2;
        edgeX = cx + w / 2;
      } else if (dir === "W") {
        cx = edgeX - gap - w / 2;
        edgeX = cx - w / 2;
      } else if (dir === "S") {
        cy = edgeY + gap + h / 2;
        edgeY = cy + h / 2;
        vertStepsLeft -= 1;
      } else {
        cy = edgeY - gap - h / 2;
        edgeY = cy - h / 2;
        vertStepsLeft -= 1;
      }

      // Determine visual pip order so the touching side ALWAYS matches!
      // For right arm: `tile.left` touches the previous tile; `tile.right` faces outward in `dir`.
      // For left arm: `tile.right` touches the previous tile; `tile.left` faces outward in `dir`.
      const inwardPip = armSide === "right" ? tile.left : tile.right;
      const outwardPip = armSide === "right" ? tile.right : tile.left;

      let firstPip = inwardPip;
      let secondPip = outwardPip;
      if (dir === "E" || dir === "S") {
        // firstPip is left/top (inward), secondPip is right/bottom (outward)
        firstPip = inwardPip;
        secondPip = outwardPip;
      } else {
        // Traveling W or N: outward is left/top, inward is right/bottom!
        firstPip = outwardPip;
        secondPip = inwardPip;
      }

      placed.push({
        tile,
        cx,
        cy,
        orientation: orient,
        firstPip,
        secondPip,
        w,
        h,
      });
    }

    // Compute ghost drop target slot right past the open end
    let dropDir = dir;
    let dEdgeX = edgeX;
    let dEdgeY = edgeY;
    if (
      (dropDir === "E" && dEdgeX + tileLong > maxHalfWidth) ||
      (dropDir === "W" && dEdgeX - tileLong < -maxHalfWidth)
    ) {
      dEdgeX = dropDir === "E" ? dEdgeX - tileShort * 0.5 : dEdgeX + tileShort * 0.5;
      dEdgeY = turnDir === "S" ? dEdgeY + tileShort * 0.5 : dEdgeY - tileShort * 0.5;
      dropDir = turnDir;
    } else if ((dropDir === "S" || dropDir === "N") && vertStepsLeft <= 0) {
      dEdgeX = nextHorizDir === "E" ? dEdgeX + tileShort * 0.5 : dEdgeX - tileShort * 0.5;
      dEdgeY = dropDir === "S" ? dEdgeY - tileShort * 0.5 : dEdgeY + tileShort * 0.5;
      dropDir = nextHorizDir;
    }

    const horizDrop = dropDir === "E" || dropDir === "W";
    const dw = horizDrop ? tileLong * 0.88 : tileShort * 0.92;
    const dh = horizDrop ? tileShort * 0.92 : tileLong * 0.88;
    const dcx =
      dropDir === "E" ? dEdgeX + gap + dw / 2 : dropDir === "W" ? dEdgeX - gap - dw / 2 : dEdgeX;
    const dcy =
      dropDir === "S" ? dEdgeY + gap + dh / 2 : dropDir === "N" ? dEdgeY - gap - dh / 2 : dEdgeY;

    const openPip = armSide === "right" ? chain[chain.length - 1]!.right : chain[0]!.left;
    return {
      end: armSide,
      cx: dcx,
      cy: dcy,
      w: dw,
      h: dh,
      openPip,
    };
  }

  const rightIndices: number[] = [];
  for (let i = safeAnchor + 1; i < chain.length; i++) rightIndices.push(i);
  const leftIndices: number[] = [];
  for (let i = safeAnchor - 1; i >= 0; i--) leftIndices.push(i);

  const rightDrop = placeArm(rightIndices, "right", "E", anchorW / 2, 0);
  const leftDrop = placeArm(leftIndices, "left", "W", -anchorW / 2, 0);

  return { placed, leftDrop, rightDrop };
}

interface TileTween {
  readonly node: Container;
  readonly fromX: number;
  readonly fromY: number;
  readonly toX: number;
  readonly toY: number;
  readonly fromScale: number;
  readonly toScale: number;
  readonly fadeIn: boolean;
  elapsed: number;
  readonly duration: number;
}

interface DragState {
  readonly tile: DominoTile;
  readonly allowedEnds: readonly DominoEnd[];
  readonly node: Container;
  readonly homeX: number;
  readonly homeY: number;
  readonly homeZIndex: number;
  readonly startPointerX: number;
  readonly startPointerY: number;
  readonly dropThresholdY: number;
  dragging: boolean;
}

export async function mountDominoRenderer(
  options: DominoRendererOptions,
): Promise<DominoRendererHandle> {
  const sound = new SoundEngine();
  let view: DominoPlayerView | null = null;
  let playback: DominoPlaybackOverlay | null = null;
  let canAct = false;
  let locale: "en" | "ka" = "en";
  let selectedTileId: string | null = null;

  let prevTurnNumber = -1;
  let prevRoundNumber = -1;
  let prevPhase: string | null = null;
  let prevChainIds = new Set<string>();
  let optimisticHiddenIds = new Set<string>();
  let lastRenderSig = "";
  let lastTableW = 0;
  let lastTableH = 0;
  let lastTableLocale: "en" | "ka" | null = null;
  let activeTweens: TileTween[] = [];
  let dragState: DragState | null = null;
  let currentDropScreens: {
    left: { x: number; y: number } | null;
    right: { x: number; y: number } | null;
  } = {
    left: null,
    right: null,
  };

  const root = new Container();
  const tableLayer = new Container();
  const oppLayer = new Container();
  const boneyardLayer = new Container();
  const chainLayer = new Container();
  const handLayer = new Container();
  handLayer.sortableChildren = true;
  const hudLayer = new Container();
  root.addChild(tableLayer, oppLayer, boneyardLayer, chainLayer, handLayer, hudLayer);

  let stageRef: PixiStage | null = null;

  function stepTweens(deltaMs: number) {
    if (activeTweens.length === 0) return;
    const dt = Math.min(0.05, deltaMs / 1000);
    const rem: TileTween[] = [];
    for (const anim of activeTweens) {
      if (anim.node.destroyed) continue;
      anim.elapsed += dt;
      const rawT = Math.min(1, anim.elapsed / anim.duration);
      const t = easeOutCubic(rawT);
      anim.node.position.set(
        anim.fromX + (anim.toX - anim.fromX) * t,
        anim.fromY + (anim.toY - anim.fromY) * t,
      );
      const sc = anim.fromScale + (anim.toScale - anim.fromScale) * t;
      anim.node.scale.set(sc);
      if (anim.fadeIn) {
        anim.node.alpha = Math.min(1, rawT * 2);
      }
      if (rawT < 1) rem.push(anim);
    }
    activeTweens = rem;
  }

  const stage = await PixiStage.create({
    container: options.container,
    backgroundColor: 0x071512,
    signal: options.signal,
    onResize: (w, h) => {
      if (Math.abs(w - lastTableW) < 2 && Math.abs(h - lastTableH) < 2) return;
      render();
    },
    onTick: (deltaMs) => stepTweens(deltaMs),
  });
  stageRef = stage;
  stage.root.addChild(root);
  stage.app.stage.eventMode = "static";

  function submitPlay(tileId: string, end?: DominoEnd) {
    if (!view || !canAct || playback) return;
    const legalPlay = view.legalActions.plays.find((p) => p.tileId === tileId);
    if (!legalPlay) return;
    const resolvedEnd: DominoEnd = end && legalPlay.ends.includes(end) ? end : legalPlay.ends[0]!;
    selectedTileId = null;
    optimisticHiddenIds = new Set([tileId]);
    sound.click();
    render();
    options.onAction?.({ type: "play", tileId, end: resolvedEnd });
  }

  stage.app.stage.on("pointermove", (e: FederatedPointerEvent) => {
    if (!dragState || dragState.node.destroyed) return;
    const pos = e.getLocalPosition(root);
    const dx = pos.x - dragState.startPointerX;
    const dy = pos.y - dragState.startPointerY;
    const dist = Math.hypot(dx, dy);

    if (!dragState.dragging && dist > 10) {
      dragState.dragging = true;
      dragState.node.zIndex = 999;
      if (selectedTileId !== dragState.tile.id) {
        selectedTileId = dragState.tile.id;
      }
    }

    if (dragState.dragging) {
      dragState.node.position.set(pos.x, pos.y - 16);
      dragState.node.scale.set(pos.y < dragState.dropThresholdY ? 1.12 : 1.05);
    }
  });

  function finishDrag(e: FederatedPointerEvent) {
    if (!dragState) return;
    const ds = dragState;
    dragState = null;

    if (ds.node.destroyed) return;
    const pos = e.getLocalPosition(root);
    const dx = pos.x - ds.startPointerX;
    const dy = pos.y - ds.startPointerY;
    const dist = Math.hypot(dx, dy);

    const isTap = !ds.dragging && dist <= 12;
    const isDroppedOnBoard = ds.dragging && (pos.y < ds.dropThresholdY || dy < -52);

    if (isTap) {
      if (selectedTileId === ds.tile.id) {
        // Second tap on an already-selected tile that only fits 1 end plays it immediately!
        if (ds.allowedEnds.length === 1) {
          submitPlay(ds.tile.id, ds.allowedEnds[0]);
          return;
        }
        selectedTileId = null;
      } else {
        selectedTileId = ds.tile.id;
      }
      sound.click();
      render();
      return;
    }

    if (isDroppedOnBoard && view && canAct && !playback) {
      if (ds.allowedEnds.length === 1) {
        submitPlay(ds.tile.id, ds.allowedEnds[0]);
        return;
      }
      if (ds.allowedEnds.length === 2) {
        // Choose whichever open end (Left vs Right) is closest to where the player dropped the tile!
        const l = currentDropScreens.left;
        const r = currentDropScreens.right;
        let chosen: DominoEnd = pos.x < (stageRef?.width ?? 600) / 2 ? "left" : "right";
        if (l && r) {
          const dl = Math.hypot(pos.x - l.x, pos.y - l.y);
          const dr = Math.hypot(pos.x - r.x, pos.y - r.y);
          chosen = dl <= dr ? "left" : "right";
        }
        submitPlay(ds.tile.id, chosen);
        return;
      }
    }

    // Spring back to hand slot
    ds.node.zIndex = ds.homeZIndex;
    activeTweens.push({
      node: ds.node,
      fromX: ds.node.x,
      fromY: ds.node.y,
      toX: ds.homeX,
      toY: ds.homeY,
      fromScale: ds.node.scale.x,
      toScale: 1,
      fadeIn: false,
      elapsed: 0,
      duration: 0.2,
    });
  }

  stage.app.stage.on("pointerup", finishDrag);
  stage.app.stage.on("pointerupoutside", finishDrag);

  function render() {
    if (!stageRef) return;
    const W = stageRef.width;
    const H = stageRef.height;

    stageRef.app.stage.hitArea = new Rectangle(0, 0, W, H);
    dragState = null;
    activeTweens = [];
    oppLayer.removeChildren();
    boneyardLayer.removeChildren();
    chainLayer.removeChildren();
    handLayer.removeChildren();
    hudLayer.removeChildren();
    currentDropScreens = { left: null, right: null };

    const compact = W < 640;
    const pad = compact ? 6 : 12;

    // 1. Cached Emerald Baize & Mahogany Trim Table (zero flicker!)
    if (lastTableW !== W || lastTableH !== H || lastTableLocale !== locale) {
      lastTableW = W;
      lastTableH = H;
      lastTableLocale = locale;
      tableLayer.removeChildren();

      const felt = drawRoundedPanel({
        width: W - pad * 2,
        height: H - pad * 2,
        radius: compact ? 16 : 22,
        fill: 0x0b2c24,
        stroke: 0xb4823c,
        strokeWidth: compact ? 2.5 : 3.2,
      });
      felt.position.set(pad, pad);
      tableLayer.addChild(felt);

      const innerTrim = new Graphics();
      innerTrim.roundRect(
        pad + 8,
        pad + 8,
        W - (pad + 8) * 2,
        H - (pad + 8) * 2,
        compact ? 11 : 16,
      );
      innerTrim.stroke({ width: 1, color: 0xfbbf24, alpha: 0.22 });
      tableLayer.addChild(innerTrim);

      // Subtle center medallion
      const ring = new Graphics();
      ring.ellipse(W / 2, H * 0.45, Math.min(W * 0.36, 250), Math.min(H * 0.22, 125));
      ring.fill({ color: 0x0f3b31, alpha: 0.45 });
      ring.stroke({ width: 1.2, color: 0x34d399, alpha: 0.16 });
      tableLayer.addChild(ring);
    }

    if (!view) {
      const waitTxt = new Text({
        text: "DOMINOES • დომინო",
        style: new TextStyle({
          fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
          fontSize: compact ? 15 : 22,
          fontWeight: "900",
          letterSpacing: 2,
          fill: 0x6ee7b7,
        }),
      });
      waitTxt.anchor.set(0.5);
      waitTxt.position.set(W / 2, H / 2);
      hudLayer.addChild(waitTxt);
      return;
    }

    const v = view;
    const effectiveCanAct = canAct && !playback;
    const activeChain = playback?.chain ?? v.chain;
    const activeAnchor = playback?.anchorIndex ?? v.anchorIndex;
    const activeOppCount = playback?.oppTileCount ?? v.opponentTileCount;
    const activeBoneyardCount = playback?.boneyardCount ?? v.boneyardCount;
    const rawMyHand = playback?.myHand ?? v.myHand;
    const myHand = rawMyHand.filter((t) => !optimisticHiddenIds.has(t.id));

    // 2. Top Zone: Opponent Rack (face-down domino backs)
    const oppW = compact ? 18 : 22;
    const oppH = oppW * 1.85;
    const oppY = pad + (compact ? 26 : 30);
    if (activeOppCount > 0) {
      const shownOpp = Math.min(activeOppCount, 12);
      const spacing = Math.min(oppW + 5, (W - pad * 6 - 120) / Math.max(1, shownOpp));
      const startX = W / 2 - ((shownOpp - 1) * spacing) / 2;
      for (let i = 0; i < shownOpp; i++) {
        const back = drawDominoBack(oppW, oppH);
        back.position.set(startX + i * spacing, oppY);
        oppLayer.addChild(back);
      }
    }

    const oppBadgeText = new Text({
      text: `${locale === "ka" ? "მეტოქე" : "OPPONENT"}: ${activeOppCount} ${locale === "ka" ? "ქვა" : "TILES"}`,
      style: new TextStyle({
        fontFamily: "JetBrains Mono, ui-monospace, monospace",
        fontSize: compact ? 9.5 : 10.5,
        fontWeight: "800",
        fill: v.turn !== v.mySeat && v.phase === "playing" ? 0xfbbf24 : 0x94a3b8,
      }),
    });
    oppBadgeText.anchor.set(0.5);
    const oppPill = drawRoundedPanel({
      width: oppBadgeText.width + 16,
      height: 18,
      radius: 8,
      fill: 0x071a15,
      stroke: v.turn !== v.mySeat && v.phase === "playing" ? 0xf59e0b : 0x334155,
      strokeWidth: 1,
    });
    oppPill.position.set(W / 2 - (oppBadgeText.width + 16) / 2, oppY + oppH / 2 + 4);
    oppBadgeText.position.set(W / 2, oppY + oppH / 2 + 13);
    oppLayer.addChild(oppPill, oppBadgeText);

    // 3. Top-Left Boneyard Stack (clickable to Draw in Draw mode!)
    const canDrawNow = effectiveCanAct && v.legalActions.canDraw;
    const boneBoxW = compact ? 76 : 94;
    const boneBoxH = compact ? 42 : 48;
    const boneWrap = new Container();
    const boneBg = drawRoundedPanel({
      width: boneBoxW,
      height: boneBoxH,
      radius: 10,
      fill: canDrawNow ? 0x064e3b : 0x081e18,
      stroke: canDrawNow ? 0x34d399 : 0x475569,
      strokeWidth: canDrawNow ? 2 : 1.2,
    });
    const boneTitle = new Text({
      text:
        v.variant === "draw"
          ? locale === "ka"
            ? "ბაზარი"
            : "BONEYARD"
          : locale === "ka"
            ? "დაბლოკილი"
            : "BLOCK",
      style: new TextStyle({
        fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
        fontSize: 8.5,
        fontWeight: "900",
        letterSpacing: 0.7,
        fill: canDrawNow ? 0x6ee7b7 : 0x94a3b8,
      }),
    });
    boneTitle.anchor.set(0.5);
    boneTitle.position.set(boneBoxW / 2, 12);
    const boneNum = new Text({
      text:
        v.variant === "draw"
          ? `${activeBoneyardCount} ${canDrawNow ? (locale === "ka" ? "• აღება!" : "• DRAW!") : v.boneyardReserve > 0 ? `(🔒${v.boneyardReserve})` : ""}`
          : `${activeBoneyardCount}`,
      style: new TextStyle({
        fontFamily: "JetBrains Mono, ui-monospace, monospace",
        fontSize: compact ? 10 : 11,
        fontWeight: "900",
        fill: canDrawNow ? 0xfef08a : 0xe2e8f0,
      }),
    });
    boneNum.anchor.set(0.5);
    boneNum.position.set(boneBoxW / 2, boneBoxH - 14);
    boneWrap.addChild(boneBg, boneTitle, boneNum);
    boneWrap.position.set(pad + 12, pad + 12);
    if (canDrawNow) {
      boneWrap.eventMode = "static";
      boneWrap.cursor = "pointer";
      boneWrap.on("pointertap", () => {
        sound.click();
        options.onAction?.({ type: "draw" });
      });
    }
    boneyardLayer.addChild(boneWrap);

    // 4. Center Playfield: Dynamic Snake Domino Chain with Auto-Fit Scaling!
    const playAreaTop = oppY + oppH / 2 + 28;
    const handTileShort = compact ? 34 : Math.min(44, Math.max(36, W * 0.045));
    const handTileLong = handTileShort * 2;
    const handY = H - pad - handTileLong * 0.56 - 4;
    const playAreaBottom = handY - handTileLong * 0.58 - 44;
    const playAreaH = Math.max(110, playAreaBottom - playAreaTop);
    const playAreaW = Math.max(240, W - pad * 4 - 24);
    const playCenterX = W / 2;
    const playCenterY = playAreaTop + playAreaH / 2;

    const boardTileShort = compact ? 26 : 32;
    const snakeHalfW = Math.max(130, playAreaW * 0.44);
    const { placed, leftDrop, rightDrop } = layoutDominoChain(
      activeChain,
      activeAnchor,
      boardTileShort,
      snakeHalfW,
    );

    const selectedLegalPlay = selectedTileId
      ? (v.legalActions.plays.find((p) => p.tileId === selectedTileId) ?? null)
      : null;

    const showLeftDrop =
      effectiveCanAct &&
      selectedLegalPlay !== null &&
      selectedLegalPlay.ends.includes("left") &&
      leftDrop !== null;
    const showRightDrop =
      effectiveCanAct &&
      selectedLegalPlay !== null &&
      selectedLegalPlay.ends.includes("right") &&
      rightDrop !== null;

    if (placed.length === 0) {
      const prompt = playback
        ? ""
        : v.phase === "finished"
          ? locale === "ka"
            ? "მატჩი დასრულდა"
            : "MATCH COMPLETE"
          : v.turn === v.mySeat
            ? v.legalActions.requiredOpeningTileId
              ? locale === "ka"
                ? `დადე [${v.legalActions.requiredOpeningTileId.replace("-", "|")}] თამაშის დასაწყებად`
                : `Play [${v.legalActions.requiredOpeningTileId.replace("-", "|")}] to open the chain`
              : locale === "ka"
                ? "შენი სვლაა — დადე ნებისმიერი ქვა"
                : "YOUR LEAD — Tap or drag any tile onto the table"
            : locale === "ka"
              ? "ველოდებით მეტოქის სვლას..."
              : "Waiting for opponent to play...";

      if (prompt) {
        const pTxt = new Text({
          text: prompt,
          style: new TextStyle({
            fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
            fontSize: compact ? 11.5 : 14,
            fontWeight: "800",
            fill: v.turn === v.mySeat ? 0x6ee7b7 : 0xcbd5e1,
          }),
        });
        pTxt.anchor.set(0.5);
        pTxt.position.set(playCenterX, playCenterY);
        chainLayer.addChild(pTxt);
      }

      // Clickable center landing slot when opening the chain
      if (showLeftDrop && leftDrop) {
        const slot = new Container();
        const sg = new Graphics();
        sg.roundRect(-leftDrop.w / 2, -leftDrop.h / 2, leftDrop.w, leftDrop.h, 6);
        sg.fill({ color: 0x10b981, alpha: 0.25 });
        sg.stroke({ width: 2.2, color: 0x34d399 });
        slot.addChild(sg);
        slot.position.set(playCenterX, playCenterY + 34);
        slot.eventMode = "static";
        slot.cursor = "pointer";
        slot.on("pointertap", () => {
          if (selectedTileId) submitPlay(selectedTileId, "left");
        });
        currentDropScreens.left = { x: playCenterX, y: playCenterY + 34 };
        chainLayer.addChild(slot);
      }
    } else {
      // Compute bounding box of chain (+ visible drop targets) so we scale smoothly to fit!
      let minX = Number.POSITIVE_INFINITY;
      let maxX = Number.NEGATIVE_INFINITY;
      let minY = Number.POSITIVE_INFINITY;
      let maxY = Number.NEGATIVE_INFINITY;

      const expandBox = (cx: number, cy: number, bw: number, bh: number) => {
        minX = Math.min(minX, cx - bw / 2);
        maxX = Math.max(maxX, cx + bw / 2);
        minY = Math.min(minY, cy - bh / 2);
        maxY = Math.max(maxY, cy + bh / 2);
      };

      for (const p of placed) expandBox(p.cx, p.cy, p.w, p.h);
      if (showLeftDrop && leftDrop) expandBox(leftDrop.cx, leftDrop.cy, leftDrop.w, leftDrop.h);
      if (showRightDrop && rightDrop)
        expandBox(rightDrop.cx, rightDrop.cy, rightDrop.w, rightDrop.h);

      const boxW = Math.max(1, maxX - minX);
      const boxH = Math.max(1, maxY - minY);
      const fitScale = Math.min(1.04, Math.max(0.56, Math.min(playAreaW / boxW, playAreaH / boxH)));
      const boxCx = (minX + maxX) / 2;
      const boxCy = (minY + maxY) / 2;

      const innerChain = new Container();
      innerChain.scale.set(fitScale);
      innerChain.position.set(playCenterX - boxCx * fitScale, playCenterY - boxCy * fitScale);

      const nextChainIds = new Set<string>();
      for (const p of placed) {
        nextChainIds.add(p.tile.id);
        const isNewest = playback?.highlightTileId === p.tile.id || !prevChainIds.has(p.tile.id);
        const tileSprite = drawDominoTile(p.firstPip, p.secondPip, boardTileShort, p.orientation, {
          highlighted: isNewest,
        });

        if (!prevChainIds.has(p.tile.id)) {
          const fromY = p.tile.playedBy === v.mySeat ? p.cy + 85 : p.cy - 85;
          tileSprite.position.set(p.cx, fromY);
          tileSprite.scale.set(1.22);
          activeTweens.push({
            node: tileSprite,
            fromX: p.cx,
            fromY,
            toX: p.cx,
            toY: p.cy,
            fromScale: 1.22,
            toScale: 1,
            fadeIn: false,
            elapsed: 0,
            duration: 0.26,
          });
          sound.cardFlip();
        } else {
          tileSprite.position.set(p.cx, p.cy);
        }
        innerChain.addChild(tileSprite);
      }
      prevChainIds = nextChainIds;

      const renderDropSlot = (drop: DropTargetLayout) => {
        const slot = new Container();
        const sg = new Graphics();
        sg.roundRect(-drop.w / 2, -drop.h / 2, drop.w, drop.h, 6);
        sg.fill({ color: 0x10b981, alpha: 0.28 });
        sg.stroke({ width: 2.5, color: 0x6ee7b7 });
        const lbl = new Text({
          text: `${drop.openPip}`,
          style: new TextStyle({
            fontFamily: "JetBrains Mono, ui-monospace, monospace",
            fontSize: 13,
            fontWeight: "900",
            fill: 0xecfdf5,
          }),
        });
        lbl.anchor.set(0.5);
        slot.addChild(sg, lbl);
        slot.position.set(drop.cx, drop.cy);
        slot.eventMode = "static";
        slot.cursor = "pointer";
        slot.on("pointertap", () => {
          if (selectedTileId) submitPlay(selectedTileId, drop.end);
        });
        innerChain.addChild(slot);

        const screenPos = {
          x: innerChain.x + drop.cx * fitScale,
          y: innerChain.y + drop.cy * fitScale,
        };
        if (drop.end === "left") currentDropScreens.left = screenPos;
        else currentDropScreens.right = screenPos;
      };

      if (showLeftDrop && leftDrop) renderDropSlot(leftDrop);
      if (showRightDrop && rightDrop) renderDropSlot(rightDrop);

      chainLayer.addChild(innerChain);
    }

    // 5. Floating On-Felt Banner (Knock / Domino / Blocked!)
    if (playback?.bannerText) {
      const tone = playback.bannerTone ?? "info";
      const fillCol =
        tone === "domino"
          ? 0x451a03
          : tone === "win"
            ? 0x064e3b
            : tone === "loss"
              ? 0x4c0519
              : tone === "knock"
                ? 0x3b1d07
                : 0x0f172a;
      const strokeCol =
        tone === "domino"
          ? 0xfbbf24
          : tone === "win"
            ? 0x34d399
            : tone === "loss"
              ? 0xfb7185
              : tone === "knock"
                ? 0xf59e0b
                : 0x64748b;
      const bTxt = new Text({
        text: playback.bannerText,
        style: new TextStyle({
          fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
          fontSize: compact ? 11 : 13,
          fontWeight: "900",
          letterSpacing: 0.5,
          fill: 0xfefce8,
        }),
      });
      bTxt.anchor.set(0.5);
      const bW = Math.min(W - pad * 4, bTxt.width + 28);
      const bH = compact ? 28 : 32;
      const bBg = drawRoundedPanel({
        width: bW,
        height: bH,
        radius: 12,
        fill: fillCol,
        stroke: strokeCol,
        strokeWidth: 2,
      });
      const bY = playAreaTop + 4;
      bBg.position.set(W / 2 - bW / 2, bY);
      bTxt.position.set(W / 2, bY + bH / 2);
      hudLayer.addChild(bBg, bTxt);
    }

    // 6. On-Board Quick Play Buttons (when a tile is selected!)
    if (effectiveCanAct && selectedLegalPlay) {
      const selTile = myHand.find((t) => t.id === selectedLegalPlay.tileId);
      if (selTile) {
        const btnY = handY - handTileLong * 0.58 - 38;
        const makeBtn = (label: string, fill: number, stroke: number, onClick: () => void) => {
          const lbl = new Text({
            text: label,
            style: new TextStyle({
              fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
              fontSize: compact ? 10.5 : 12,
              fontWeight: "900",
              fill: 0x052e16,
            }),
          });
          lbl.anchor.set(0.5);
          const bw = Math.max(compact ? 112 : 134, lbl.width + 24);
          const bh = 32;
          const wrap = new Container();
          const bg = drawRoundedPanel({
            width: bw,
            height: bh,
            radius: 10,
            fill,
            stroke,
            strokeWidth: 2,
          });
          lbl.position.set(bw / 2, bh / 2);
          wrap.addChild(bg, lbl);
          wrap.eventMode = "static";
          wrap.cursor = "pointer";
          wrap.on("pointertap", onClick);
          return { wrap, bw };
        };

        if (selectedLegalPlay.ends.length === 1) {
          const onlyEnd = selectedLegalPlay.ends[0]!;
          const b = makeBtn(
            locale === "ka"
              ? `▶ დადება [${selTile.a}|${selTile.b}]`
              : `▶ PLAY [${selTile.a}|${selTile.b}]`,
            0x10b981,
            0x6ee7b7,
            () => submitPlay(selTile.id, onlyEnd),
          );
          b.wrap.position.set(W / 2 - b.bw / 2, btnY);
          hudLayer.addChild(b.wrap);
        } else {
          const leftBtn = makeBtn(
            locale === "ka" ? `⬅ მარცხნივ (${v.leftEnd})` : `⬅ LEFT (${v.leftEnd})`,
            0x10b981,
            0x6ee7b7,
            () => submitPlay(selTile.id, "left"),
          );
          const rightBtn = makeBtn(
            locale === "ka" ? `მარჯვნივ (${v.rightEnd}) ➡` : `RIGHT (${v.rightEnd}) ➡`,
            0xfbbf24,
            0xfef08a,
            () => submitPlay(selTile.id, "right"),
          );
          const gap = 10;
          const totalW = leftBtn.bw + gap + rightBtn.bw;
          leftBtn.wrap.position.set(W / 2 - totalW / 2, btnY);
          rightBtn.wrap.position.set(W / 2 - totalW / 2 + leftBtn.bw + gap, btnY);
          hudLayer.addChild(leftBtn.wrap, rightBtn.wrap);
        }
      }
    }

    // 7. Bottom Zone: Player's Interactive Domino Hand (auto-packs cleanly even after drawing 10+ tiles!)
    const playableMap = new Map<string, readonly DominoEnd[]>();
    if (effectiveCanAct) {
      for (const p of v.legalActions.plays) {
        playableMap.set(p.tileId, p.ends);
      }
    }

    if (myHand.length > 0) {
      const maxHandSpan = W - pad * 4 - 16;
      const idealSpacing = handTileShort + (compact ? 8 : 12);
      const spacing =
        myHand.length > 1
          ? Math.min(idealSpacing, (maxHandSpan - handTileShort) / (myHand.length - 1))
          : 0;
      const startX = W / 2 - ((myHand.length - 1) * spacing) / 2;
      const dropThresholdY = handY - handTileLong * 0.6;

      for (let i = 0; i < myHand.length; i++) {
        const tile = myHand[i]!;
        const allowedEnds = playableMap.get(tile.id) ?? [];
        const isPlayable = allowedEnds.length > 0;
        const isSelected = selectedTileId === tile.id;

        const sprite = drawDominoTile(tile.a, tile.b, handTileShort, "vertical", {
          playable: isPlayable,
          selected: isSelected,
          dimmed: effectiveCanAct && v.legalActions.plays.length > 0 && !isPlayable,
        });

        const homeX = startX + i * spacing;
        const homeY = handY + (isSelected ? -20 : isPlayable ? -6 : 0);
        sprite.position.set(homeX, homeY);
        sprite.zIndex = isSelected ? 100 + i : i;

        if (isPlayable) {
          sprite.eventMode = "static";
          sprite.cursor = "grab";

          sprite.on("pointerover", (e: FederatedPointerEvent) => {
            if (dragState || e.pointerType !== "mouse") return;
            sprite.y = homeY - 10;
            sprite.scale.set(1.06);
            sprite.zIndex = 200 + i;
          });
          sprite.on("pointerout", (e: FederatedPointerEvent) => {
            if (dragState?.node === sprite || e.pointerType !== "mouse") return;
            sprite.y = homeY;
            sprite.scale.set(1);
            sprite.zIndex = isSelected ? 100 + i : i;
          });
          sprite.on("pointerdown", (e: FederatedPointerEvent) => {
            e.stopPropagation();
            const pos = e.getLocalPosition(root);
            dragState = {
              tile,
              allowedEnds,
              node: sprite,
              homeX,
              homeY,
              homeZIndex: isSelected ? 100 + i : i,
              startPointerX: pos.x,
              startPointerY: pos.y,
              dropThresholdY,
              dragging: false,
            };
          });
        }

        handLayer.addChild(sprite);
      }
    }

    // 8. Top-right Open Ends & Round Pill (desktop)
    if (!compact) {
      const endsText =
        v.leftEnd !== null && v.rightEnd !== null
          ? `• ${locale === "ka" ? "ბოლოები" : "ENDS"} [${v.leftEnd} | ${v.rightEnd}]`
          : "";
      const pillTxt = new Text({
        text: `${locale === "ka" ? "რაუნდი" : "ROUND"} #${v.roundNumber} ${endsText}`,
        style: new TextStyle({
          fontFamily: "JetBrains Mono, ui-monospace, monospace",
          fontSize: 10.5,
          fontWeight: "800",
          fill: 0xa7f3d0,
        }),
      });
      pillTxt.anchor.set(1, 0);
      pillTxt.position.set(W - pad - 14, pad + 12);
      hudLayer.addChild(pillTxt);
    }
  }

  render();

  return {
    updateState(nextView, nextCanAct, nextLocale, nextPlayback = null) {
      const resolvedLocale = nextLocale ?? locale;
      const pbKey = nextPlayback
        ? [
            (nextPlayback.chain ?? []).map((c) => `${c.id}:${c.left}:${c.right}`).join(","),
            nextPlayback.anchorIndex ?? 0,
            nextPlayback.highlightTileId ?? "",
            (nextPlayback.myHand ?? []).map((c) => c.id).join(","),
            nextPlayback.oppTileCount ?? -1,
            nextPlayback.boneyardCount ?? -1,
            nextPlayback.bannerText ?? "",
            nextPlayback.bannerTone ?? "",
            nextPlayback.holdHands ? 1 : 0,
          ].join("|")
        : "";
      const viewKey = nextView
        ? [
            nextView.roundNumber,
            nextView.turnNumber,
            nextView.phase,
            nextView.turn,
            nextView.boneyardCount,
            nextView.opponentTileCount,
            nextView.myHand.map((t) => t.id).join(","),
            nextView.chain.map((c) => `${c.id}:${c.left}:${c.right}`).join(","),
          ].join("|")
        : "null";
      const sig = `${viewKey}#${nextCanAct ? 1 : 0}#${resolvedLocale}#${pbKey}`;
      if (sig === lastRenderSig) return;
      lastRenderSig = sig;

      const isRematchOrNewRound =
        nextView !== null &&
        ((prevTurnNumber > 0 && nextView.turnNumber < prevTurnNumber) ||
          (prevRoundNumber > 0 && nextView.roundNumber !== prevRoundNumber));
      if (isRematchOrNewRound && !nextPlayback?.holdHands) {
        prevChainIds = new Set();
        selectedTileId = null;
      }

      const justFinished =
        nextView !== null && nextView.phase === "finished" && prevPhase !== "finished";

      const turnAdvanced = nextView === null || nextView.turnNumber !== prevTurnNumber;
      if (turnAdvanced || nextPlayback !== null || nextCanAct) {
        optimisticHiddenIds = new Set();
      }

      locale = resolvedLocale;
      view = nextView;
      playback = nextPlayback;
      canAct = nextCanAct;
      prevTurnNumber = nextView?.turnNumber ?? -1;
      prevRoundNumber = nextView?.roundNumber ?? -1;
      prevPhase = nextView?.phase ?? null;

      if (!canAct || playback || !nextView) {
        selectedTileId = null;
      } else if (
        selectedTileId &&
        !nextView.legalActions.plays.some((p) => p.tileId === selectedTileId)
      ) {
        selectedTileId = null;
      }

      render();

      if (justFinished && stageRef && nextView && !playback) {
        if (nextView.winnerSeat === nextView.mySeat) {
          sound.bigWin();
          stageRef.particles.burst({
            x: stageRef.width / 2,
            y: stageRef.height / 2,
            count: 52,
            colors: [0xfde047, 0x34d399, 0x38bdf8, 0xffffff],
            speedMin: 120,
            speedMax: 320,
          });
        } else {
          sound.lose();
        }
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
