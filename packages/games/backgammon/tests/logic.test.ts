import { describe, expect, it } from "vitest";
import {
  type BackgammonBoardState,
  applyBackgammonMove,
  calculateEloUpdate,
  canBearOff,
  computePipCounts,
  createInitialBoard,
  createStandardPoints,
  getLegalMoves,
  rollTurnDice,
} from "../src/logic.js";

describe("Backgammon PvP Engine & Official International Rules", () => {
  it("sets up 15 white and 15 black checkers with 167 starting pip count each", () => {
    const board = createInitialBoard("white", [5, 2]);
    const whiteTotal = board.points.reduce((s, v) => s + (v > 0 ? v : 0), 0);
    const blackTotal = board.points.reduce((s, v) => s + (v < 0 ? -v : 0), 0);
    expect(whiteTotal).toBe(15);
    expect(blackTotal).toBe(15);
    expect(computePipCounts(board)).toEqual({ white: 167, black: 167 });
    expect(canBearOff(board, "white")).toBe(false);
    expect(canBearOff(board, "black")).toBe(false);
  });

  it("enforces bar re-entry before any other checker can move and handles blot hitting", () => {
    const points = createStandardPoints();
    // Place a single black blot on Point 22 (index 21) and block Point 20 (index 19) with 2 black checkers
    points[21] = -1;
    points[19] = -2;
    const board: BackgammonBoardState = {
      points,
      bar: { white: 1, black: 0 },
      borneOff: { white: 0, black: 0 },
      turn: "white",
      phase: "moving",
      dice: [3, 5],
      remainingDice: [3, 5],
      winner: null,
      winType: null,
      lastMove: null,
      moveCount: 0,
      turnNotice: null,
    };

    // White enters at 24 - die: die 3 -> index 21 (blot! legal), die 5 -> index 19 (blocked by 2 black!)
    const legal = getLegalMoves(board);
    expect(legal.every((m) => m.from === "bar")).toBe(true);
    expect(legal).toEqual([{ from: "bar", to: 21, die: 3, hit: true }]);

    const afterHit = applyBackgammonMove(board, legal[0]!);
    expect(afterHit.bar.white).toBe(0);
    expect(afterHit.bar.black).toBe(1);
    expect(afterHit.points[21]).toBe(1);
    expect(afterHit.remainingDice).toEqual([5]);
  });

  it("enforces mandatory higher-die rule when only one of two unequal dice can be played", () => {
    const pts = new Array<number>(24).fill(0);
    pts[10] = 1; // Single white checker on index 10
    pts[2] = -2; // Block index 2 (10 - 3 - 5 = 2!)
    // Die 5 -> index 5 (open), then die 3 -> index 2 (blocked!)
    // Die 3 -> index 7 (open), then die 5 -> index 2 (blocked!)
    // So ONLY 1 die is playable: official rule mandates playing the HIGHER die (5)!
    const board: BackgammonBoardState = {
      points: pts,
      bar: { white: 0, black: 0 },
      borneOff: { white: 14, black: 13 },
      turn: "white",
      phase: "moving",
      dice: [3, 5],
      remainingDice: [3, 5],
      winner: null,
      winType: null,
      lastMove: null,
      moveCount: 0,
      turnNotice: null,
    };

    const legal = getLegalMoves(board);
    expect(legal).toEqual([{ from: 10, to: 5, die: 5, hit: false }]);
  });

  it("handles exact & overshoot bear-off and detects victory + gammon", () => {
    const pts = new Array<number>(24).fill(0);
    pts[2] = 1; // White's last checker on Point 3 (index 2)
    pts[12] = -15; // Black has borne off 0 (all outside white's home board -> Gammon!)

    const board: BackgammonBoardState = {
      points: pts,
      bar: { white: 0, black: 0 },
      borneOff: { white: 14, black: 0 },
      turn: "white",
      phase: "moving",
      dice: [6, 1],
      remainingDice: [6, 1],
      winner: null,
      winType: null,
      lastMove: null,
      moveCount: 10,
      turnNotice: null,
    };

    expect(canBearOff(board, "white")).toBe(true);
    const legal = getLegalMoves(board);
    // Overshoot die 6 bears off from index 2 directly and wins!
    const winMove = legal.find((m) => m.to === "off" && m.die === 6);
    expect(winMove).toBeDefined();

    const finished = applyBackgammonMove(board, winMove!);
    expect(finished.phase).toBe("finished");
    expect(finished.winner).toBe("white");
    expect(finished.winType).toBe("gammon");
    expect(finished.borneOff.white).toBe(15);
  });

  it("grants 4 moves on doubles and auto-passes when completely blocked", () => {
    const pts = createStandardPoints();
    // Block all 6 white entry points (indices 18..23) with 2 black checkers each
    for (let i = 18; i <= 23; i++) {
      pts[i] = -2;
    }
    const blocked: BackgammonBoardState = {
      points: pts,
      bar: { white: 1, black: 0 },
      borneOff: { white: 0, black: 0 },
      turn: "white",
      phase: "rolling",
      dice: null,
      remainingDice: [],
      winner: null,
      winType: null,
      lastMove: null,
      moveCount: 0,
      turnNotice: null,
    };

    const afterBlockedRoll = rollTurnDice(blocked, [4, 4]);
    expect(afterBlockedRoll.turn).toBe("black");
    expect(afterBlockedRoll.phase).toBe("rolling");
    expect(afterBlockedRoll.turnNotice).toContain("turn passed");

    // Normal doubles grant 4 remaining dice
    const open = createInitialBoard("black", [3, 3]);
    expect(open.remainingDice).toEqual([3, 3, 3, 3]);
  });

  it("calculates symmetric K=32 ELO updates", () => {
    const even = calculateEloUpdate(1200, 1200);
    expect(even.delta).toBe(16);
    expect(even.winnerNextElo).toBe(1216);
    expect(even.loserNextElo).toBe(1184);

    const upset = calculateEloUpdate(1000, 1400);
    expect(upset.delta).toBeGreaterThan(25);
  });
});
