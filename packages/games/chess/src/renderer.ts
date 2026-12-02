import { PixiStage, SoundEngine, drawRoundedPanel } from "@casino/engine";
import {
  Container,
  type FederatedPointerEvent,
  Graphics,
  Rectangle,
  Text,
  TextStyle,
} from "pixi.js";
import {
  type ChessBoardState,
  type ChessColor,
  type ChessMove,
  type ChessPiece,
  type ChessPieceType,
  findKingSquare,
  getLegalChessMoves,
  isLightSquare,
} from "./logic.js";

export interface ChessRendererOptions {
  readonly container: HTMLElement;
  readonly myColor: ChessColor;
  readonly onMove?: (move: { from: number; to: number; needsPromotion: boolean }) => void;
  readonly signal?: AbortSignal;
}

export interface ChessRendererHandle {
  updateState(state: ChessBoardState | null, myColor: ChessColor, canAct: boolean): void;
  setMuted(muted: boolean): void;
  destroy(): void;
}

interface PieceTween {
  readonly node: Container;
  readonly fromX: number;
  readonly fromY: number;
  readonly toX: number;
  readonly toY: number;
  elapsed: number;
  readonly duration: number;
}

interface DragContext {
  readonly fromSq: number;
  readonly piece: ChessPiece;
  readonly node: Container;
  readonly homeX: number;
  readonly homeY: number;
  readonly startX: number;
  readonly startY: number;
  readonly legalTargets: Map<number, ChessMove[]>;
  dragging: boolean;
}

function easeOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return 1 - (1 - c) ** 3;
}

/**
 * Draws a crisp, tournament-style vector Staunton Chess Piece centered at (0, 0)
 * inside a square of size `sqSize`. Zero external images — razor-sharp at any DPI!
 */
function drawStauntonPiece(piece: ChessPiece, sqSize: number): Container {
  const wrap = new Container();
  const s = sqSize / 100; // normalize design onto 100x100 coordinate grid (-50..+50)
  const isWhite = piece.color === "white";

  const fillMain = isWhite ? 0xfbf6ea : 0x1c202c;
  const fillAccent = isWhite ? 0xe7d7b8 : 0x31384c;
  const strokeCol = isWhite ? 0x261d14 : 0xd9c28f;
  const trimCol = isWhite ? 0xb48a3c : 0xeab308;
  const lw = Math.max(1.4, 2.4 * s);

  // Soft ground shadow
  const shadow = new Graphics();
  shadow.ellipse(0, 35 * s, 29 * s, 8 * s);
  shadow.fill({ color: 0x000000, alpha: 0.34 });
  wrap.addChild(shadow);

  const g = new Graphics();

  const drawPedestal = (widthBottom: number, yTop: number) => {
    g.roundRect((-widthBottom / 2) * s, (yTop + 7) * s, widthBottom * s, 10 * s, 4 * s);
    g.fill({ color: fillMain });
    g.stroke({ width: lw, color: strokeCol });

    g.roundRect((-(widthBottom - 8) / 2) * s, yTop * s, (widthBottom - 8) * s, 8 * s, 3 * s);
    g.fill({ color: fillAccent });
    g.stroke({ width: lw * 0.85, color: strokeCol });
  };

  if (piece.type === "p") {
    // Pawn: graceful curved neck + orb head + pedestal
    drawPedestal(52, 20);
    g.moveTo(-16 * s, 20 * s);
    g.quadraticCurveTo(-11 * s, 2 * s, -8 * s, -6 * s);
    g.lineTo(8 * s, -6 * s);
    g.quadraticCurveTo(11 * s, 2 * s, 16 * s, 20 * s);
    g.closePath();
    g.fill({ color: fillMain });
    g.stroke({ width: lw, color: strokeCol });

    // Collar ring
    g.roundRect(-13 * s, -10 * s, 26 * s, 6 * s, 3 * s);
    g.fill({ color: fillAccent });
    g.stroke({ width: lw * 0.85, color: strokeCol });

    // Head orb
    g.circle(0, -21 * s, 13 * s);
    g.fill({ color: fillMain });
    g.stroke({ width: lw, color: strokeCol });

    // Subtle specular highlight
    g.circle(-4 * s, -25 * s, 3.6 * s);
    g.fill({ color: isWhite ? 0xffffff : 0x64748b, alpha: isWhite ? 0.85 : 0.45 });
  } else if (piece.type === "r") {
    // Rook: classic crenelated castle tower
    drawPedestal(58, 20);
    g.poly([-18 * s, 20 * s, -14 * s, -14 * s, 14 * s, -14 * s, 18 * s, 20 * s]);
    g.fill({ color: fillMain });
    g.stroke({ width: lw, color: strokeCol });

    // Battlements
    g.poly([
      -22 * s,
      -14 * s,
      -22 * s,
      -32 * s,
      -12 * s,
      -32 * s,
      -12 * s,
      -24 * s,
      -5 * s,
      -24 * s,
      -5 * s,
      -32 * s,
      5 * s,
      -32 * s,
      5 * s,
      -24 * s,
      12 * s,
      -24 * s,
      12 * s,
      -32 * s,
      22 * s,
      -32 * s,
      22 * s,
      -14 * s,
    ]);
    g.fill({ color: fillMain });
    g.stroke({ width: lw, color: strokeCol });

    // Accent belt
    g.moveTo(-15 * s, -14 * s);
    g.lineTo(15 * s, -14 * s);
    g.stroke({ width: lw * 0.9, color: trimCol });
  } else if (piece.type === "n") {
    // Knight: sculpted Staunton horse head silhouette
    drawPedestal(58, 20);
    g.moveTo(-20 * s, 20 * s);
    g.quadraticCurveTo(-22 * s, -2 * s, -10 * s, -14 * s);
    g.lineTo(-14 * s, -26 * s);
    g.lineTo(-4 * s, -34 * s); // ear tip
    g.lineTo(2 * s, -27 * s);
    g.quadraticCurveTo(18 * s, -25 * s, 24 * s, -10 * s); // snout
    g.lineTo(18 * s, -2 * s);
    g.quadraticCurveTo(8 * s, -4 * s, 2 * s, -8 * s);
    g.quadraticCurveTo(14 * s, 4 * s, 18 * s, 20 * s);
    g.closePath();
    g.fill({ color: fillMain });
    g.stroke({ width: lw, color: strokeCol });

    // Mane accent + eye
    g.moveTo(-13 * s, -18 * s);
    g.quadraticCurveTo(-18 * s, 0, -13 * s, 16 * s);
    g.stroke({ width: lw * 0.85, color: trimCol });
    g.circle(6 * s, -19 * s, 2.6 * s);
    g.fill({ color: strokeCol });
  } else if (piece.type === "b") {
    // Bishop: tall mitre with diagonal slit & finial orb
    drawPedestal(56, 20);
    g.moveTo(-17 * s, 20 * s);
    g.quadraticCurveTo(-12 * s, 4 * s, -9 * s, -2 * s);
    g.lineTo(9 * s, -2 * s);
    g.quadraticCurveTo(12 * s, 4 * s, 17 * s, 20 * s);
    g.closePath();
    g.fill({ color: fillMain });
    g.stroke({ width: lw, color: strokeCol });

    // Mitre head
    g.moveTo(0, -34 * s);
    g.quadraticCurveTo(21 * s, -18 * s, 12 * s, -2 * s);
    g.lineTo(-12 * s, -2 * s);
    g.quadraticCurveTo(-21 * s, -18 * s, 0, -34 * s);
    g.closePath();
    g.fill({ color: fillMain });
    g.stroke({ width: lw, color: strokeCol });

    // Diagonal mitre sash & top orb
    g.moveTo(-2 * s, -20 * s);
    g.lineTo(9 * s, -10 * s);
    g.stroke({ width: lw * 1.1, color: trimCol });
    g.circle(0, -37 * s, 4.5 * s);
    g.fill({ color: trimCol });
    g.stroke({ width: lw * 0.75, color: strokeCol });
  } else if (piece.type === "q") {
    // Queen: royal 5-point coronet with jewels
    drawPedestal(60, 20);
    g.poly([
      -20 * s,
      20 * s,
      -27 * s,
      -22 * s,
      -14 * s,
      -6 * s,
      -11 * s,
      -29 * s,
      -3 * s,
      -8 * s,
      0,
      -33 * s,
      3 * s,
      -8 * s,
      11 * s,
      -29 * s,
      14 * s,
      -6 * s,
      27 * s,
      -22 * s,
      20 * s,
      20 * s,
    ]);
    g.fill({ color: fillMain });
    g.stroke({ width: lw, color: strokeCol });

    // Crown jewels
    const tips: readonly [number, number][] = [
      [-27, -24],
      [-11, -31],
      [0, -35],
      [11, -31],
      [27, -24],
    ];
    for (const [tx, ty] of tips) {
      g.circle(tx * s, ty * s, 3.6 * s);
      g.fill({ color: trimCol });
      g.stroke({ width: lw * 0.65, color: strokeCol });
    }
    // Royal belt
    g.roundRect(-19 * s, 10 * s, 38 * s, 5 * s, 2.5 * s);
    g.fill({ color: trimCol });
  } else {
    // King: stately crown + regal cross finial
    drawPedestal(62, 20);
    g.moveTo(-21 * s, 20 * s);
    g.quadraticCurveTo(-25 * s, -10 * s, -12 * s, -18 * s);
    g.quadraticCurveTo(0, -24 * s, 12 * s, -18 * s);
    g.quadraticCurveTo(25 * s, -10 * s, 21 * s, 20 * s);
    g.closePath();
    g.fill({ color: fillMain });
    g.stroke({ width: lw, color: strokeCol });

    // Center rib
    g.moveTo(0, -20 * s);
    g.lineTo(0, 14 * s);
    g.stroke({ width: lw * 0.9, color: trimCol });

    // Regal cross on top
    g.roundRect(-3 * s, -41 * s, 6 * s, 21 * s, 2 * s);
    g.fill({ color: trimCol });
    g.stroke({ width: lw * 0.7, color: strokeCol });
    g.roundRect(-10 * s, -35 * s, 20 * s, 5.5 * s, 2 * s);
    g.fill({ color: trimCol });
    g.stroke({ width: lw * 0.7, color: strokeCol });

    // Crown band
    g.roundRect(-20 * s, 10 * s, 40 * s, 5.5 * s, 2.5 * s);
    g.fill({ color: trimCol });
  }

  wrap.addChild(g);
  return wrap;
}

export async function mountChessRenderer(
  options: ChessRendererOptions,
): Promise<ChessRendererHandle> {
  const sound = new SoundEngine();
  let state: ChessBoardState | null = null;
  let myColor: ChessColor = options.myColor;
  let canAct = false;
  let selectedSq: number | null = null;
  let prevPly = -1;
  let prevFinished = false;
  let lastRenderSig = "";
  let activeTweens: PieceTween[] = [];
  let dragCtx: DragContext | null = null;
  let boardGeom = { originX: 0, originY: 0, sqSize: 60 };

  const root = new Container();
  const boardLayer = new Container();
  const highlightLayer = new Container();
  const pieceLayer = new Container();
  pieceLayer.sortableChildren = true;
  const hintLayer = new Container();

  root.addChild(boardLayer, highlightLayer, pieceLayer, hintLayer);

  let stageRef: PixiStage | null = null;

  function stepTweens(deltaMs: number) {
    if (activeTweens.length === 0) return;
    const dt = Math.min(0.05, deltaMs / 1000);
    const keep: PieceTween[] = [];
    for (const tw of activeTweens) {
      if (tw.node.destroyed) continue;
      tw.elapsed += dt;
      const t = easeOutCubic(Math.min(1, tw.elapsed / tw.duration));
      tw.node.position.set(tw.fromX + (tw.toX - tw.fromX) * t, tw.fromY + (tw.toY - tw.fromY) * t);
      if (tw.elapsed < tw.duration) keep.push(tw);
    }
    activeTweens = keep;
  }

  const stage = await PixiStage.create({
    container: options.container,
    backgroundColor: 0x120d0a,
    signal: options.signal,
    onResize: () => render(),
    onTick: (deltaMs) => stepTweens(deltaMs),
  });
  stageRef = stage;
  stage.root.addChild(root);

  stage.app.stage.eventMode = "static";
  stage.app.stage.hitArea = new Rectangle(0, 0, stage.width, stage.height);

  function squareToCenter(sq: number): { x: number; y: number } {
    const row = Math.floor(sq / 8);
    const col = sq % 8;
    const visRow = myColor === "white" ? row : 7 - row;
    const visCol = myColor === "white" ? col : 7 - col;
    return {
      x: boardGeom.originX + (visCol + 0.5) * boardGeom.sqSize,
      y: boardGeom.originY + (visRow + 0.5) * boardGeom.sqSize,
    };
  }

  function pointToSquare(x: number, y: number): number | null {
    const visCol = Math.floor((x - boardGeom.originX) / boardGeom.sqSize);
    const visRow = Math.floor((y - boardGeom.originY) / boardGeom.sqSize);
    if (visCol < 0 || visCol > 7 || visRow < 0 || visRow > 7) return null;
    const row = myColor === "white" ? visRow : 7 - visRow;
    const col = myColor === "white" ? visCol : 7 - visCol;
    return row * 8 + col;
  }

  function getLegalTargetsForSquare(sq: number): Map<number, ChessMove[]> {
    const map = new Map<number, ChessMove[]>();
    if (!state || !canAct) return map;
    const all = getLegalChessMoves(state);
    for (const m of all) {
      if (m.from !== sq) continue;
      const list = map.get(m.to) ?? [];
      list.push(m);
      map.set(m.to, list);
    }
    return map;
  }

  function renderLegalHints(targets: Map<number, ChessMove[]>) {
    hintLayer.removeChildren();
    if (!state) return;
    for (const [toSq, moves] of targets.entries()) {
      const { x, y } = squareToCenter(toSq);
      const isCap = moves.some((m) => m.isCapture) || Boolean(state.board[toSq]);
      const g = new Graphics();
      if (isCap) {
        g.circle(x, y, boardGeom.sqSize * 0.44);
        g.stroke({ width: Math.max(3, boardGeom.sqSize * 0.08), color: 0x10b981, alpha: 0.78 });
      } else {
        g.circle(x, y, boardGeom.sqSize * 0.17);
        g.fill({ color: 0x10b981, alpha: 0.65 });
      }
      hintLayer.addChild(g);
    }
  }

  function emitMove(from: number, to: number, moves: ChessMove[]) {
    const needsPromotion = moves.some((m) => m.promotion !== undefined);
    selectedSq = null;
    hintLayer.removeChildren();
    sound.click();
    options.onMove?.({ from, to, needsPromotion });
  }

  function handlePointerMove(e: FederatedPointerEvent) {
    if (!dragCtx || dragCtx.node.destroyed) return;
    const pos = e.getLocalPosition(root);
    const dist = Math.hypot(pos.x - dragCtx.startX, pos.y - dragCtx.startY);
    if (!dragCtx.dragging && dist > 6) {
      dragCtx.dragging = true;
      dragCtx.node.zIndex = 500;
      dragCtx.node.scale.set(1.16);
      selectedSq = dragCtx.fromSq;
      renderLegalHints(dragCtx.legalTargets);
    }
    if (dragCtx.dragging) {
      dragCtx.node.position.set(pos.x, pos.y);
    }
  }

  function handlePointerUp(e: FederatedPointerEvent) {
    if (!dragCtx) return;
    const ctx = dragCtx;
    dragCtx = null;
    if (ctx.node.destroyed) return;

    const pos = e.getLocalPosition(root);
    const dropSq = pointToSquare(pos.x, pos.y);

    if (ctx.dragging) {
      ctx.node.scale.set(1);
      ctx.node.zIndex = 10;
      if (dropSq !== null && ctx.legalTargets.has(dropSq)) {
        const targetCenter = squareToCenter(dropSq);
        ctx.node.position.set(targetCenter.x, targetCenter.y);
        emitMove(ctx.fromSq, dropSq, ctx.legalTargets.get(dropSq)!);
        return;
      }
      // Spring back cleanly to home square
      activeTweens.push({
        node: ctx.node,
        fromX: ctx.node.x,
        fromY: ctx.node.y,
        toX: ctx.homeX,
        toY: ctx.homeY,
        elapsed: 0,
        duration: 0.16,
      });
      return;
    }

    // It was a tap (not a drag): toggle selection of this piece
    if (selectedSq === ctx.fromSq) {
      selectedSq = null;
      render();
    } else {
      selectedSq = ctx.fromSq;
      render();
    }
  }

  stage.app.stage.on("pointermove", handlePointerMove);
  stage.app.stage.on("pointerup", handlePointerUp);
  stage.app.stage.on("pointerupoutside", handlePointerUp);

  function render(animateLastMove = false) {
    if (!stageRef) return;
    const W = stageRef.width;
    const H = stageRef.height;

    stageRef.app.stage.hitArea = new Rectangle(0, 0, W, H);
    dragCtx = null;
    activeTweens = [];
    boardLayer.removeChildren();
    highlightLayer.removeChildren();
    pieceLayer.removeChildren();
    hintLayer.removeChildren();

    const pad = Math.max(8, Math.min(20, Math.min(W, H) * 0.032));
    const boardSide = Math.max(200, Math.floor(Math.min(W - pad * 2, H - pad * 2)));
    const sqSize = boardSide / 8;
    const originX = Math.floor((W - boardSide) / 2);
    const originY = Math.floor((H - boardSide) / 2);
    boardGeom = { originX, originY, sqSize };

    // 1. Luxury Walnut & Gold Outer Frame
    const framePad = Math.max(6, Math.round(sqSize * 0.14));
    const frame = drawRoundedPanel({
      width: boardSide + framePad * 2,
      height: boardSide + framePad * 2,
      radius: 14,
      fill: 0x261810,
      stroke: 0xc59a45,
      strokeWidth: 2,
    });
    frame.position.set(originX - framePad, originY - framePad);
    boardLayer.addChild(frame);

    // 2. 8x8 Classic Walnut & Ivory Squares (h1 bottom-right for White / a8 bottom-right for Black = LIGHT!)
    const files = ["a", "b", "c", "d", "e", "f", "g", "h"];
    const coordFontSize = Math.max(9, Math.round(sqSize * 0.18));

    for (let visRow = 0; visRow < 8; visRow++) {
      for (let visCol = 0; visCol < 8; visCol++) {
        const row = myColor === "white" ? visRow : 7 - visRow;
        const col = myColor === "white" ? visCol : 7 - visCol;
        const sq = row * 8 + col;
        const light = isLightSquare(sq);
        const x = originX + visCol * sqSize;
        const y = originY + visRow * sqSize;

        const sqG = new Graphics();
        sqG.rect(x, y, sqSize, sqSize);
        sqG.fill({ color: light ? 0xf0d9b5 : 0xb58863 });
        sqG.eventMode = "static";
        sqG.cursor = "pointer";
        sqG.on("pointerdown", () => {
          if (!state || !canAct) return;
          if (selectedSq !== null) {
            const targets = getLegalTargetsForSquare(selectedSq);
            if (targets.has(sq)) {
              emitMove(selectedSq, sq, targets.get(sq)!);
              return;
            }
          }
          // Clicking an empty/invalid square clears selection
          if (selectedSq !== null) {
            selectedSq = null;
            render();
          }
        });
        boardLayer.addChild(sqG);

        // Rank labels on left column
        if (visCol === 0) {
          const rankTxt = new Text({
            text: String(8 - row),
            style: new TextStyle({
              fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
              fontSize: coordFontSize,
              fontWeight: "800",
              fill: light ? 0x8b6240 : 0xf0d9b5,
            }),
          });
          rankTxt.position.set(x + 3, y + 2);
          boardLayer.addChild(rankTxt);
        }

        // File labels on bottom row
        if (visRow === 7) {
          const fileTxt = new Text({
            text: files[col]!,
            style: new TextStyle({
              fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
              fontSize: coordFontSize,
              fontWeight: "800",
              fill: light ? 0x8b6240 : 0xf0d9b5,
            }),
          });
          fileTxt.anchor.set(1, 1);
          fileTxt.position.set(x + sqSize - 3, y + sqSize - 2);
          boardLayer.addChild(fileTxt);
        }
      }
    }

    if (!state) return;

    // 3. Last-Move Highlight, Selected Square, and King-in-Check Crimson Halo
    if (state.lastMove) {
      for (const hlSq of [state.lastMove.from, state.lastMove.to]) {
        const c = squareToCenter(hlSq);
        const hl = new Graphics();
        hl.rect(c.x - sqSize / 2, c.y - sqSize / 2, sqSize, sqSize);
        hl.fill({ color: 0xf59e0b, alpha: 0.36 });
        highlightLayer.addChild(hl);
      }
    }

    if (selectedSq !== null) {
      const c = squareToCenter(selectedSq);
      const sel = new Graphics();
      sel.rect(c.x - sqSize / 2, c.y - sqSize / 2, sqSize, sqSize);
      sel.fill({ color: 0x10b981, alpha: 0.42 });
      highlightLayer.addChild(sel);
    }

    if (state.inCheck) {
      const kSq = findKingSquare(state.board, state.turn);
      if (kSq !== -1) {
        const c = squareToCenter(kSq);
        const checkGlow = new Graphics();
        checkGlow.circle(c.x, c.y, sqSize * 0.48);
        checkGlow.fill({ color: 0xef4444, alpha: 0.55 });
        checkGlow.stroke({ width: 2.5, color: 0xfca5a5, alpha: 0.9 });
        highlightLayer.addChild(checkGlow);
      }
    }

    // 4. Render All Pieces (with smooth glide animation for the last move!)
    const last = animateLastMove ? state.lastMove : null;
    for (let sq = 0; sq < 64; sq++) {
      const piece = state.board[sq];
      if (!piece) continue;

      const node = drawStauntonPiece(piece, sqSize);
      const center = squareToCenter(sq);
      node.zIndex = 10;

      if (last && sq === last.to) {
        const fromCenter = squareToCenter(last.from);
        node.position.set(fromCenter.x, fromCenter.y);
        node.zIndex = 30;
        activeTweens.push({
          node,
          fromX: fromCenter.x,
          fromY: fromCenter.y,
          toX: center.x,
          toY: center.y,
          elapsed: 0,
          duration: 0.22,
        });
      } else {
        node.position.set(center.x, center.y);
      }

      const isMine =
        canAct &&
        state.phase === "playing" &&
        piece.color === state.turn &&
        piece.color === myColor;
      if (isMine) {
        const legalTargets = getLegalTargetsForSquare(sq);
        if (legalTargets.size > 0) {
          node.eventMode = "static";
          node.cursor = "grab";
          node.hitArea = new Rectangle(
            -sqSize * 0.48,
            -sqSize * 0.48,
            sqSize * 0.96,
            sqSize * 0.96,
          );
          node.on("pointerdown", (e: FederatedPointerEvent) => {
            e.stopPropagation();
            const pos = e.getLocalPosition(root);
            dragCtx = {
              fromSq: sq,
              piece,
              node,
              homeX: center.x,
              homeY: center.y,
              startX: pos.x,
              startY: pos.y,
              legalTargets,
              dragging: false,
            };
          });
        }
      } else if (canAct && selectedSq !== null) {
        // Clicking an enemy piece while our own piece is selected attempts to capture it!
        const targets = getLegalTargetsForSquare(selectedSq);
        if (targets.has(sq)) {
          node.eventMode = "static";
          node.cursor = "pointer";
          node.hitArea = new Rectangle(
            -sqSize * 0.48,
            -sqSize * 0.48,
            sqSize * 0.96,
            sqSize * 0.96,
          );
          node.on("pointerdown", (e: FederatedPointerEvent) => {
            e.stopPropagation();
            emitMove(selectedSq!, sq, targets.get(sq)!);
          });
        }
      }

      pieceLayer.addChild(node);
    }

    // 5. Render Legal Move Dots/Rings when a piece is selected
    if (selectedSq !== null) {
      renderLegalHints(getLegalTargetsForSquare(selectedSq));
    }
  }

  render(false);

  return {
    updateState(nextState, nextMyColor, nextCanAct) {
      const nextPly = nextState?.history.length ?? 0;
      const lastMv = nextState?.lastMove;
      const sig = nextState
        ? `${nextPly}|${nextState.turn}|${nextState.phase}|${nextState.inCheck ? 1 : 0}|${lastMv ? `${lastMv.from}-${lastMv.to}-${lastMv.promotion ?? ""}` : ""}|${nextMyColor}|${nextCanAct ? 1 : 0}`
        : `null|${nextMyColor}|${nextCanAct ? 1 : 0}`;
      if (sig === lastRenderSig) {
        return;
      }
      lastRenderSig = sig;

      if (nextState !== null && prevPly > 0 && nextPly < prevPly) {
        prevPly = 0;
        prevFinished = false;
      }

      const plyAdvanced = nextState !== null && prevPly >= 0 && nextPly > prevPly;
      const justFinished = nextState !== null && nextState.phase === "finished" && !prevFinished;

      state = nextState;
      myColor = nextMyColor;
      canAct = nextCanAct;
      prevPly = nextPly;
      prevFinished = nextState?.phase === "finished";

      if (!canAct || !state || state.phase !== "playing") {
        selectedSq = null;
      } else if (selectedSq !== null && state.board[selectedSq]?.color !== state.turn) {
        selectedSq = null;
      }

      render(plyAdvanced);

      if (justFinished && stageRef && nextState) {
        if (nextState.isDraw) {
          sound.tick(1.0);
        } else if (nextState.winner === myColor) {
          sound.bigWin();
          stageRef.particles.burst({
            x: stageRef.width / 2,
            y: stageRef.height / 2,
            count: 52,
            colors: [0xfde047, 0x34d399, 0xfbbf24, 0xffffff],
            speedMin: 110,
            speedMax: 310,
          });
        } else {
          sound.lose();
        }
      } else if (plyAdvanced && nextState?.lastMove) {
        if (nextState.inCheck) {
          sound.tick(1.35);
        } else if (nextState.lastMove.captured) {
          sound.tick(0.8);
        } else {
          sound.click();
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
