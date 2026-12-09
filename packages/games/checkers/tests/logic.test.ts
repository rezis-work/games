import { describe, expect, it } from "vitest";
import {
  type CheckersPiece,
  applyCheckersMove,
  applyUndoMove,
  checkClockTimeout,
  chooseCheckersBotMove,
  countPieces,
  createInitialCheckersState,
  getCheckersRank,
  getLegalStepMoves,
} from "../src/logic.js";
import { CHECKERS_PUZZLES, buildPuzzleState, getDailyCheckersPuzzle } from "../src/puzzles.js";

function emptyBoard(size: 8 | 10): (CheckersPiece | null)[][] {
  return Array.from({ length: size }, () => Array.from({ length: size }, () => null));
}

describe("Checkers — Setup & Rule Set Defaults", () => {
  it("initializes 8x8 American (12 vs 12) and 10x10 International (20 vs 20)", () => {
    const am = createInitialCheckersState({ ruleSet: "american" });
    expect(am.boardSize).toBe(8);
    expect(countPieces(am.board)).toEqual({ red: 12, white: 12, redKings: 0, whiteKings: 0 });
    expect(getLegalStepMoves(am).length).toBe(7);

    const intl = createInitialCheckersState({ ruleSet: "international" });
    expect(intl.boardSize).toBe(10);
    expect(countPieces(intl.board)).toEqual({ red: 20, white: 20, redKings: 0, whiteKings: 0 });
    expect(getLegalStepMoves(intl).length).toBe(9);
  });

  it("maps all 6 official ELO rank tiers accurately", () => {
    expect(getCheckersRank(850).id).toBe("bronze");
    expect(getCheckersRank(1050).id).toBe("silver");
    expect(getCheckersRank(1250).id).toBe("gold");
    expect(getCheckersRank(1450).id).toBe("platinum");
    expect(getCheckersRank(1650).id).toBe("diamond");
    expect(getCheckersRank(1850).id).toBe("master");
  });
});

describe("Checkers — American Rules (Mandatory, Multi-Capture, Promo Ends Turn)", () => {
  it("enforces mandatory capture and multi-capture continuation", () => {
    const base = createInitialCheckersState({ ruleSet: "american" });
    const board = emptyBoard(8);
    board[5]![2] = { color: "red", king: false };
    board[5]![0] = { color: "red", king: false }; // Has quiet move, must be blocked by mandatory capture!
    board[4]![3] = { color: "white", king: false };
    board[2]![5] = { color: "white", king: false };
    const state = { ...base, board };

    // Quiet move with (5,0) is illegal because (5,2) can capture
    const badQuiet = applyCheckersMove(state, { r: 5, c: 0 }, { r: 4, c: 1 });
    expect(badQuiet.ok).toBe(false);

    // Jump 1: (5,2) -> (3,4), chain must continue!
    const j1 = applyCheckersMove(state, { r: 5, c: 2 }, { r: 3, c: 4 });
    expect(j1.ok).toBe(true);
    if (!j1.ok) return;
    expect(j1.chainContinues).toBe(true);
    expect(j1.state.turn).toBe("red");
    expect(j1.state.mustContinueFrom).toEqual({ r: 3, c: 4 });

    // Jump 2: (3,4) -> (1,6), clears last White piece -> Red wins!
    const j2 = applyCheckersMove(j1.state, { r: 3, c: 4 }, { r: 1, c: 6 });
    expect(j2.ok).toBe(true);
    if (!j2.ok) return;
    expect(j2.chainContinues).toBe(false);
    expect(j2.state.phase).toBe("finished");
    expect(j2.state.winner).toBe("red");
    expect(j2.state.redMultiCaptures).toBe(1);
  });

  it("ends the turn immediately upon King promotion during a capture in American Checkers", () => {
    const base = createInitialCheckersState({ ruleSet: "american" });
    const board = emptyBoard(8);
    board[2]![1] = { color: "red", king: false };
    board[1]![2] = { color: "white", king: false };
    board[1]![4] = { color: "white", king: false }; // Would be jumpable as King, but American ends turn!
    board[6]![7] = { color: "white", king: false }; // Keep game alive
    const state = { ...base, board };

    const res = applyCheckersMove(state, { r: 2, c: 1 }, { r: 0, c: 3 });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.promoted).toBe(true);
    expect(res.chainContinues).toBe(false);
    expect(res.state.turn).toBe("white");
    expect(res.state.board[0]![3]?.king).toBe(true);
  });

  it("allows crowned Kings/Queens to fly unlimited diagonal squares and long-range capture on 8x8", () => {
    const base = createInitialCheckersState({ ruleSet: "american" });
    const board = emptyBoard(8);
    board[7]![0] = { color: "red", king: true };
    board[0]![7] = { color: "white", king: false }; // Far corner blocker
    const quietState = { ...base, board };

    // Flying Queen on (7,0) can reach (6,1), (5,2), (4,3), (3,4), (2,5), (1,6) in one move!
    const quietMoves = getLegalStepMoves(quietState);
    expect(quietMoves.length).toBe(6);
    expect(quietMoves.some((m) => m.to.r === 1 && m.to.c === 6)).toBe(true);

    // Flying Queen long-range capture over (4,3) can land at (3,4), (2,5), or (1,6)!
    const capBoard = emptyBoard(8);
    capBoard[7]![0] = { color: "red", king: true };
    capBoard[4]![3] = { color: "white", king: false };
    capBoard[0]![7] = { color: "white", king: false };
    const capMoves = getLegalStepMoves({ ...base, board: capBoard });
    expect(capMoves.map((m) => m.to)).toEqual([
      { r: 3, c: 4 },
      { r: 2, c: 5 },
      { r: 1, c: 6 },
    ]);
  });
});

describe("Checkers — International Draughts (Flying Kings, Backward Captures, Majority Rule)", () => {
  it("enforces maximum capture majority rule and allows backward captures for men", () => {
    const base = createInitialCheckersState({ ruleSet: "international" });
    const board = emptyBoard(10);
    // Piece A at (5,2) can capture 2 white pieces (forward then backward!)
    board[5]![2] = { color: "red", king: false };
    board[4]![3] = { color: "white", king: false };
    board[4]![5] = { color: "white", king: false };
    // Piece B at (8,9) can only capture 1 isolated white piece at (7,8)
    board[8]![9] = { color: "red", king: false };
    board[7]![8] = { color: "white", king: false };
    const state = { ...base, board };

    const legal = getLegalStepMoves(state);
    // Majority rule: ONLY Piece A's 2-capture start (5,2)->(3,4) is legal! Piece B's 1-capture is forbidden!
    expect(legal.length).toBe(1);
    expect(legal[0]!.from).toEqual({ r: 5, c: 2 });
    expect(legal[0]!.to).toEqual({ r: 3, c: 4 });

    const step1 = applyCheckersMove(state, { r: 5, c: 2 }, { r: 3, c: 4 });
    expect(step1.ok).toBe(true);
    if (!step1.ok) return;
    expect(step1.chainContinues).toBe(true);
    // Backward capture for normal man: (3,4) -> (5,6)!
    const step2 = applyCheckersMove(step1.state, { r: 3, c: 4 }, { r: 5, c: 6 });
    expect(step2.ok).toBe(true);
    if (!step2.ok) return;
    expect(step2.chainContinues).toBe(false);
    expect(step2.state.redCaptured).toBe(2);
  });

  it("supports Flying King long-range diagonal movement and captures", () => {
    const base = createInitialCheckersState({ ruleSet: "international" });
    const board = emptyBoard(10);
    board[8]![1] = { color: "red", king: true };
    board[5]![4] = { color: "white", king: false };
    board[1]![8] = { color: "white", king: false }; // Keep game alive
    const state = { ...base, board };

    const legal = getLegalStepMoves(state);
    // Flying king at (8,1) jumping over (5,4) can land on (4,5), (3,6), or (2,7)!
    expect(legal.map((m) => m.to)).toEqual([
      { r: 4, c: 5 },
      { r: 3, c: 6 },
      { r: 2, c: 7 },
    ]);
  });

  it("allows continuing as a Flying King upon promotion mid-capture in International Draughts", () => {
    const base = createInitialCheckersState({ ruleSet: "international" });
    const board = emptyBoard(10);
    board[2]![1] = { color: "red", king: false };
    board[1]![2] = { color: "white", king: false };
    board[3]![6] = { color: "white", king: false }; // Jumpable by Flying King from (0,3)!
    board[9]![0] = { color: "white", king: false };
    const state = { ...base, board };

    const res = applyCheckersMove(state, { r: 2, c: 1 }, { r: 0, c: 3 });
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.promoted).toBe(true);
    expect(res.chainContinues).toBe(true);
    expect(res.state.turn).toBe("red");
  });
});

describe("Checkers — Timers, Undo, AI Bots & Puzzles", () => {
  it("handles Bullet 1-min timeout and Casual Undo properly", () => {
    const state = createInitialCheckersState({
      ruleSet: "american",
      timeControl: "bullet",
      isRanked: false,
      nowMs: 1_000,
    });
    const m1 = applyCheckersMove(state, { r: 5, c: 0 }, { r: 4, c: 1 }, 6_000);
    expect(m1.ok).toBe(true);
    if (!m1.ok) return;
    expect(m1.state.redTimeMs).toBe(55_000);

    // Undo in Casual restores board & Red's turn
    const undone = applyUndoMove(m1.state, 1, 7_000);
    expect(undone.ok).toBe(true);
    if (undone.ok) {
      expect(undone.state.turn).toBe("red");
      expect(undone.state.board[5]![0]?.color).toBe("red");
    }

    // Timeout after 70 seconds loses on clock
    const timeout = checkClockTimeout(m1.state, 70_000);
    expect(timeout.timedOut).toBe(true);
    expect(timeout.state.winner).toBe("red");
  });

  it("computes legal AI moves across Easy, Medium, and Hard difficulties", () => {
    const state = createInitialCheckersState({ ruleSet: "american" });
    for (const diff of ["easy", "medium", "hard"] as const) {
      const mv = chooseCheckersBotMove(state, diff, 42);
      expect(mv).not.toBeNull();
      const res = applyCheckersMove(state, mv!.from, mv!.to);
      expect(res.ok).toBe(true);
    }
  });

  it("validates every curated puzzle solution and deterministic Daily Challenge", () => {
    const daily = getDailyCheckersPuzzle("2026-12-08");
    expect(daily.id).toBe(getDailyCheckersPuzzle("2026-12-08").id);

    for (const puz of CHECKERS_PUZZLES) {
      let st = buildPuzzleState(puz);
      let replyIdx = 0;
      for (const step of puz.solution) {
        const res = applyCheckersMove(st, step.from, step.to);
        expect(res.ok, `Puzzle ${puz.id} step failed`).toBe(true);
        if (!res.ok) break;
        st = res.state;
        if (!res.chainContinues && st.phase === "playing" && puz.replies?.[replyIdx]) {
          const rep = puz.replies[replyIdx]!;
          replyIdx++;
          const rRes = applyCheckersMove(st, rep.from, rep.to);
          expect(rRes.ok).toBe(true);
          if (rRes.ok) st = rRes.state;
        }
      }
      expect(st.phase, `Puzzle ${puz.id} should finish`).toBe("finished");
      expect(st.winner).toBe(puz.playerColor);
    }
  });
});
