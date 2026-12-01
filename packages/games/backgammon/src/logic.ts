export type BackgammonColor = "white" | "black";

export type BackgammonPointFrom = number | "bar";
export type BackgammonPointTo = number | "off";

export type BackgammonWinType = "normal" | "gammon" | "backgammon" | "forfeit";

export interface BackgammonMove {
  readonly from: BackgammonPointFrom;
  readonly to: BackgammonPointTo;
  readonly die: number;
  readonly hit?: boolean;
}

export interface BackgammonBoardState {
  /**
   * 24 points (index 0 = Point 1, index 23 = Point 24).
   * Positive = White checkers (moves 23 -> 0, home board 0..5).
   * Negative = Black checkers (moves 0 -> 23, home board 18..23).
   */
  readonly points: readonly number[];
  readonly bar: { readonly white: number; readonly black: number };
  readonly borneOff: { readonly white: number; readonly black: number };
  readonly turn: BackgammonColor;
  readonly phase: "rolling" | "moving" | "finished";
  readonly dice: readonly [number, number] | null;
  readonly remainingDice: readonly number[];
  readonly winner: BackgammonColor | null;
  readonly winType: BackgammonWinType | null;
  readonly lastMove: BackgammonMove | null;
  readonly moveCount: number;
  readonly turnNotice: string | null;
}

export interface PipCounts {
  readonly white: number;
  readonly black: number;
}

export const TOTAL_CHECKERS = 15;
export const DEFAULT_BACKGAMMON_WAGER = 5_000; // $50.00 in minor units

export function opponentColor(color: BackgammonColor): BackgammonColor {
  return color === "white" ? "black" : "white";
}

/** Standard starting 24-point Backgammon position */
export function createStandardPoints(): number[] {
  const pts = new Array<number>(24).fill(0);
  // White (positive, moves 23 -> 0, home 0..5)
  pts[23] = 2; // Point 24
  pts[12] = 5; // Point 13
  pts[7] = 3; // Point 8
  pts[5] = 5; // Point 6

  // Black (negative, moves 0 -> 23, home 18..23)
  pts[0] = -2; // Point 1
  pts[11] = -5; // Point 12
  pts[16] = -3; // Point 17
  pts[18] = -5; // Point 19
  return pts;
}

export function createInitialBoard(
  startingPlayer: BackgammonColor,
  openingDice: readonly [number, number],
): BackgammonBoardState {
  const [d1, d2] = openingDice;
  const remaining = d1 === d2 ? [d1, d1, d1, d1] : [d1, d2];
  return {
    points: createStandardPoints(),
    bar: { white: 0, black: 0 },
    borneOff: { white: 0, black: 0 },
    turn: startingPlayer,
    phase: "moving",
    dice: [d1, d2],
    remainingDice: remaining,
    winner: null,
    winType: null,
    lastMove: null,
    moveCount: 0,
    turnNotice: `${startingPlayer === "white" ? "White" : "Black"} won the opening roll (${d1}–${d2})!`,
  };
}

function ownCount(points: readonly number[], index: number, color: BackgammonColor): number {
  const v = points[index] ?? 0;
  return color === "white" ? (v > 0 ? v : 0) : v < 0 ? -v : 0;
}

function oppCount(points: readonly number[], index: number, color: BackgammonColor): number {
  const v = points[index] ?? 0;
  return color === "white" ? (v < 0 ? -v : 0) : v > 0 ? v : 0;
}

export function canBearOff(board: BackgammonBoardState, color: BackgammonColor): boolean {
  if (board.bar[color] > 0) return false;
  if (color === "white") {
    // All remaining white checkers must be in indices 0..5
    for (let i = 6; i < 24; i++) {
      if ((board.points[i] ?? 0) > 0) return false;
    }
    return true;
  }
  // Black home board is indices 18..23
  for (let i = 0; i < 18; i++) {
    if ((board.points[i] ?? 0) < 0) return false;
  }
  return true;
}

function hasCheckerFurtherFromBearOff(
  points: readonly number[],
  fromIndex: number,
  color: BackgammonColor,
): boolean {
  if (color === "white") {
    for (let i = fromIndex + 1; i <= 5; i++) {
      if ((points[i] ?? 0) > 0) return true;
    }
    return false;
  }
  for (let i = 18; i < fromIndex; i++) {
    if ((points[i] ?? 0) < 0) return true;
  }
  return false;
}

/** Generate all valid single-die moves for `color` using `die` */
export function getSingleDieMoves(
  board: BackgammonBoardState,
  color: BackgammonColor,
  die: number,
): BackgammonMove[] {
  const moves: BackgammonMove[] = [];

  // Rule 1: If any checker is on the bar, MUST re-enter before moving any other checker
  if (board.bar[color] > 0) {
    const entryIndex = color === "white" ? 24 - die : die - 1;
    const opp = oppCount(board.points, entryIndex, color);
    if (opp <= 1) {
      moves.push({ from: "bar", to: entryIndex, die, hit: opp === 1 });
    }
    return moves;
  }

  const bearingOffAllowed = canBearOff(board, color);
  const dir = color === "white" ? -1 : 1;

  for (let i = 0; i < 24; i++) {
    if (ownCount(board.points, i, color) <= 0) continue;

    const target = i + dir * die;
    if (target >= 0 && target <= 23) {
      const opp = oppCount(board.points, target, color);
      if (opp <= 1) {
        moves.push({ from: i, to: target, die, hit: opp === 1 });
      }
    } else if (bearingOffAllowed) {
      // Exact bear-off: white target === -1, black target === 24
      const isExact = color === "white" ? target === -1 : target === 24;
      if (isExact || !hasCheckerFurtherFromBearOff(board.points, i, color)) {
        moves.push({ from: i, to: "off", die, hit: false });
      }
    }
  }

  return moves;
}

function applyMoveRaw(board: BackgammonBoardState, move: BackgammonMove): BackgammonBoardState {
  const color = board.turn;
  const opp = opponentColor(color);
  const sign = color === "white" ? 1 : -1;
  const points = [...board.points];
  const bar = { ...board.bar };
  const borneOff = { ...board.borneOff };

  if (move.from === "bar") {
    bar[color] -= 1;
  } else {
    points[move.from] = (points[move.from] ?? 0) - sign;
  }

  let didHit = false;
  if (move.to === "off") {
    borneOff[color] += 1;
  } else {
    const targetOpp = oppCount(points, move.to, color);
    if (targetOpp === 1) {
      points[move.to] = sign;
      bar[opp] += 1;
      didHit = true;
    } else {
      points[move.to] = (points[move.to] ?? 0) + sign;
    }
  }

  const remaining = [...board.remainingDice];
  const dieIdx = remaining.indexOf(move.die);
  if (dieIdx !== -1) {
    remaining.splice(dieIdx, 1);
  }

  return {
    ...board,
    points,
    bar,
    borneOff,
    remainingDice: remaining,
    lastMove: { ...move, hit: didHit },
    moveCount: board.moveCount + 1,
  };
}

function maxUsableDice(board: BackgammonBoardState, remaining: readonly number[]): number {
  if (remaining.length === 0 || board.borneOff[board.turn] >= TOTAL_CHECKERS) {
    return 0;
  }

  const uniqueDice = Array.from(new Set(remaining));
  let best = 0;

  for (const die of uniqueDice) {
    const moves = getSingleDieMoves(board, board.turn, die);
    if (moves.length === 0) continue;

    // If only 1 die left, we immediately know 1 die is usable
    if (remaining.length === 1) return 1;

    for (const move of moves) {
      const next = applyMoveRaw(board, move);
      if (next.borneOff[board.turn] >= TOTAL_CHECKERS) {
        return remaining.length;
      }
      const depth = 1 + maxUsableDice(next, next.remainingDice);
      if (depth > best) {
        best = depth;
        if (best === remaining.length) return best;
      }
    }
  }

  return best;
}

/**
 * Returns all legal next moves for the current player, enforcing international
 * Backgammon rules:
 * 1. Must use the maximum possible number of dice.
 * 2. If only 1 of 2 unequal dice can be played, must play the higher die.
 */
export function getLegalMoves(board: BackgammonBoardState): BackgammonMove[] {
  if (board.phase !== "moving" || board.remainingDice.length === 0) {
    return [];
  }

  const uniqueDice = Array.from(new Set(board.remainingDice));
  const candidates: { move: BackgammonMove; maxDepth: number }[] = [];
  let globalMax = 0;

  for (const die of uniqueDice) {
    const moves = getSingleDieMoves(board, board.turn, die);
    for (const move of moves) {
      const next = applyMoveRaw(board, move);
      const depth =
        next.borneOff[board.turn] >= TOTAL_CHECKERS
          ? board.remainingDice.length
          : 1 + maxUsableDice(next, next.remainingDice);
      if (depth > globalMax) globalMax = depth;
      candidates.push({ move, maxDepth: depth });
    }
  }

  if (globalMax === 0) return [];

  let filtered = candidates.filter((c) => c.maxDepth === globalMax).map((c) => c.move);

  // Rule: When 2 distinct dice remain and only 1 die can be played, MUST use the higher die
  if (globalMax === 1 && uniqueDice.length === 2) {
    const higherDie = Math.max(uniqueDice[0]!, uniqueDice[1]!);
    const higherMoves = filtered.filter((m) => m.die === higherDie);
    if (higherMoves.length > 0) {
      filtered = higherMoves;
    }
  }

  // Deduplicate identical (from, to, die) tuples
  const seen = new Set<string>();
  const result: BackgammonMove[] = [];
  for (const m of filtered) {
    const key = `${m.from}->${m.to}:${m.die}`;
    if (!seen.has(key)) {
      seen.add(key);
      result.push(m);
    }
  }
  return result;
}

export function determineWinType(
  board: BackgammonBoardState,
  winner: BackgammonColor,
): BackgammonWinType {
  const loser = opponentColor(winner);
  if (board.borneOff[loser] > 0) {
    return "normal";
  }
  // Loser has 0 borne off: Backgammon if loser still has a checker on bar or in winner's home board
  if (board.bar[loser] > 0) {
    return "backgammon";
  }
  if (winner === "white") {
    for (let i = 0; i <= 5; i++) {
      if ((board.points[i] ?? 0) < 0) return "backgammon";
    }
  } else {
    for (let i = 18; i <= 23; i++) {
      if ((board.points[i] ?? 0) > 0) return "backgammon";
    }
  }
  return "gammon";
}

export function rollTurnDice(
  board: BackgammonBoardState,
  dice: readonly [number, number],
): BackgammonBoardState {
  if (board.phase !== "rolling") {
    throw new Error("Dice can only be rolled during the rolling phase");
  }
  const [d1, d2] = dice;
  if (!Number.isInteger(d1) || !Number.isInteger(d2) || d1 < 1 || d1 > 6 || d2 < 1 || d2 > 6) {
    throw new Error("Dice values must be integers between 1 and 6");
  }

  const remaining = d1 === d2 ? [d1, d1, d1, d1] : [d1, d2];
  const rolled: BackgammonBoardState = {
    ...board,
    phase: "moving",
    dice: [d1, d2],
    remainingDice: remaining,
    turnNotice: d1 === d2 ? `Doubles ${d1}–${d2}! Four moves!` : null,
  };

  const legal = getLegalMoves(rolled);
  if (legal.length === 0) {
    const nextTurn = opponentColor(board.turn);
    return {
      ...rolled,
      turn: nextTurn,
      phase: "rolling",
      remainingDice: [],
      turnNotice: `${board.turn === "white" ? "White" : "Black"} rolled ${d1}–${d2} with no legal moves — turn passed!`,
    };
  }

  return rolled;
}

export function applyBackgammonMove(
  board: BackgammonBoardState,
  requested: Pick<BackgammonMove, "from" | "to" | "die">,
): BackgammonBoardState {
  if (board.phase !== "moving") {
    throw new Error("Cannot move checkers outside the moving phase");
  }

  const legal = getLegalMoves(board);
  const matched = legal.find(
    (m) => m.from === requested.from && m.to === requested.to && m.die === requested.die,
  );
  if (!matched) {
    throw new Error("Illegal Backgammon move");
  }

  const moved = applyMoveRaw(board, matched);

  // Victory check
  if (moved.borneOff[board.turn] >= TOTAL_CHECKERS) {
    const winType = determineWinType(moved, board.turn);
    return {
      ...moved,
      phase: "finished",
      remainingDice: [],
      winner: board.turn,
      winType,
      turnNotice: `${board.turn === "white" ? "White" : "Black"} wins${winType !== "normal" ? ` (${winType.toUpperCase()})` : ""}!`,
    };
  }

  // Turn completion check
  if (moved.remainingDice.length === 0) {
    return {
      ...moved,
      turn: opponentColor(board.turn),
      phase: "rolling",
      turnNotice: matched.hit ? "Checker hit! Sent to the bar!" : null,
    };
  }

  // Check if any remaining dice can legally be played
  const nextLegal = getLegalMoves(moved);
  if (nextLegal.length === 0) {
    return {
      ...moved,
      turn: opponentColor(board.turn),
      phase: "rolling",
      remainingDice: [],
      turnNotice: "No legal moves left for remaining dice — turn passed",
    };
  }

  return {
    ...moved,
    turnNotice: matched.hit ? "Hit! Opponent sent to the bar!" : null,
  };
}

export function computePipCounts(board: BackgammonBoardState): PipCounts {
  let white = board.bar.white * 25;
  let black = board.bar.black * 25;
  for (let i = 0; i < 24; i++) {
    const v = board.points[i] ?? 0;
    if (v > 0) {
      white += v * (i + 1);
    } else if (v < 0) {
      black += -v * (24 - i);
    }
  }
  return { white, black };
}

/** Standard K=32 ELO update for 1v1 Backgammon matches */
export function calculateEloUpdate(
  winnerElo: number,
  loserElo: number,
  kFactor = 32,
): { winnerNextElo: number; loserNextElo: number; delta: number } {
  const expectedWinner = 1 / (1 + 10 ** ((loserElo - winnerElo) / 400));
  const delta = Math.max(1, Math.round(kFactor * (1 - expectedWinner)));
  return {
    winnerNextElo: winnerElo + delta,
    loserNextElo: Math.max(100, loserElo - delta),
    delta,
  };
}
