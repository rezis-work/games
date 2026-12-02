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
  readonly wasAlreadySelected: boolean;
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
  let lastBoardW = 0;
  let lastBoardH = 0;
  let lastBoardColor: ChessColor | null = null;
  let activeTweens: PieceTween[] = [];
  let dragCtx: DragContext | null = null;
  let boardGeom = { originX: 0, originY: 0, sqSize: 60 };
  const pieceNodes = new Map<number, Container>();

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

  function renderHighlightsAndHints() {
    highlightLayer.removeChildren();
    hintLayer.removeChildren();
    if (!state) return;
    const sqSize = boardGeom.sqSize;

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

    if (selectedSq !== null) {
      const targets = getLegalTargetsForSquare(selectedSq);
      for (const [toSq, moves] of targets.entries()) {
        const { x, y } = squareToCenter(toSq);
        const isCap = moves.some((m) => m.isCapture) || Boolean(state.board[toSq]);
        const g = new Graphics();
        if (isCap) {
          g.circle(x, y, sqSize * 0.44);
          g.stroke({ width: Math.max(3, sqSize * 0.08), color: 0x10b981, alpha: 0.78 });
        } else {
          g.circle(x, y, sqSize * 0.17);
          g.fill({ color: 0x10b981, alpha: 0.65 });
        }
        hintLayer.addChild(g);
      }
    }
  }

  function resolveTargetWithCastleShortcut(
    fromSq: number,
    clickedSq: number,
    targets: Map<number, ChessMove[]>,
  ): { toSq: number; moves: ChessMove[] } | null {
    if (targets.has(clickedSq)) {
      return { toSq: clickedSq, moves: targets.get(clickedSq)! };
    }
    // Convenience: if player selected their King and clicked their own Rook to castle!
    if (state && state.board[fromSq]?.type === "k") {
      const clickedPiece = state.board[clickedSq];
      if (clickedPiece && clickedPiece.color === state.turn && clickedPiece.type === "r") {
        const kingRow = Math.floor(fromSq / 8);
        const rookRow = Math.floor(clickedSq / 8);
        if (kingRow === rookRow) {
          const castleTo = clickedSq > fromSq ? fromSq + 2 : fromSq - 2;
          if (targets.has(castleTo)) {
            return { toSq: castleTo, moves: targets.get(castleTo)! };
          }
        }
      }
    }
    return null;
  }

  function emitMove(from: number, to: number, moves: ChessMove[]) {
    const needsPromotion = moves.some((m) => m.promotion !== undefined);
    selectedSq = null;
    dragCtx = null;
    renderHighlightsAndHints();
    sound.click();
    options.onMove?.({ from, to, needsPromotion });
  }

  // Unified board coordinate pointer controller:
  // Eliminates hit-test occlusion (labels, dots, highlights, mid-glide enemy pieces)
  // AND guarantees both click-to-move AND drag-and-drop work 100% reliably on mouse & touch!
  function handlePointerDown(e: FederatedPointerEvent) {
    if (!state || !canAct || state.phase !== "playing") return;
    const pos = e.getLocalPosition(root);
    const sq = pointToSquare(pos.x, pos.y);

    if (sq === null) {
      if (selectedSq !== null) {
        selectedSq = null;
        renderHighlightsAndHints();
      }
      return;
    }

    // 1. If a piece is already selected and this square is a legal destination (or castle Rook), move immediately!
    if (selectedSq !== null) {
      const targets = getLegalTargetsForSquare(selectedSq);
      const resolved = resolveTargetWithCastleShortcut(selectedSq, sq, targets);
      if (resolved) {
        emitMove(selectedSq, resolved.toSq, resolved.moves);
        return;
      }
    }

    // 2. If user pressed on one of their own movable pieces, select it immediately & arm drag!
    const piece = state.board[sq] ?? null;
    const isMine = piece !== null && piece.color === state.turn && piece.color === myColor;
    if (isMine && piece) {
      const legalTargets = getLegalTargetsForSquare(sq);
      if (legalTargets.size > 0) {
        const wasAlreadySelected = selectedSq === sq;
        selectedSq = sq;
        renderHighlightsAndHints();

        const node = pieceNodes.get(sq);
        const center = squareToCenter(sq);
        if (node && !node.destroyed) {
          dragCtx = {
            fromSq: sq,
            piece,
            node,
            homeX: center.x,
            homeY: center.y,
            startX: pos.x,
            startY: pos.y,
            legalTargets,
            wasAlreadySelected,
            dragging: false,
          };
        }
        return;
      }
    }

    // 3. Clicked an empty non-target or non-movable square -> clear selection
    if (selectedSq !== null) {
      selectedSq = null;
      renderHighlightsAndHints();
    }
  }

  function handlePointerMove(e: FederatedPointerEvent) {
    const pos = e.getLocalPosition(root);
    if (!dragCtx || dragCtx.node.destroyed) {
      // Update cursor cleanly on desktop hover
      if (state && canAct && state.phase === "playing") {
        const sq = pointToSquare(pos.x, pos.y);
        if (sq !== null) {
          const piece = state.board[sq] ?? null;
          const isMyPiece = piece !== null && piece.color === state.turn && piece.color === myColor;
          const isTarget = selectedSq !== null && getLegalTargetsForSquare(selectedSq).has(sq);
          stage.app.stage.cursor = isMyPiece ? "grab" : isTarget ? "pointer" : "default";
        } else {
          stage.app.stage.cursor = "default";
        }
      } else {
        stage.app.stage.cursor = "default";
      }
      return;
    }

    const dist = Math.hypot(pos.x - dragCtx.startX, pos.y - dragCtx.startY);
    if (!dragCtx.dragging && dist > 10) {
      dragCtx.dragging = true;
      dragCtx.node.zIndex = 500;
      dragCtx.node.scale.set(1.16);
      stage.app.stage.cursor = "grabbing";
      // Cancel any residual tween on this piece
      activeTweens = activeTweens.filter((tw) => tw.node !== dragCtx?.node);
    }
    if (dragCtx.dragging) {
      dragCtx.node.position.set(pos.x, pos.y);
    }
  }

  function handlePointerUp(e: FederatedPointerEvent) {
    if (!dragCtx) return;
    const ctx = dragCtx;
    dragCtx = null;
    stage.app.stage.cursor = "default";
    if (ctx.node.destroyed) return;

    const pos = e.getLocalPosition(root);
    const dropSq = pointToSquare(pos.x, pos.y);

    if (ctx.dragging) {
      ctx.node.scale.set(1);
      ctx.node.zIndex = 10;
      if (dropSq !== null) {
        const resolved = resolveTargetWithCastleShortcut(ctx.fromSq, dropSq, ctx.legalTargets);
        if (resolved) {
          const targetCenter = squareToCenter(resolved.toSq);
          ctx.node.position.set(targetCenter.x, targetCenter.y);
          emitMove(ctx.fromSq, resolved.toSq, resolved.moves);
          return;
        }
      }
      // Spring back cleanly to home square — and KEEP the piece selected so micro-dragged clicks still work!
      activeTweens.push({
        node: ctx.node,
        fromX: ctx.node.x,
        fromY: ctx.node.y,
        toX: ctx.homeX,
        toY: ctx.homeY,
        elapsed: 0,
        duration: 0.16,
      });
      selectedSq = ctx.fromSq;
      renderHighlightsAndHints();
      return;
    }

    // Clean click/tap: if user tapped a piece that was ALREADY selected, toggle selection off;
    // otherwise keep it selected (already highlighted on pointerdown!).
    if (ctx.wasAlreadySelected) {
      selectedSq = null;
      renderHighlightsAndHints();
    }
  }

  stage.app.stage.on("pointerdown", handlePointerDown);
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
    pieceNodes.clear();
    highlightLayer.removeChildren();
    pieceLayer.removeChildren();
    hintLayer.removeChildren();

    const pad = Math.max(8, Math.min(20, Math.min(W, H) * 0.032));
    const boardSide = Math.max(200, Math.floor(Math.min(W - pad * 2, H - pad * 2)));
    const sqSize = boardSide / 8;
    const originX = Math.floor((W - boardSide) / 2);
    const originY = Math.floor((H - boardSide) / 2);
    boardGeom = { originX, originY, sqSize };

    // 1 & 2. Luxury Walnut & Gold Outer Frame + 8x8 Squares (cached — only rebuilt on resize or color flip!)
    if (lastBoardW !== W || lastBoardH !== H || lastBoardColor !== myColor) {
      lastBoardW = W;
      lastBoardH = H;
      lastBoardColor = myColor;
      boardLayer.removeChildren();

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
          boardLayer.addChild(sqG);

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
    }

    if (!state) return;

    // 3 & 5. Highlights, Check Halo, and Legal Move Dots/Rings
    renderHighlightsAndHints();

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

      pieceNodes.set(sq, node);
      pieceLayer.addChild(node);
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
