import { describe, expect, it } from "vitest";
import {
  BACKGAMMON_BOT_PROFILE_IDS,
  type BackgammonBoardState,
  type BackgammonBotProfile,
  applyBackgammonMove,
  applyStagedBackgammonMove,
  calculateEloUpdate,
  canBearOff,
  chooseBackgammonBotTurn,
  computePipCounts,
  createInitialBoard,
  createStandardPoints,
  getLegalMoves,
  isBackgammonTurnComplete,
  isInHomeBoard,
  pickRandomBackgammonBotProfile,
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

  it("Guru NPC makes the classic Golden 5-Point on an opening 3-1 roll", () => {
    expect(BACKGAMMON_BOT_PROFILE_IDS).toEqual(["beginner", "professional", "guru"]);
    expect(BACKGAMMON_BOT_PROFILE_IDS).toContain(pickRandomBackgammonBotProfile(() => 0.7));

    // Classic Backgammon opening 3-1 for Black (moves 0->23, home 18..23):
    // Golden 5-point for Black is index 19 (16+3=19 and 18+1=19)!
    const opening = createInitialBoard("black", [3, 1]);
    const moves = chooseBackgammonBotTurn(opening, "guru");
    expect(moves).toHaveLength(2);
    let after = opening;
    for (const m of moves) {
      after = applyBackgammonMove(after, m);
    }
    // Black made its Golden 5-point (index 19 has 2 black checkers -> -2)!
    expect(after.points[19]).toBe(-2);
    expect(after.turn).toBe("white");
  });

  it("runs Beginner, Professional, and Guru Backgammon NPCs cleanly to completion", () => {
    const matchups: Array<[BackgammonBotProfile, BackgammonBotProfile]> = [
      ["beginner", "professional"],
      ["professional", "guru"],
    ];

    for (let idx = 0; idx < matchups.length; idx++) {
      const [wProf, bProf] = matchups[idx]!;
      let seed = 8801 + idx * 1009;
      const rng = () => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };
      const rollDie = () => Math.floor(rng() * 6) + 1;

      let board = createInitialBoard("white", [6, 3]);
      let turns = 0;
      while (board.phase !== "finished" && turns < 350) {
        turns++;
        if (board.phase === "rolling") {
          board = rollTurnDice(board, [rollDie(), rollDie()]);
          continue;
        }
        const prof = board.turn === "white" ? wProf : bProf;
        const turnMoves = chooseBackgammonBotTurn(board, prof, rng);
        expect(turnMoves.length).toBeGreaterThan(0);
        for (const m of turnMoves) {
          board = applyBackgammonMove(board, m);
        }
      }
      expect(board.phase).toBe("finished");
      expect(board.winner).not.toBeNull();
    }
  });

  it("supports staged turn moves without premature turn flip so players can undo any move before confirming", () => {
    const start = createInitialBoard("white", [6, 1]);
    expect(isBackgammonTurnComplete(start)).toBe(false);

    const legal1 = getLegalMoves(start);
    const move1 = legal1.find((m) => m.die === 6)!;
    expect(move1).toBeDefined();

    const staged1 = applyStagedBackgammonMove(start, move1);
    expect(staged1.turn).toBe("white");
    expect(staged1.phase).toBe("moving");
    expect(staged1.remainingDice).toEqual([1]);
    expect(isBackgammonTurnComplete(staged1)).toBe(false);

    const legal2 = getLegalMoves(staged1);
    const move2 = legal2[0]!;
    const staged2 = applyStagedBackgammonMove(staged1, move2);
    // Still White's turn in "moving" phase with 0 remaining dice -> ready to Undo or Confirm!
    expect(staged2.turn).toBe("white");
    expect(staged2.phase).toBe("moving");
    expect(staged2.remainingDice).toEqual([]);
    expect(isBackgammonTurnComplete(staged2)).toBe(true);

    // Committing the same move sequence via applyBackgammonMove matches board points exactly and flips turn
    const committed = applyBackgammonMove(applyBackgammonMove(start, move1), move2);
    expect(committed.points).toEqual(staged2.points);
    expect(committed.bar).toEqual(staged2.bar);
    expect(committed.borneOff).toEqual(staged2.borneOff);
    expect(committed.turn).toBe("black");
    expect(committed.phase).toBe("rolling");
  });

  it("blocks moving the same checker after hitting an opponent inside your own gate (White & Black home board)", () => {
    expect(isInHomeBoard(0, "white")).toBe(true);
    expect(isInHomeBoard(5, "white")).toBe(true);
    expect(isInHomeBoard(6, "white")).toBe(false);
    expect(isInHomeBoard(18, "black")).toBe(true);
    expect(isInHomeBoard(23, "black")).toBe(true);
    expect(isInHomeBoard(17, "black")).toBe(false);

    // 1. White hits Black blot on index 3 (inside White home board 0..5) with die 2 (5 -> 3),
    // and still has die 3 left + another checker on index 8 that can play die 3!
    const wPts = new Array<number>(24).fill(0);
    wPts[5] = 1; // White checker at index 5
    wPts[8] = 1; // Another White checker at index 8
    wPts[3] = -1; // Black blot inside White's gate!
    wPts[12] = -14;
    const whiteBoard: BackgammonBoardState = {
      points: wPts,
      bar: { white: 0, black: 0 },
      borneOff: { white: 13, black: 0 },
      turn: "white",
      phase: "moving",
      dice: [2, 3],
      remainingDice: [2, 3],
      winner: null,
      winType: null,
      lastMove: null,
      moveCount: 0,
      turnNotice: null,
    };

    const afterWhiteHit = applyStagedBackgammonMove(whiteBoard, { from: 5, to: 3, die: 2 });
    expect(afterWhiteHit.bar.black).toBe(1);
    expect(afterWhiteHit.homeHitLockedPoints).toEqual([3]);

    // Legal next moves for die 3 MUST NOT allow moving from index 3 (neither 3 -> 0 nor bear-off)!
    const whiteNextLegal = getLegalMoves(afterWhiteHit);
    expect(whiteNextLegal.some((m) => m.from === 3)).toBe(false);
    expect(whiteNextLegal).toEqual([{ from: 8, to: 5, die: 3, hit: false }]);
    expect(() => applyStagedBackgammonMove(afterWhiteHit, { from: 3, to: 0, die: 3 })).toThrow(
      /Illegal Backgammon move/,
    );

    // 2. Black hits White blot inside Black's gate (index 20, inside 18..23) with NO other movable checker:
    // After hitting 18 -> 20 with die 2, the killer checker on 20 is locked so die 1 cannot be played!
    const bPts = new Array<number>(24).fill(0);
    bPts[18] = -1; // Black's last checker
    bPts[20] = 1; // White blot inside Black's home board!
    bPts[10] = 14;
    bPts[19] = 2; // Block index 19 so Black cannot play 18 -> 19 -> 21
    const blackBoard: BackgammonBoardState = {
      points: bPts,
      bar: { white: 0, black: 0 },
      borneOff: { white: 0, black: 14 },
      turn: "black",
      phase: "moving",
      dice: [2, 1],
      remainingDice: [2, 1],
      winner: null,
      winType: null,
      lastMove: null,
      moveCount: 0,
      turnNotice: null,
    };

    const blackStaged = applyStagedBackgammonMove(blackBoard, { from: 18, to: 20, die: 2 });
    expect(blackStaged.homeHitLockedPoints).toEqual([20]);
    expect(getLegalMoves(blackStaged)).toEqual([]);
    expect(isBackgammonTurnComplete(blackStaged)).toBe(true);

    // Committing via applyBackgammonMove passes turn cleanly & resets homeHitLockedPoints!
    const blackCommitted = applyBackgammonMove(blackBoard, { from: 18, to: 20, die: 2 });
    expect(blackCommitted.turn).toBe("white");
    expect(blackCommitted.phase).toBe("rolling");
    expect(blackCommitted.homeHitLockedPoints).toEqual([]);

    // 3. Hitting OUTSIDE your own home board STILL allows continuing with the same checker!
    const outPts = new Array<number>(24).fill(0);
    outPts[12] = 1;
    outPts[10] = -1; // Outside White's home board (0..5)
    outPts[20] = -14;
    const outsideBoard: BackgammonBoardState = {
      points: outPts,
      bar: { white: 0, black: 0 },
      borneOff: { white: 14, black: 0 },
      turn: "white",
      phase: "moving",
      dice: [2, 3],
      remainingDice: [2, 3],
      winner: null,
      winType: null,
      lastMove: null,
      moveCount: 0,
      turnNotice: null,
    };
    const afterOutsideHit = applyStagedBackgammonMove(outsideBoard, { from: 12, to: 10, die: 2 });
    expect(afterOutsideHit.homeHitLockedPoints).toEqual([]);
    expect(getLegalMoves(afterOutsideHit)).toEqual([{ from: 10, to: 7, die: 3, hit: false }]);
  });
});
