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

export interface BackgammonReplayStep {
  readonly seq: number;
  readonly kind: "roll" | "move";
  readonly actor: BackgammonColor;
  readonly points: readonly number[];
  readonly bar: { readonly white: number; readonly black: number };
  readonly borneOff: { readonly white: number; readonly black: number };
  readonly turn: BackgammonColor;
  readonly phase: "rolling" | "moving" | "finished";
  readonly dice: readonly [number, number] | null;
  readonly remainingDice: readonly number[];
  readonly lastMove: BackgammonMove | null;
  readonly moveCount: number;
  readonly turnNotice: string | null;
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
  /**
   * Home-board point indices where the active player hit an opponent blot during this turn.
   * Under Georgian Backgammon rules, a checker that kills inside its own gate (home board)
   * cannot be moved further (or borne off) during the same turn!
   */
  readonly homeHitLockedPoints?: readonly number[];
  readonly stepSeq?: number;
  readonly recentSteps?: readonly BackgammonReplayStep[];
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

/** Returns true if `pointIndex` (0..23) is inside `color`'s own home board (gate). */
export function isInHomeBoard(pointIndex: number, color: BackgammonColor): boolean {
  return color === "white"
    ? pointIndex >= 0 && pointIndex <= 5
    : pointIndex >= 18 && pointIndex <= 23;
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
    homeHitLockedPoints: [],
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
  const lockedPoints = board.homeHitLockedPoints ?? [];

  for (let i = 0; i < 24; i++) {
    const count = ownCount(board.points, i, color);
    if (count <= 0) continue;
    // Georgian Backgammon rule: a checker that hit an opponent blot inside its own home board (gate)
    // cannot be moved away (nor borne off) during the same turn!
    if (lockedPoints.includes(i) && count <= 1) continue;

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

  const locked = board.homeHitLockedPoints ? [...board.homeHitLockedPoints] : [];
  if (didHit && typeof move.to === "number" && isInHomeBoard(move.to, color)) {
    if (!locked.includes(move.to)) {
      locked.push(move.to);
    }
  }

  return {
    ...board,
    points,
    bar,
    borneOff,
    remainingDice: remaining,
    lastMove: { ...move, hit: didHit },
    moveCount: board.moveCount + 1,
    homeHitLockedPoints: locked,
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

function appendReplayStep(
  prev: BackgammonBoardState,
  next: BackgammonBoardState,
  kind: "roll" | "move",
  actor: BackgammonColor,
): BackgammonBoardState {
  const seq = (prev.stepSeq ?? prev.moveCount) + 1;
  const step: BackgammonReplayStep = {
    seq,
    kind,
    actor,
    points: [...next.points],
    bar: { ...next.bar },
    borneOff: { ...next.borneOff },
    turn: next.turn,
    phase: next.phase,
    dice: next.dice ? [next.dice[0], next.dice[1]] : null,
    remainingDice: [...next.remainingDice],
    lastMove: next.lastMove ? { ...next.lastMove } : null,
    moveCount: next.moveCount,
    turnNotice: next.turnNotice,
  };
  const recent = [...(prev.recentSteps ?? []), step];
  return {
    ...next,
    stepSeq: seq,
    recentSteps: recent.length > 8 ? recent.slice(-8) : recent,
  };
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
    lastMove: null,
    homeHitLockedPoints: [],
    turnNotice: d1 === d2 ? `Doubles ${d1}–${d2}! Four moves!` : null,
  };

  const legal = getLegalMoves(rolled);
  if (legal.length === 0) {
    const nextTurn = opponentColor(board.turn);
    const passed: BackgammonBoardState = {
      ...rolled,
      turn: nextTurn,
      phase: "rolling",
      remainingDice: [],
      turnNotice: `${board.turn === "white" ? "White" : "Black"} rolled ${d1}–${d2} with no legal moves — turn passed!`,
    };
    return appendReplayStep(board, passed, "roll", board.turn);
  }

  return appendReplayStep(board, rolled, "roll", board.turn);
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
  const hitInsideHome =
    matched.hit === true && typeof matched.to === "number" && isInHomeBoard(matched.to, board.turn);

  // Victory check
  if (moved.borneOff[board.turn] >= TOTAL_CHECKERS) {
    const winType = determineWinType(moved, board.turn);
    return appendReplayStep(
      board,
      {
        ...moved,
        phase: "finished",
        remainingDice: [],
        homeHitLockedPoints: [],
        winner: board.turn,
        winType,
        turnNotice: `${board.turn === "white" ? "White" : "Black"} wins${winType !== "normal" ? ` (${winType.toUpperCase()})` : ""}!`,
      },
      "move",
      board.turn,
    );
  }

  // Turn completion check
  if (moved.remainingDice.length === 0) {
    return appendReplayStep(
      board,
      {
        ...moved,
        turn: opponentColor(board.turn),
        phase: "rolling",
        homeHitLockedPoints: [],
        turnNotice: matched.hit ? "Checker hit! Sent to the bar!" : null,
      },
      "move",
      board.turn,
    );
  }

  // Check if any remaining dice can legally be played
  const nextLegal = getLegalMoves(moved);
  if (nextLegal.length === 0) {
    return appendReplayStep(
      board,
      {
        ...moved,
        turn: opponentColor(board.turn),
        phase: "rolling",
        remainingDice: [],
        homeHitLockedPoints: [],
        turnNotice: hitInsideHome
          ? "Hit inside your gate (checker locked) — no other legal moves, turn passed"
          : "No legal moves left for remaining dice — turn passed",
      },
      "move",
      board.turn,
    );
  }

  return appendReplayStep(
    board,
    {
      ...moved,
      turnNotice: hitInsideHome
        ? "Hit inside your gate! That checker cannot move again this turn."
        : matched.hit
          ? "Hit! Opponent sent to the bar!"
          : null,
    },
    "move",
    board.turn,
  );
}

/**
 * Applies a single legal move during the active player's turn WITHOUT automatically
 * passing the turn to the opponent when remaining dice hit 0. This allows players
 * to inspect their final position and Undo any move(s) before confirming their turn.
 */
export function applyStagedBackgammonMove(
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
  const hitInsideHome =
    matched.hit === true && typeof matched.to === "number" && isInHomeBoard(matched.to, board.turn);

  // Victory immediately finishes the game
  if (moved.borneOff[board.turn] >= TOTAL_CHECKERS) {
    const winType = determineWinType(moved, board.turn);
    return appendReplayStep(
      board,
      {
        ...moved,
        phase: "finished",
        remainingDice: [],
        homeHitLockedPoints: [],
        winner: board.turn,
        winType,
        turnNotice: `${board.turn === "white" ? "White" : "Black"} wins${winType !== "normal" ? ` (${winType.toUpperCase()})` : ""}!`,
      },
      "move",
      board.turn,
    );
  }

  // Keep turn & phase="moving" even when all playable dice are spent so user can Undo or Confirm!
  const nextRemaining =
    moved.remainingDice.length > 0 && getLegalMoves(moved).length === 0 ? [] : moved.remainingDice;

  return appendReplayStep(
    board,
    {
      ...moved,
      remainingDice: nextRemaining,
      turnNotice: hitInsideHome
        ? "Hit inside your gate! That checker cannot move again this turn."
        : matched.hit
          ? "Hit! Opponent sent to the bar!"
          : null,
    },
    "move",
    board.turn,
  );
}

/** Returns true when the active player has used all playable dice (or won) and can confirm their turn. */
export function isBackgammonTurnComplete(board: BackgammonBoardState): boolean {
  if (board.phase === "finished") return true;
  if (board.phase !== "moving") return false;
  return board.remainingDice.length === 0 || getLegalMoves(board).length === 0;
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

// ============================================================================
// NPC BOT ENGINE (Beginner, Professional, Guru)
// ============================================================================

export type BackgammonBotProfile = "beginner" | "professional" | "guru";

export interface BackgammonBotProfileInfo {
  readonly id: BackgammonBotProfile;
  readonly icon: string;
  readonly defaultName: string;
  readonly tier: number;
}

export const BACKGAMMON_BOT_PROFILES: readonly BackgammonBotProfileInfo[] = [
  { id: "beginner", icon: "🐣", defaultName: "Beginner", tier: 1 },
  { id: "professional", icon: "💼", defaultName: "Professional", tier: 2 },
  { id: "guru", icon: "🧠", defaultName: "Guru", tier: 3 },
] as const;

export const BACKGAMMON_BOT_PROFILE_IDS: readonly BackgammonBotProfile[] =
  BACKGAMMON_BOT_PROFILES.map((p) => p.id);

export function pickRandomBackgammonBotProfile(
  rng: () => number = Math.random,
): BackgammonBotProfile {
  const idx = Math.floor(rng() * BACKGAMMON_BOT_PROFILE_IDS.length);
  return BACKGAMMON_BOT_PROFILE_IDS[idx] ?? "professional";
}

export function getBackgammonBotProfileInfo(
  profile: BackgammonBotProfile,
): BackgammonBotProfileInfo {
  return BACKGAMMON_BOT_PROFILES.find((p) => p.id === profile) ?? BACKGAMMON_BOT_PROFILES[1]!;
}

interface TurnOutcome {
  readonly moves: BackgammonMove[];
  readonly board: BackgammonBoardState;
}

function boardSignature(b: BackgammonBoardState): string {
  return `${b.points.join(",")}|${b.bar.white}:${b.bar.black}|${b.borneOff.white}:${b.borneOff.black}`;
}

/** Enumerates complete legal move sequences for the current rolled turn (deduplicated by final board). */
function enumerateTurnOutcomes(initial: BackgammonBoardState, maxNodes = 260): TurnOutcome[] {
  if (initial.phase !== "moving") return [];
  const startTurn = initial.turn;
  const terminalBySig = new Map<string, TurnOutcome>();
  const visitedIntermediate = new Set<string>();
  let visitedCount = 0;

  const dfs = (current: BackgammonBoardState, path: BackgammonMove[]) => {
    if (visitedCount >= maxNodes) return;
    visitedCount += 1;

    if (current.phase !== "moving" || current.turn !== startTurn) {
      const sig = boardSignature(current);
      if (!terminalBySig.has(sig)) {
        terminalBySig.set(sig, { moves: path, board: current });
      }
      return;
    }

    const legal = getLegalMoves(current);
    if (legal.length === 0) {
      const sig = boardSignature(current);
      if (!terminalBySig.has(sig)) {
        terminalBySig.set(sig, { moves: path, board: current });
      }
      return;
    }

    for (const move of legal) {
      if (visitedCount >= maxNodes) break;
      const next = applyBackgammonMove(current, move);
      const nextKey = `${boardSignature(next)}|${next.remainingDice.join(",")}|${(next.homeHitLockedPoints ?? []).join(",")}`;
      if (next.phase === "moving" && next.turn === startTurn) {
        if (visitedIntermediate.has(nextKey)) continue;
        visitedIntermediate.add(nextKey);
      }
      dfs(next, [...path, move]);
    }
  };

  dfs(initial, []);
  return Array.from(terminalBySig.values());
}

/** Checks if a blot at `idx` can be hit by any opposing checker (still behind it or on the bar). */
function countDirectShotsAt(
  board: BackgammonBoardState,
  idx: number,
  color: BackgammonColor,
): number {
  const opp = opponentColor(color);
  let shots = 0;

  // Opponent on bar can enter directly onto home board (white home 0..5 -> black enters 0..5; black home 18..23 -> white enters 18..23)
  if (board.bar[opp] > 0) {
    if (color === "white" && idx >= 0 && idx <= 5) shots += 2;
    if (color === "black" && idx >= 18 && idx <= 23) shots += 2;
  }

  // Opponent moves from lower->higher if opp === "black", higher->lower if opp === "white"
  for (let d = 1; d <= 6; d++) {
    const oppIdx = opp === "black" ? idx - d : idx + d;
    if (oppIdx >= 0 && oppIdx <= 23 && oppCount(board.points, oppIdx, color) > 0) {
      shots += 1;
    }
  }
  return shots;
}

function hasAnyContact(board: BackgammonBoardState): boolean {
  if (board.bar.white > 0 || board.bar.black > 0) return true;
  let maxWhite = -1;
  let minBlack = 24;
  for (let i = 0; i < 24; i++) {
    const v = board.points[i] ?? 0;
    if (v > 0 && i > maxWhite) maxWhite = i;
    if (v < 0 && i < minBlack) minBlack = i;
  }
  // White moves 23->0, Black moves 0->23. Contact exists while maxWhite > minBlack.
  return maxWhite > minBlack;
}

/** Evaluates a Backgammon board from `color`'s perspective (higher = stronger position). */
export function evaluateBackgammonBoard(
  board: BackgammonBoardState,
  color: BackgammonColor,
  profile: BackgammonBotProfile = "guru",
): number {
  const opp = opponentColor(color);

  // 1. Immediate win check
  if (board.borneOff[color] >= TOTAL_CHECKERS) {
    const wt = determineWinType(board, color);
    return 100_000 + (wt === "backgammon" ? 30_000 : wt === "gammon" ? 15_000 : 0);
  }

  const pips = computePipCounts(board);
  const myPips = pips[color];
  const oppPips = pips[opp];
  const contact = hasAnyContact(board);

  let score = (oppPips - myPips) * (contact ? 0.45 : 1.35);
  score += board.borneOff[color] * (contact ? 22 : 34);
  score -= board.bar[color] * 42;

  // Count made home points & evaluate structure
  let madeHomePoints = 0;
  let consecutiveRun = 0;
  let longestPrime = 0;

  for (let step = 0; step < 24; step++) {
    // Normalize index: 0 = own 1-point (deepest home), 5 = own 6-point, 23 = opponent's 1-point
    const idx = color === "white" ? step : 23 - step;
    const cnt = ownCount(board.points, idx, color);

    if (cnt >= 2) {
      consecutiveRun += 1;
      if (consecutiveRun > longestPrime) longestPrime = consecutiveRun;
      if (step <= 5) madeHomePoints += 1;

      if (contact) {
        // Golden points: 5-point (step 4), bar/7-point (step 6), 4-point (step 3), 6-point (step 5)
        if (step === 4) score += profile === "guru" ? 16 : 10;
        else if (step === 3 || step === 5) score += profile === "guru" ? 11 : 7;
        else if (step === 6) score += profile === "guru" ? 13 : 8;
        else if (step === 2 || step === 7) score += 7;
        else if (step >= 18 && step <= 21) {
          // Defensive anchor in opponent's home board!
          score += profile === "guru" ? 12 : 6;
        } else {
          score += 4;
        }
      }

      // Mild penalty for heavy over-stacking (> 5 checkers on one point)
      if (cnt > 5 && step > 0) {
        score -= (cnt - 5) * (profile === "guru" ? 4.5 : 2);
      }
    } else {
      consecutiveRun = 0;
      if (cnt === 1 && contact) {
        // Exposed blot penalty!
        const directShots = countDirectShotsAt(board, idx, color);
        if (profile === "guru") {
          const homeMult = step <= 5 ? 1.55 : step <= 11 ? 1.25 : 1.0;
          score -= (6 + directShots * 11.5) * homeMult;
        } else {
          score -= 10 + directShots * 6.5;
        }
      }
    }
  }

  // Opponent on bar is HUGE — exponentially better when we have a strong closed home board!
  if (board.bar[opp] > 0) {
    score += board.bar[opp] * (28 + madeHomePoints * (profile === "guru" ? 11 : 6));
  }

  // Prime bonus (4+ consecutive blocking points trap opponent checkers!)
  if (contact && longestPrime >= 4) {
    score += (longestPrime - 3) * (profile === "guru" ? 18 : 10);
  }

  return score;
}

/**
 * Selects a complete legal Backgammon turn (1 to 4 moves) for the active player.
 * - beginner: casual / occasionally random legal play
 * - professional: solid tactical evaluation with slight variance
 * - guru: full grandmaster equity search across all legal turn sequences
 */
export function chooseBackgammonBotTurn(
  board: BackgammonBoardState,
  profile: BackgammonBotProfile = "professional",
  rng: () => number = Math.random,
): BackgammonMove[] {
  if (board.phase !== "moving") return [];

  const outcomes = enumerateTurnOutcomes(board);
  if (outcomes.length === 0) return [];
  if (outcomes.length === 1) return outcomes[0]!.moves;

  const color = board.turn;

  if (profile === "beginner" && rng() < 0.45) {
    const pick = outcomes[Math.floor(rng() * outcomes.length)]!;
    return pick.moves;
  }

  let best = outcomes[0]!;
  let bestScore = Number.NEGATIVE_INFINITY;

  for (const out of outcomes) {
    const baseScore = evaluateBackgammonBoard(out.board, color, profile);
    const noise =
      profile === "beginner"
        ? (rng() - 0.5) * 40
        : profile === "professional"
          ? (rng() - 0.5) * 6
          : 0;
    const total = baseScore + noise;
    if (total > bestScore) {
      bestScore = total;
      best = out;
    }
  }

  return best.moves;
}
