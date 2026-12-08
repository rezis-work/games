export type CheckersColor = "red" | "white";
export type CheckersRuleSet = "american" | "international";
export type CheckersTimeControl = "bullet" | "blitz" | "rapid" | "classic" | "unlimited";
export type CheckersBotDifficulty = "easy" | "medium" | "hard";
export type CheckersMode =
  | "classic"
  | "international"
  | "ranked"
  | "casual"
  | "blitz"
  | "tournament";

export interface CheckersPiece {
  readonly color: CheckersColor;
  readonly king: boolean;
}

export interface Coord {
  readonly r: number;
  readonly c: number;
}

export interface CheckersStepMove {
  readonly from: Coord;
  readonly to: Coord;
  readonly captured: Coord | null;
}

export interface CheckersMoveLogEntry {
  readonly ply: number;
  readonly color: CheckersColor;
  readonly notation: string;
  readonly from: Coord;
  readonly to: Coord;
  readonly captures: readonly Coord[];
  readonly promoted: boolean;
  readonly timestampMs: number;
}

export interface CheckersUndoSnapshot {
  readonly board: readonly (readonly (CheckersPiece | null)[])[];
  readonly turn: CheckersColor;
  readonly redTimeMs: number;
  readonly whiteTimeMs: number;
  readonly redCaptured: number;
  readonly whiteCaptured: number;
  readonly movesWithoutCaptureOrMan: number;
  readonly moveLogLength: number;
}

export interface CheckersGameState {
  readonly ruleSet: CheckersRuleSet;
  readonly boardSize: 8 | 10;
  readonly timeControl: CheckersTimeControl;
  readonly initialTimeMs: number;
  readonly isRanked: boolean;
  readonly board: readonly (readonly (CheckersPiece | null)[])[];
  readonly turn: CheckersColor;
  readonly phase: "playing" | "finished";
  /** If non-null, active player MUST continue capturing with the piece at this coordinate */
  readonly mustContinueFrom: Coord | null;
  /** Pieces jumped so far in an ongoing multi-capture turn (removed when chain completes) */
  readonly pendingCaptures: readonly Coord[];
  /** Starting square of the current multi-capture chain (for clean move notation) */
  readonly chainStart: Coord | null;
  readonly redTimeMs: number;
  readonly whiteTimeMs: number;
  readonly lastMoveAtMs: number;
  readonly redCaptured: number;
  readonly whiteCaptured: number;
  readonly redKingsCrowned: number;
  readonly whiteKingsCrowned: number;
  readonly redMultiCaptures: number;
  readonly whiteMultiCaptures: number;
  readonly movesWithoutCaptureOrMan: number;
  readonly positionCounts: Readonly<Record<string, number>>;
  readonly drawOfferBy: CheckersColor | null;
  readonly undoRequestBy: CheckersColor | null;
  readonly lastMove: { readonly from: Coord; readonly to: Coord } | null;
  readonly moveLog: readonly CheckersMoveLogEntry[];
  readonly undoStack: readonly CheckersUndoSnapshot[];
  readonly winner: CheckersColor | "draw" | null;
  readonly winReason: string | null;
  readonly seq: number;
}

export const TIME_CONTROL_MS: Record<CheckersTimeControl, number> = {
  bullet: 60_000,
  blitz: 180_000,
  rapid: 300_000,
  classic: 600_000,
  unlimited: 0,
};

export const TIME_CONTROL_LABELS: Record<
  CheckersTimeControl,
  { readonly name: string; readonly short: string; readonly icon: string }
> = {
  bullet: { name: "Bullet", short: "1 min", icon: "⚡" },
  blitz: { name: "Blitz", short: "3 min", icon: "🔥" },
  rapid: { name: "Rapid", short: "5 min", icon: "⏱️" },
  classic: { name: "Classic", short: "10 min", icon: "🏛️" },
  unlimited: { name: "Unlimited", short: "No clock", icon: "♾️" },
};

export function oppositeColor(color: CheckersColor): CheckersColor {
  return color === "red" ? "white" : "red";
}

export function isDarkSquare(r: number, c: number): boolean {
  return (r + c) % 2 === 1;
}

export function inBounds(r: number, c: number, size: number): boolean {
  return r >= 0 && r < size && c >= 0 && c < size;
}

export function coordKey(pos: Coord): string {
  return `${pos.r},${pos.c}`;
}

export function squareToNotation(r: number, c: number, size: number): number {
  const perRow = size / 2;
  return r * perRow + Math.floor(c / 2) + 1;
}

export function cloneBoard(
  board: readonly (readonly (CheckersPiece | null)[])[],
): (CheckersPiece | null)[][] {
  return board.map((row) => row.map((cell) => (cell ? { ...cell } : null)));
}

export function createInitialBoard(boardSize: 8 | 10): (CheckersPiece | null)[][] {
  const pieceRows = boardSize === 10 ? 4 : 3;
  const board: (CheckersPiece | null)[][] = [];
  for (let r = 0; r < boardSize; r++) {
    const row: (CheckersPiece | null)[] = [];
    for (let c = 0; c < boardSize; c++) {
      if (!isDarkSquare(r, c)) {
        row.push(null);
      } else if (r < pieceRows) {
        row.push({ color: "white", king: false });
      } else if (r >= boardSize - pieceRows) {
        row.push({ color: "red", king: false });
      } else {
        row.push(null);
      }
    }
    board.push(row);
  }
  return board;
}

export function hashPosition(
  board: readonly (readonly (CheckersPiece | null)[])[],
  turn: CheckersColor,
): string {
  let out = turn === "red" ? "R:" : "W:";
  for (let r = 0; r < board.length; r++) {
    const row = board[r]!;
    for (let c = 0; c < row.length; c++) {
      if (!isDarkSquare(r, c)) continue;
      const p = row[c];
      if (!p) out += ".";
      else if (p.color === "red") out += p.king ? "R" : "r";
      else out += p.king ? "W" : "w";
    }
  }
  return out;
}

export function createInitialCheckersState(options: {
  ruleSet: CheckersRuleSet;
  boardSize?: 8 | 10;
  timeControl?: CheckersTimeControl;
  isRanked?: boolean;
  nowMs?: number;
}): CheckersGameState {
  const boardSize: 8 | 10 = options.boardSize ?? (options.ruleSet === "international" ? 10 : 8);
  const timeControl: CheckersTimeControl = options.timeControl ?? "rapid";
  const initialTimeMs = TIME_CONTROL_MS[timeControl];
  const board = createInitialBoard(boardSize);
  const nowMs = options.nowMs ?? Date.now();
  const initialHash = hashPosition(board, "red");

  return {
    ruleSet: options.ruleSet,
    boardSize,
    timeControl,
    initialTimeMs,
    isRanked: options.isRanked ?? false,
    board,
    turn: "red",
    phase: "playing",
    mustContinueFrom: null,
    pendingCaptures: [],
    chainStart: null,
    redTimeMs: initialTimeMs,
    whiteTimeMs: initialTimeMs,
    lastMoveAtMs: nowMs,
    redCaptured: 0,
    whiteCaptured: 0,
    redKingsCrowned: 0,
    whiteKingsCrowned: 0,
    redMultiCaptures: 0,
    whiteMultiCaptures: 0,
    movesWithoutCaptureOrMan: 0,
    positionCounts: { [initialHash]: 1 },
    drawOfferBy: null,
    undoRequestBy: null,
    lastMove: null,
    moveLog: [],
    undoStack: [],
    winner: null,
    winReason: null,
    seq: 1,
  };
}

// ── Legal Move & Capture Tree Generation ────────────────────────────────────

function forwardDir(color: CheckersColor): -1 | 1 {
  return color === "red" ? -1 : 1;
}

function isPromotionRow(r: number, color: CheckersColor, size: number): boolean {
  return color === "red" ? r === 0 : r === size - 1;
}

function getSingleCapturesForPiece(
  board: readonly (readonly (CheckersPiece | null)[])[],
  pos: Coord,
  piece: CheckersPiece,
  ruleSet: CheckersRuleSet,
  alreadyCaptured: ReadonlySet<string>,
): CheckersStepMove[] {
  const size = board.length;
  const enemy = oppositeColor(piece.color);
  const moves: CheckersStepMove[] = [];

  if (ruleSet === "american") {
    const dirs: readonly [number, number][] = piece.king
      ? [
          [-1, -1],
          [-1, 1],
          [1, -1],
          [1, 1],
        ]
      : [
          [forwardDir(piece.color), -1],
          [forwardDir(piece.color), 1],
        ];
    for (const [dr, dc] of dirs) {
      const mr = pos.r + dr;
      const mc = pos.c + dc;
      const lr = pos.r + dr * 2;
      const lc = pos.c + dc * 2;
      if (!inBounds(lr, lc, size)) continue;
      const mid = board[mr]![mc];
      const land = board[lr]![lc];
      if (mid && mid.color === enemy && !alreadyCaptured.has(`${mr},${mc}`) && land === null) {
        moves.push({ from: pos, to: { r: lr, c: lc }, captured: { r: mr, c: mc } });
      }
    }
    return moves;
  }

  // International Draughts:
  // - Men capture BOTH forward and backward (1 jump over adjacent enemy)
  // - Flying Kings jump over 1 enemy from any distance and land on any empty square beyond!
  const allDirs: readonly [number, number][] = [
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ];

  if (!piece.king) {
    for (const [dr, dc] of allDirs) {
      const mr = pos.r + dr;
      const mc = pos.c + dc;
      const lr = pos.r + dr * 2;
      const lc = pos.c + dc * 2;
      if (!inBounds(lr, lc, size)) continue;
      const mid = board[mr]![mc];
      const land = board[lr]![lc];
      if (mid && mid.color === enemy && !alreadyCaptured.has(`${mr},${mc}`) && land === null) {
        moves.push({ from: pos, to: { r: lr, c: lc }, captured: { r: mr, c: mc } });
      }
    }
    return moves;
  }

  // Flying King capture
  for (const [dr, dc] of allDirs) {
    let r = pos.r + dr;
    let c = pos.c + dc;
    let foundEnemy: Coord | null = null;
    while (inBounds(r, c, size)) {
      const cell = board[r]![c] ?? null;
      if (cell === null) {
        if (foundEnemy) {
          moves.push({ from: pos, to: { r, c }, captured: foundEnemy });
        }
      } else if (cell.color === enemy && !alreadyCaptured.has(`${r},${c}`) && !foundEnemy) {
        foundEnemy = { r, c };
      } else {
        // Blocked by friendly piece, second enemy, or already-captured piece
        break;
      }
      r += dr;
      c += dc;
    }
  }
  return moves;
}

/**
 * Recursively computes the maximum capture chain depth starting from `pos` in International Draughts.
 */
function maxCaptureDepthFrom(
  board: (CheckersPiece | null)[][],
  pos: Coord,
  piece: CheckersPiece,
  alreadyCaptured: Set<string>,
): number {
  const steps = getSingleCapturesForPiece(board, pos, piece, "international", alreadyCaptured);
  if (steps.length === 0) return 0;

  const size = board.length;
  let best = 0;
  for (const step of steps) {
    const capKey = coordKey(step.captured!);
    const nextPiece: CheckersPiece =
      !piece.king && isPromotionRow(step.to.r, piece.color, size)
        ? { color: piece.color, king: true }
        : piece;

    // Move piece temporarily (captured piece stays on board & in alreadyCaptured until turn ends!)
    board[pos.r]![pos.c] = null;
    board[step.to.r]![step.to.c] = nextPiece;
    alreadyCaptured.add(capKey);

    const depth = 1 + maxCaptureDepthFrom(board, step.to, nextPiece, alreadyCaptured);
    if (depth > best) best = depth;

    alreadyCaptured.delete(capKey);
    board[step.to.r]![step.to.c] = null;
    board[pos.r]![pos.c] = piece;
  }
  return best;
}

function getQuietMovesForPiece(
  board: readonly (readonly (CheckersPiece | null)[])[],
  pos: Coord,
  piece: CheckersPiece,
  ruleSet: CheckersRuleSet,
): CheckersStepMove[] {
  const size = board.length;
  const moves: CheckersStepMove[] = [];

  if (!piece.king) {
    const dr = forwardDir(piece.color);
    for (const dc of [-1, 1]) {
      const nr = pos.r + dr;
      const nc = pos.c + dc;
      if (inBounds(nr, nc, size) && board[nr]![nc] === null) {
        moves.push({ from: pos, to: { r: nr, c: nc }, captured: null });
      }
    }
    return moves;
  }

  const dirs: readonly [number, number][] = [
    [-1, -1],
    [-1, 1],
    [1, -1],
    [1, 1],
  ];

  if (ruleSet === "american") {
    for (const [dr, dc] of dirs) {
      const nr = pos.r + dr;
      const nc = pos.c + dc;
      if (inBounds(nr, nc, size) && board[nr]![nc] === null) {
        moves.push({ from: pos, to: { r: nr, c: nc }, captured: null });
      }
    }
    return moves;
  }

  // International Flying King quiet moves
  for (const [dr, dc] of dirs) {
    let nr = pos.r + dr;
    let nc = pos.c + dc;
    while (inBounds(nr, nc, size) && board[nr]![nc] === null) {
      moves.push({ from: pos, to: { r: nr, c: nc }, captured: null });
      nr += dr;
      nc += dc;
    }
  }
  return moves;
}

/**
 * Returns ALL legal step-moves for the current turn, enforcing:
 * - Multi-capture continuation lock (`mustContinueFrom`)
 * - Mandatory capture rule (American & International)
 * - Maximum-capture majority rule (International Draughts)
 */
export function getLegalStepMoves(state: CheckersGameState): CheckersStepMove[] {
  if (state.phase !== "playing") return [];

  const { board, turn, ruleSet, mustContinueFrom, pendingCaptures } = state;
  const size = board.length;
  const alreadyCaptured = new Set(pendingCaptures.map(coordKey));

  const candidatePositions: Coord[] = [];
  if (mustContinueFrom) {
    candidatePositions.push(mustContinueFrom);
  } else {
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const p = board[r]![c];
        if (p && p.color === turn) {
          candidatePositions.push({ r, c });
        }
      }
    }
  }

  // 1. Check captures first (mandatory capture!)
  if (ruleSet === "american") {
    const captures: CheckersStepMove[] = [];
    for (const pos of candidatePositions) {
      const p = board[pos.r]![pos.c];
      if (!p || p.color !== turn) continue;
      captures.push(...getSingleCapturesForPiece(board, pos, p, "american", alreadyCaptured));
    }
    if (captures.length > 0 || mustContinueFrom) {
      return captures;
    }
  } else {
    // International Draughts: compute maximum capture depth across all candidate pieces!
    const mutableBoard = cloneBoard(board);
    const scoredCaptures: { step: CheckersStepMove; depth: number }[] = [];
    let globalMaxDepth = 0;

    for (const pos of candidatePositions) {
      const piece = mutableBoard[pos.r]![pos.c];
      if (!piece || piece.color !== turn) continue;
      const firstSteps = getSingleCapturesForPiece(
        mutableBoard,
        pos,
        piece,
        "international",
        alreadyCaptured,
      );
      for (const step of firstSteps) {
        const capKey = coordKey(step.captured!);
        const nextPiece: CheckersPiece =
          !piece.king && isPromotionRow(step.to.r, piece.color, size)
            ? { color: piece.color, king: true }
            : piece;

        mutableBoard[pos.r]![pos.c] = null;
        mutableBoard[step.to.r]![step.to.c] = nextPiece;
        alreadyCaptured.add(capKey);

        const depth = 1 + maxCaptureDepthFrom(mutableBoard, step.to, nextPiece, alreadyCaptured);
        scoredCaptures.push({ step, depth });
        if (depth > globalMaxDepth) globalMaxDepth = depth;

        alreadyCaptured.delete(capKey);
        mutableBoard[step.to.r]![step.to.c] = null;
        mutableBoard[pos.r]![pos.c] = piece;
      }
    }

    if (globalMaxDepth > 0 || mustContinueFrom) {
      return scoredCaptures.filter((s) => s.depth === globalMaxDepth).map((s) => s.step);
    }
  }

  // 2. No captures available -> return quiet diagonal moves
  const quietMoves: CheckersStepMove[] = [];
  for (const pos of candidatePositions) {
    const p = board[pos.r]![pos.c];
    if (!p || p.color !== turn) continue;
    quietMoves.push(...getQuietMovesForPiece(board, pos, p, ruleSet));
  }
  return quietMoves;
}

export function countPieces(board: readonly (readonly (CheckersPiece | null)[])[]): {
  red: number;
  white: number;
  redKings: number;
  whiteKings: number;
} {
  let red = 0;
  let white = 0;
  let redKings = 0;
  let whiteKings = 0;
  for (const row of board) {
    for (const p of row) {
      if (!p) continue;
      if (p.color === "red") {
        red++;
        if (p.king) redKings++;
      } else {
        white++;
        if (p.king) whiteKings++;
      }
    }
  }
  return { red, white, redKings, whiteKings };
}

// ── Clock & Move Execution ──────────────────────────────────────────────────

export function checkClockTimeout(
  state: CheckersGameState,
  nowMs: number = Date.now(),
): { state: CheckersGameState; timedOut: boolean } {
  if (state.phase !== "playing" || state.initialTimeMs <= 0) {
    return { state, timedOut: false };
  }
  const elapsed = Math.max(0, nowMs - state.lastMoveAtMs);
  const activeRem = (state.turn === "red" ? state.redTimeMs : state.whiteTimeMs) - elapsed;
  if (activeRem > 0) {
    return { state, timedOut: false };
  }
  const winner = oppositeColor(state.turn);
  return {
    timedOut: true,
    state: {
      ...state,
      phase: "finished",
      redTimeMs: state.turn === "red" ? 0 : state.redTimeMs,
      whiteTimeMs: state.turn === "white" ? 0 : state.whiteTimeMs,
      winner,
      winReason: `${state.turn === "red" ? "Red" : "White"} ran out of time!`,
      seq: state.seq + 1,
    },
  };
}

export function applyCheckersMove(
  state: CheckersGameState,
  from: Coord,
  to: Coord,
  nowMs: number = Date.now(),
):
  | {
      ok: true;
      state: CheckersGameState;
      captured: boolean;
      promoted: boolean;
      chainContinues: boolean;
    }
  | { ok: false; error: string } {
  if (state.phase !== "playing") {
    return { ok: false, error: "Game is already over" };
  }

  // Check clock expiration first
  const clockCheck = checkClockTimeout(state, nowMs);
  if (clockCheck.timedOut) {
    return {
      ok: true,
      state: clockCheck.state,
      captured: false,
      promoted: false,
      chainContinues: false,
    };
  }

  const legalMoves = getLegalStepMoves(state);
  const chosen = legalMoves.find(
    (m) => m.from.r === from.r && m.from.c === from.c && m.to.r === to.r && m.to.c === to.c,
  );
  if (!chosen) {
    const hasCapture = legalMoves.some((m) => m.captured !== null);
    return {
      ok: false,
      error: hasCapture
        ? state.ruleSet === "international"
          ? "Mandatory maximum capture required!"
          : "Mandatory capture required!"
        : "Illegal move",
    };
  }

  // Deduct elapsed time for the acting player
  let nextRedTime = state.redTimeMs;
  let nextWhiteTime = state.whiteTimeMs;
  if (state.initialTimeMs > 0) {
    const elapsed = Math.max(0, nowMs - state.lastMoveAtMs);
    if (state.turn === "red") nextRedTime = Math.max(0, nextRedTime - elapsed);
    else nextWhiteTime = Math.max(0, nextWhiteTime - elapsed);
  }

  // Save undo snapshot at the start of a turn (only in Casual games!)
  let nextUndoStack = state.undoStack;
  if (!state.isRanked && state.mustContinueFrom === null) {
    const snap: CheckersUndoSnapshot = {
      board: cloneBoard(state.board),
      turn: state.turn,
      redTimeMs: state.redTimeMs,
      whiteTimeMs: state.whiteTimeMs,
      redCaptured: state.redCaptured,
      whiteCaptured: state.whiteCaptured,
      movesWithoutCaptureOrMan: state.movesWithoutCaptureOrMan,
      moveLogLength: state.moveLog.length,
    };
    nextUndoStack = [...state.undoStack.slice(-19), snap];
  }

  const board = cloneBoard(state.board);
  const movingPiece = board[from.r]![from.c]!;
  const wasKing = movingPiece.king;
  const reachedBackRow = isPromotionRow(to.r, movingPiece.color, state.boardSize);
  const promotedNow = !wasKing && reachedBackRow;
  const movedPiece: CheckersPiece = promotedNow
    ? { color: movingPiece.color, king: true }
    : movingPiece;

  board[from.r]![from.c] = null;
  board[to.r]![to.c] = movedPiece;

  const isCapture = chosen.captured !== null;
  const nextPendingCaptures = isCapture ? [...state.pendingCaptures, chosen.captured!] : [];

  // Determine whether multi-capture continuation applies!
  let chainContinues = false;
  if (isCapture) {
    // In American Checkers, promotion during capture immediately ends the turn!
    // In International Draughts (per spec), a promoted piece may continue capturing as a flying king!
    const canContinueAfterPromo = state.ruleSet === "international" || !promotedNow;
    if (canContinueAfterPromo) {
      const nextAlready = new Set(nextPendingCaptures.map(coordKey));
      const further = getSingleCapturesForPiece(board, to, movedPiece, state.ruleSet, nextAlready);
      chainContinues = further.length > 0;
    }
  }

  const chainStart = state.chainStart ?? from;

  if (chainContinues) {
    // Stay on same player's turn locked to `to`!
    return {
      ok: true,
      captured: true,
      promoted: promotedNow,
      chainContinues: true,
      state: {
        ...state,
        board,
        mustContinueFrom: to,
        pendingCaptures: nextPendingCaptures,
        chainStart,
        redTimeMs: nextRedTime,
        whiteTimeMs: nextWhiteTime,
        lastMoveAtMs: nowMs,
        redKingsCrowned: state.redKingsCrowned + (promotedNow && state.turn === "red" ? 1 : 0),
        whiteKingsCrowned:
          state.whiteKingsCrowned + (promotedNow && state.turn === "white" ? 1 : 0),
        drawOfferBy: null,
        undoRequestBy: null,
        lastMove: { from, to },
        undoStack: nextUndoStack,
        seq: state.seq + 1,
      },
    };
  }

  // Turn completes — lift all captured pieces off the board!
  for (const cap of nextPendingCaptures) {
    board[cap.r]![cap.c] = null;
  }

  const totalCapturesThisTurn = nextPendingCaptures.length;
  const nextRedCaptured = state.redCaptured + (state.turn === "red" ? totalCapturesThisTurn : 0);
  const nextWhiteCaptured =
    state.whiteCaptured + (state.turn === "white" ? totalCapturesThisTurn : 0);
  const nextRedMulti =
    state.redMultiCaptures + (state.turn === "red" && totalCapturesThisTurn >= 2 ? 1 : 0);
  const nextWhiteMulti =
    state.whiteMultiCaptures + (state.turn === "white" && totalCapturesThisTurn >= 2 ? 1 : 0);

  const nextNoCap = totalCapturesThisTurn > 0 || !wasKing ? 0 : state.movesWithoutCaptureOrMan + 1;

  const fromNum = squareToNotation(chainStart.r, chainStart.c, state.boardSize);
  const toNum = squareToNotation(to.r, to.c, state.boardSize);
  const notation =
    totalCapturesThisTurn > 0
      ? `${fromNum}×${toNum}${totalCapturesThisTurn > 1 ? ` (${totalCapturesThisTurn}×)` : ""}${promotedNow ? "👑" : ""}`
      : `${fromNum}–${toNum}${promotedNow ? "👑" : ""}`;

  const logEntry: CheckersMoveLogEntry = {
    ply: state.moveLog.length + 1,
    color: state.turn,
    notation,
    from: chainStart,
    to,
    captures: nextPendingCaptures,
    promoted: promotedNow,
    timestampMs: nowMs,
  };

  const nextTurn = oppositeColor(state.turn);
  const nextHash = hashPosition(board, nextTurn);
  const nextPosCount = (state.positionCounts[nextHash] ?? 0) + 1;
  const nextPositionCounts = { ...state.positionCounts, [nextHash]: nextPosCount };

  let nextState: CheckersGameState = {
    ...state,
    board,
    turn: nextTurn,
    mustContinueFrom: null,
    pendingCaptures: [],
    chainStart: null,
    redTimeMs: nextRedTime,
    whiteTimeMs: nextWhiteTime,
    lastMoveAtMs: nowMs,
    redCaptured: nextRedCaptured,
    whiteCaptured: nextWhiteCaptured,
    redKingsCrowned: state.redKingsCrowned + (promotedNow && state.turn === "red" ? 1 : 0),
    whiteKingsCrowned: state.whiteKingsCrowned + (promotedNow && state.turn === "white" ? 1 : 0),
    redMultiCaptures: nextRedMulti,
    whiteMultiCaptures: nextWhiteMulti,
    movesWithoutCaptureOrMan: nextNoCap,
    positionCounts: nextPositionCounts,
    drawOfferBy: null,
    undoRequestBy: null,
    lastMove: { from: chainStart, to },
    moveLog: [...state.moveLog, logEntry],
    undoStack: nextUndoStack,
    seq: state.seq + 1,
  };

  // Check winning & draw conditions!
  const counts = countPieces(board);
  const opponentRemaining = nextTurn === "red" ? counts.red : counts.white;
  if (opponentRemaining === 0) {
    nextState = {
      ...nextState,
      phase: "finished",
      winner: state.turn,
      winReason: `${state.turn === "red" ? "Red" : "White"} captured all opponent pieces!`,
    };
  } else {
    const oppMoves = getLegalStepMoves(nextState);
    if (oppMoves.length === 0) {
      nextState = {
        ...nextState,
        phase: "finished",
        winner: state.turn,
        winReason: `${nextTurn === "red" ? "Red" : "White"} has no legal moves left!`,
      };
    } else if (nextPosCount >= 3) {
      nextState = {
        ...nextState,
        phase: "finished",
        winner: "draw",
        winReason: "Draw by threefold repetition",
      };
    } else {
      const noCapLimit = state.ruleSet === "international" ? 50 : 80;
      if (nextNoCap >= noCapLimit) {
        nextState = {
          ...nextState,
          phase: "finished",
          winner: "draw",
          winReason: `Draw by ${noCapLimit / 2}-move rule without capture or man advance`,
        };
      }
    }
  }

  return {
    ok: true,
    state: nextState,
    captured: isCapture,
    promoted: promotedNow,
    chainContinues: false,
  };
}

export function applyUndoMove(
  state: CheckersGameState,
  pliesToUndo: 1 | 2 = 1,
  nowMs: number = Date.now(),
): { ok: true; state: CheckersGameState } | { ok: false; error: string } {
  if (state.isRanked) {
    return { ok: false, error: "Undo is only available in Casual matches" };
  }
  if (state.phase !== "playing") {
    return { ok: false, error: "Cannot undo after game finished" };
  }
  if (state.undoStack.length === 0) {
    return { ok: false, error: "No moves to undo" };
  }

  const targetIdx = Math.max(0, state.undoStack.length - pliesToUndo);
  const snap = state.undoStack[targetIdx]!;
  const trimmedStack = state.undoStack.slice(0, targetIdx);

  return {
    ok: true,
    state: {
      ...state,
      board: cloneBoard(snap.board),
      turn: snap.turn,
      mustContinueFrom: null,
      pendingCaptures: [],
      chainStart: null,
      redTimeMs: snap.redTimeMs,
      whiteTimeMs: snap.whiteTimeMs,
      lastMoveAtMs: nowMs,
      redCaptured: snap.redCaptured,
      whiteCaptured: snap.whiteCaptured,
      movesWithoutCaptureOrMan: snap.movesWithoutCaptureOrMan,
      moveLog: state.moveLog.slice(0, snap.moveLogLength),
      undoStack: trimmedStack,
      drawOfferBy: null,
      undoRequestBy: null,
      lastMove: null,
      seq: state.seq + 1,
    },
  };
}

// ── 3-Tier AI Bot Engine (Minimax + Alpha-Beta Pruning) ─────────────────────

function evaluateBoardFor(state: CheckersGameState, perspective: CheckersColor): number {
  if (state.phase === "finished") {
    if (state.winner === perspective) return 100_000;
    if (state.winner === "draw") return 0;
    return -100_000;
  }

  const { board, boardSize } = state;
  const centerLow = Math.floor(boardSize / 2) - 2;
  const centerHigh = Math.floor(boardSize / 2) + 1;
  let score = 0;

  for (let r = 0; r < boardSize; r++) {
    for (let c = 0; c < boardSize; c++) {
      const p = board[r]![c];
      if (!p) continue;
      const sign = p.color === perspective ? 1 : -1;
      let val = p.king ? (state.ruleSet === "international" ? 340 : 210) : 100;

      // Advancement bonus for men
      if (!p.king) {
        const progress = p.color === "red" ? boardSize - 1 - r : r;
        val += progress * 6;
      }

      // Back-row defense bonus (keeps opponent from crowning!)
      if (
        !p.king &&
        ((p.color === "red" && r === boardSize - 1) || (p.color === "white" && r === 0))
      ) {
        val += 14;
      }

      // Center control bonus
      if (r >= centerLow && r <= centerHigh && c >= centerLow && c <= centerHigh) {
        val += 12;
      }

      score += sign * val;
    }
  }

  return score;
}

function minimax(
  state: CheckersGameState,
  depth: number,
  alpha: number,
  beta: number,
  perspective: CheckersColor,
  nowMs: number,
): number {
  if (depth === 0 || state.phase === "finished") {
    return evaluateBoardFor(state, perspective);
  }

  const moves = getLegalStepMoves(state);
  if (moves.length === 0) {
    return evaluateBoardFor(state, perspective);
  }

  let a = alpha;
  let b = beta;
  const maximizing = state.turn === perspective;
  if (maximizing) {
    let best = Number.NEGATIVE_INFINITY;
    for (const move of moves) {
      const res = applyCheckersMove(state, move.from, move.to, nowMs);
      if (!res.ok) continue;
      // Don't decrement depth mid-capture chain so AI sees the complete multi-jump!
      const nextDepth = res.chainContinues ? depth : depth - 1;
      const val = minimax(res.state, nextDepth, a, b, perspective, nowMs);
      if (val > best) best = val;
      if (best > a) a = best;
      if (b <= a) break;
    }
    return best;
  }

  let best = Number.POSITIVE_INFINITY;
  for (const move of moves) {
    const res = applyCheckersMove(state, move.from, move.to, nowMs);
    if (!res.ok) continue;
    const nextDepth = res.chainContinues ? depth : depth - 1;
    const val = minimax(res.state, nextDepth, a, b, perspective, nowMs);
    if (val < best) best = val;
    if (best < b) b = best;
    if (b <= a) break;
  }
  return best;
}

export function chooseCheckersBotMove(
  state: CheckersGameState,
  difficulty: CheckersBotDifficulty,
  seed: number = Date.now(),
): CheckersStepMove | null {
  const moves = getLegalStepMoves(state);
  if (moves.length === 0) return null;
  if (moves.length === 1) return moves[0]!;

  if (difficulty === "easy") {
    // Easy bot plays mostly casually with a slight eye for promotions
    const promo = moves.find((m) => isPromotionRow(m.to.r, state.turn, state.boardSize));
    if (promo && seed % 3 !== 0) return promo;
    return moves[Math.abs(seed) % moves.length]!;
  }

  const searchDepth = difficulty === "hard" ? (state.boardSize === 10 ? 3 : 4) : 2;
  const perspective = state.turn;
  const nowMs = state.lastMoveAtMs + 500;

  let bestScore = Number.NEGATIVE_INFINITY;
  let bestMoves: CheckersStepMove[] = [];

  for (const move of moves) {
    const res = applyCheckersMove(state, move.from, move.to, nowMs);
    if (!res.ok) continue;
    const nextDepth = res.chainContinues ? searchDepth : searchDepth - 1;
    const val = minimax(
      res.state,
      nextDepth,
      Number.NEGATIVE_INFINITY,
      Number.POSITIVE_INFINITY,
      perspective,
      nowMs,
    );
    if (val > bestScore) {
      bestScore = val;
      bestMoves = [move];
    } else if (val === bestScore) {
      bestMoves.push(move);
    }
  }

  if (bestMoves.length === 0) return moves[0]!;
  return bestMoves[Math.abs(seed) % bestMoves.length]!;
}

// ── 6-Tier ELO Ranking System & Achievements ────────────────────────────────

export interface CheckersRankTier {
  readonly id: "bronze" | "silver" | "gold" | "platinum" | "diamond" | "master";
  readonly name: string;
  readonly icon: string;
  readonly minElo: number;
  readonly maxElo: number | null;
  readonly colorClass: string;
}

export const CHECKERS_RANK_TIERS: readonly CheckersRankTier[] = [
  {
    id: "bronze",
    name: "Bronze",
    icon: "🥉",
    minElo: 0,
    maxElo: 999,
    colorClass: "text-amber-600",
  },
  {
    id: "silver",
    name: "Silver",
    icon: "🥈",
    minElo: 1000,
    maxElo: 1199,
    colorClass: "text-slate-300",
  },
  {
    id: "gold",
    name: "Gold",
    icon: "🥇",
    minElo: 1200,
    maxElo: 1399,
    colorClass: "text-amber-300",
  },
  {
    id: "platinum",
    name: "Platinum",
    icon: "💎",
    minElo: 1400,
    maxElo: 1599,
    colorClass: "text-cyan-300",
  },
  {
    id: "diamond",
    name: "Diamond",
    icon: "💠",
    minElo: 1600,
    maxElo: 1799,
    colorClass: "text-sky-300",
  },
  {
    id: "master",
    name: "Master",
    icon: "👑",
    minElo: 1800,
    maxElo: null,
    colorClass: "text-yellow-300",
  },
];

export function getCheckersRank(elo: number): CheckersRankTier {
  for (let i = CHECKERS_RANK_TIERS.length - 1; i >= 0; i--) {
    if (elo >= CHECKERS_RANK_TIERS[i]!.minElo) {
      return CHECKERS_RANK_TIERS[i]!;
    }
  }
  return CHECKERS_RANK_TIERS[0]!;
}

export function calculateCheckersEloDelta(
  playerElo: number,
  opponentElo: number,
  score: 1 | 0.5 | 0,
): number {
  const expected = 1 / (1 + 10 ** ((opponentElo - playerElo) / 400));
  return Math.round(32 * (score - expected));
}

export interface CheckersAchievementDef {
  readonly id: string;
  readonly title: string;
  readonly description: string;
  readonly icon: string;
}

export const CHECKERS_ACHIEVEMENTS: readonly CheckersAchievementDef[] = [
  {
    id: "first_win",
    title: "First Victory",
    description: "Win your first Checkers match",
    icon: "🏆",
  },
  {
    id: "king_maker",
    title: "Crown the King",
    description: "Promote a piece to King and win the match",
    icon: "👑",
  },
  {
    id: "double_jump",
    title: "Chain Reaction",
    description: "Execute a multi-capture jump in a winning match",
    icon: "⚡",
  },
  {
    id: "international_ace",
    title: "Draughts Master",
    description: "Win a 10×10 International Draughts match",
    icon: "🌍",
  },
  {
    id: "blitz_champ",
    title: "Speed Tactician",
    description: "Win a timed Bullet or Blitz match",
    icon: "🔥",
  },
  {
    id: "streak_3",
    title: "Hot Streak",
    description: "Win 3 matches in a row",
    icon: "💫",
  },
  {
    id: "clean_sweep",
    title: "Commanding Victory",
    description: "Win a match with 6 or more pieces remaining",
    icon: "🛡️",
  },
  {
    id: "ranked_gold",
    title: "Gold Contender",
    description: "Reach Gold Rank (1200+ ELO) in Ranked play",
    icon: "🥇",
  },
  {
    id: "puzzle_solver",
    title: "Tactical Mind",
    description: "Solve a Checkers Puzzle or Daily Challenge",
    icon: "🧩",
  },
  {
    id: "tournament_victor",
    title: "Tournament Champion",
    description: "Win a Knockout Checkers Tournament",
    icon: "🏅",
  },
];

export function evaluateCheckersAchievements(params: {
  existing: readonly string[];
  won: boolean;
  ruleSet: CheckersRuleSet;
  timeControl: CheckersTimeControl;
  kingsCrowned: number;
  multiCaptures: number;
  piecesRemaining: number;
  winStreak: number;
  elo: number;
  solvedPuzzle?: boolean;
  wonTournament?: boolean;
}): string[] {
  const owned = new Set(params.existing);
  const unlocked: string[] = [];

  const grant = (id: string, cond: boolean) => {
    if (cond && !owned.has(id)) {
      owned.add(id);
      unlocked.push(id);
    }
  };

  grant("first_win", params.won);
  grant("king_maker", params.won && params.kingsCrowned >= 1);
  grant("double_jump", params.won && params.multiCaptures >= 1);
  grant("international_ace", params.won && params.ruleSet === "international");
  grant(
    "blitz_champ",
    params.won && (params.timeControl === "bullet" || params.timeControl === "blitz"),
  );
  grant("streak_3", params.winStreak >= 3);
  grant("clean_sweep", params.won && params.piecesRemaining >= 6);
  grant("ranked_gold", params.elo >= 1200 && params.won);
  grant("puzzle_solver", Boolean(params.solvedPuzzle));
  grant("tournament_victor", Boolean(params.wonTournament));

  return unlocked;
}
