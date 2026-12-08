import {
  type CheckersColor,
  type CheckersGameState,
  type CheckersPiece,
  type CheckersRuleSet,
  type Coord,
  hashPosition,
} from "./logic.js";

export interface CheckersPuzzle {
  readonly id: string;
  readonly title: string;
  readonly difficulty: "easy" | "medium" | "hard";
  readonly ruleSet: CheckersRuleSet;
  readonly boardSize: 8 | 10;
  readonly description: string;
  readonly hint: string;
  readonly playerColor: CheckersColor;
  readonly pieces: readonly {
    readonly r: number;
    readonly c: number;
    readonly color: CheckersColor;
    readonly king?: boolean;
  }[];
  /** Exact sequence of winning step-moves (from -> to) for the player */
  readonly solution: readonly { readonly from: Coord; readonly to: Coord }[];
  /** Optional forced opponent replies between player turns */
  readonly replies?: readonly { readonly from: Coord; readonly to: Coord }[];
}

export const CHECKERS_PUZZLES: readonly CheckersPuzzle[] = [
  {
    id: "puz-double-sweep",
    title: "Double Jump Sweep",
    difficulty: "easy",
    ruleSet: "american",
    boardSize: 8,
    description: "Red to move: clear BOTH White pieces in one unstoppable double jump!",
    hint: "Start with your Red piece at bottom-left and jump diagonally up-right twice.",
    playerColor: "red",
    pieces: [
      { r: 5, c: 2, color: "red" },
      { r: 4, c: 3, color: "white" },
      { r: 2, c: 5, color: "white" },
    ],
    solution: [
      { from: { r: 5, c: 2 }, to: { r: 3, c: 4 } },
      { from: { r: 3, c: 4 }, to: { r: 1, c: 6 } },
    ],
  },
  {
    id: "puz-king-crown-combo",
    title: "Triple Jump to Crown",
    difficulty: "easy",
    ruleSet: "american",
    boardSize: 8,
    description: "Red to move: wipe out all 3 White defenders and crown a King on the back rank!",
    hint: "Chain three consecutive jumps starting from the Red man on row 7.",
    playerColor: "red",
    pieces: [
      { r: 6, c: 1, color: "red" },
      { r: 5, c: 2, color: "white" },
      { r: 3, c: 4, color: "white" },
      { r: 1, c: 4, color: "white" },
    ],
    solution: [
      { from: { r: 6, c: 1 }, to: { r: 4, c: 3 } },
      { from: { r: 4, c: 3 }, to: { r: 2, c: 5 } },
      { from: { r: 2, c: 5 }, to: { r: 0, c: 3 } },
    ],
  },
  {
    id: "puz-king-ambush",
    title: "Royal Backstab",
    difficulty: "medium",
    ruleSet: "american",
    boardSize: 8,
    description: "Use your Red King's backward capture to sweep the two trapped White men!",
    hint: "Jump backward down-right first, then jump down-left to finish White off.",
    playerColor: "red",
    pieces: [
      { r: 1, c: 2, color: "red", king: true },
      { r: 2, c: 3, color: "white" },
      { r: 4, c: 3, color: "white" },
    ],
    solution: [
      { from: { r: 1, c: 2 }, to: { r: 3, c: 4 } },
      { from: { r: 3, c: 4 }, to: { r: 5, c: 2 } },
    ],
  },
  {
    id: "puz-sacrifice-shot",
    title: "Two-for-One Sacrifice",
    difficulty: "medium",
    ruleSet: "american",
    boardSize: 8,
    description: "Sacrifice one Red man to force White into a devastating double jump!",
    hint: "Push Red (4,3) to (3,4) — White (2,5) is forced to jump, opening a winning double jump for Red (5,2)!",
    playerColor: "red",
    pieces: [
      { r: 4, c: 3, color: "red" },
      { r: 5, c: 2, color: "red" },
      { r: 6, c: 1, color: "red" },
      { r: 4, c: 5, color: "red" },
      { r: 2, c: 3, color: "white" },
      { r: 2, c: 5, color: "white" },
    ],
    solution: [
      { from: { r: 4, c: 3 }, to: { r: 3, c: 4 } },
      { from: { r: 5, c: 2 }, to: { r: 3, c: 4 } },
      { from: { r: 3, c: 4 }, to: { r: 1, c: 2 } },
    ],
    replies: [{ from: { r: 2, c: 5 }, to: { r: 4, c: 3 } }],
  },
  {
    id: "puz-flying-king",
    title: "Flying King Strike (10×10)",
    difficulty: "hard",
    ruleSet: "international",
    boardSize: 10,
    description:
      "International Draughts: soar across the long diagonal with your Flying King to take both pieces!",
    hint: "Fly up-right over the first White piece, land at (3,6), then swing up-left over the second!",
    playerColor: "red",
    pieces: [
      { r: 8, c: 1, color: "red", king: true },
      { r: 5, c: 4, color: "white" },
      { r: 2, c: 5, color: "white" },
    ],
    solution: [
      { from: { r: 8, c: 1 }, to: { r: 3, c: 6 } },
      { from: { r: 3, c: 6 }, to: { r: 1, c: 4 } },
    ],
  },
  {
    id: "puz-intl-backward-man",
    title: "International Backward Whip",
    difficulty: "hard",
    ruleSet: "international",
    boardSize: 10,
    description:
      "Remember International rules: normal men can capture BACKWARD too! Take all 3 pieces!",
    hint: "Jump forward up-right first, then whip backward down-right, then backward down-left!",
    playerColor: "red",
    pieces: [
      { r: 5, c: 2, color: "red" },
      { r: 4, c: 3, color: "white" },
      { r: 4, c: 5, color: "white" },
      { r: 6, c: 5, color: "white" },
    ],
    solution: [
      { from: { r: 5, c: 2 }, to: { r: 3, c: 4 } },
      { from: { r: 3, c: 4 }, to: { r: 5, c: 6 } },
      { from: { r: 5, c: 6 }, to: { r: 7, c: 4 } },
    ],
  },
];

export function buildPuzzleState(puzzle: CheckersPuzzle): CheckersGameState {
  const board: (CheckersPiece | null)[][] = Array.from({ length: puzzle.boardSize }, () =>
    Array.from({ length: puzzle.boardSize }, () => null),
  );
  for (const p of puzzle.pieces) {
    board[p.r]![p.c] = { color: p.color, king: Boolean(p.king) };
  }
  const initialHash = hashPosition(board, puzzle.playerColor);
  return {
    ruleSet: puzzle.ruleSet,
    boardSize: puzzle.boardSize,
    timeControl: "unlimited",
    initialTimeMs: 0,
    isRanked: false,
    board,
    turn: puzzle.playerColor,
    phase: "playing",
    mustContinueFrom: null,
    pendingCaptures: [],
    chainStart: null,
    redTimeMs: 0,
    whiteTimeMs: 0,
    lastMoveAtMs: Date.now(),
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

export function getDailyCheckersPuzzle(dateKey: string): CheckersPuzzle {
  let hash = 2166136261;
  for (let i = 0; i < dateKey.length; i++) {
    hash ^= dateKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return CHECKERS_PUZZLES[(hash >>> 0) % CHECKERS_PUZZLES.length]!;
}
