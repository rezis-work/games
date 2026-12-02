import { describe, expect, it } from "vitest";
import {
  CHESS_BOT_PROFILE_IDS,
  type ChessBoardState,
  type ChessPiece,
  applyChessMove,
  calculateChessEloUpdate,
  chooseChessBotMove,
  computeMaterial,
  createInitialChessState,
  getLegalChessMoves,
  isLightSquare,
  pickRandomChessBotProfile,
  squareToIndex,
} from "../src/logic.js";

function moveSan(
  state: ChessBoardState,
  fromSq: string,
  toSq: string,
  promotion?: "q" | "r" | "b" | "n",
) {
  return applyChessMove(state, {
    from: squareToIndex(fromSq),
    to: squareToIndex(toSq),
    promotion,
  });
}

describe("@casino/game-chess FIDE rules & 3-tier NPC engine", () => {
  it("sets up the official 8x8 board with light h1/a8, queens on matching colors, and 20 opening moves", () => {
    const s = createInitialChessState();
    // Bottom-right corner h1 (White) and a8 (Black flipped) MUST be light squares
    expect(isLightSquare(squareToIndex("h1"))).toBe(true);
    expect(isLightSquare(squareToIndex("a8"))).toBe(true);
    expect(isLightSquare(squareToIndex("a1"))).toBe(false);

    // Queens on matching color: White Queen on d1 (light), Black Queen on d8 (dark)
    expect(s.board[squareToIndex("d1")]).toEqual({ color: "white", type: "q" });
    expect(isLightSquare(squareToIndex("d1"))).toBe(true);
    expect(s.board[squareToIndex("d8")]).toEqual({ color: "black", type: "q" });
    expect(isLightSquare(squareToIndex("d8"))).toBe(false);

    // 16 white + 16 black pieces, 39 material points each, 20 legal opening moves
    expect(computeMaterial(s.board)).toEqual({ white: 39, black: 39 });
    expect(getLegalChessMoves(s)).toHaveLength(20);
  });

  it("detects Scholar's Mate checkmate accurately with SAN notation (#)", () => {
    let s = createInitialChessState();
    s = moveSan(s, "e2", "e4");
    s = moveSan(s, "e7", "e5");
    s = moveSan(s, "d1", "h5");
    s = moveSan(s, "b8", "c6");
    s = moveSan(s, "f1", "c4");
    s = moveSan(s, "g8", "f6");
    s = moveSan(s, "h5", "f7"); // Qxf7#

    expect(s.phase).toBe("finished");
    expect(s.winner).toBe("white");
    expect(s.winReason).toBe("checkmate");
    expect(s.inCheck).toBe(true);
    expect(s.lastMove?.san).toBe("Qxf7#");
  });

  it("enforces Castling rules (moves king+rook and forbids castling through an attacked square)", () => {
    let s = createInitialChessState();
    s = moveSan(s, "e2", "e4");
    s = moveSan(s, "e7", "e5");
    s = moveSan(s, "g1", "f3");
    s = moveSan(s, "b8", "c6");
    s = moveSan(s, "f1", "c4");
    s = moveSan(s, "f8", "c5");

    // White kingside castle O-O is legal!
    const legal = getLegalChessMoves(s);
    const castleMove = legal.find((m) => m.castle === "kingside");
    expect(castleMove).toBeDefined();

    const afterCastle = moveSan(s, "e1", "g1");
    expect(afterCastle.board[squareToIndex("g1")]).toEqual({ color: "white", type: "k" });
    expect(afterCastle.board[squareToIndex("f1")]).toEqual({ color: "white", type: "r" });
    expect(afterCastle.lastMove?.san).toBe("O-O");

    // Now test castling THROUGH an attacked square (f1 attacked by Black Bishop on a6): MUST be forbidden!
    const customBoard = new Array<ChessPiece | null>(64).fill(null);
    customBoard[squareToIndex("e1")] = { color: "white", type: "k" };
    customBoard[squareToIndex("h1")] = { color: "white", type: "r" };
    customBoard[squareToIndex("e8")] = { color: "black", type: "k" };
    customBoard[squareToIndex("a6")] = { color: "black", type: "b" }; // attacks f1 diagonal!
    const blockedCastleState: ChessBoardState = {
      ...createInitialChessState(),
      board: customBoard,
      turn: "white",
    };
    const blockedMoves = getLegalChessMoves(blockedCastleState);
    expect(blockedMoves.some((m) => m.castle === "kingside")).toBe(false);
  });

  it("handles En Passant capture and Pawn Promotion (Q/R/B/N) cleanly", () => {
    // 1. En Passant
    let s = createInitialChessState();
    s = moveSan(s, "e2", "e4");
    s = moveSan(s, "a7", "a6");
    s = moveSan(s, "e4", "e5");
    s = moveSan(s, "d7", "d5"); // double push sets enPassantSquare = d6!
    expect(s.enPassantSquare).toBe(squareToIndex("d6"));

    s = moveSan(s, "e5", "d6"); // En passant capture removes black pawn on d5!
    expect(s.board[squareToIndex("d6")]).toEqual({ color: "white", type: "p" });
    expect(s.board[squareToIndex("d5")]).toBeNull();
    expect(s.capturedByWhite).toContain("p");

    // 2. Promotion to Knight (underpromotion)
    const promoBoard = new Array<ChessPiece | null>(64).fill(null);
    promoBoard[squareToIndex("a7")] = { color: "white", type: "p" };
    promoBoard[squareToIndex("e1")] = { color: "white", type: "k" };
    promoBoard[squareToIndex("h8")] = { color: "black", type: "k" };
    const promoState: ChessBoardState = {
      ...createInitialChessState(),
      board: promoBoard,
      castling: { wk: false, wq: false, bk: false, bq: false },
      turn: "white",
    };
    const promoted = moveSan(promoState, "a7", "a8", "n");
    expect(promoted.board[squareToIndex("a8")]).toEqual({ color: "white", type: "n" });
    expect(promoted.lastMove?.san).toBe("a8=N");
  });

  it("detects Stalemate and Insufficient Material draws accurately", () => {
    // Stalemate: Black King on h8, White Queen on g6, White King on f6 (Black to move -> 0 legal moves, not in check!)
    const staleBoard = new Array<ChessPiece | null>(64).fill(null);
    staleBoard[squareToIndex("h8")] = { color: "black", type: "k" };
    staleBoard[squareToIndex("f6")] = { color: "white", type: "k" };
    staleBoard[squareToIndex("g5")] = { color: "white", type: "q" };
    const preStale: ChessBoardState = {
      ...createInitialChessState(),
      board: staleBoard,
      castling: { wk: false, wq: false, bk: false, bq: false },
      turn: "white",
    };
    const afterStale = moveSan(preStale, "g5", "g6");
    expect(afterStale.phase).toBe("finished");
    expect(afterStale.isDraw).toBe(true);
    expect(afterStale.winReason).toBe("stalemate");

    // Insufficient material: White King captures Black's last pawn leaving K vs K
    const insuffBoard = new Array<ChessPiece | null>(64).fill(null);
    insuffBoard[squareToIndex("e4")] = { color: "white", type: "k" };
    insuffBoard[squareToIndex("e5")] = { color: "black", type: "p" };
    insuffBoard[squareToIndex("a8")] = { color: "black", type: "k" };
    const preInsuff: ChessBoardState = {
      ...createInitialChessState(),
      board: insuffBoard,
      castling: { wk: false, wq: false, bk: false, bq: false },
      turn: "white",
    };
    const afterInsuff = moveSan(preInsuff, "e4", "e5");
    expect(afterInsuff.phase).toBe("finished");
    expect(afterInsuff.isDraw).toBe(true);
    expect(afterInsuff.winReason).toBe("insufficient_material");
  });

  it("Guru NPC finds forced Mate-in-1 and all 3 NPC tiers play legal moves cleanly", () => {
    expect(CHESS_BOT_PROFILE_IDS).toEqual(["beginner", "professional", "guru"]);
    expect(CHESS_BOT_PROFILE_IDS).toContain(pickRandomChessBotProfile(() => 0.3));

    // Back-rank Mate-in-1: White Rook on a1 -> a8# checkmates Black King trapped on g8 behind f7/g7/h7!
    const mateBoard = new Array<ChessPiece | null>(64).fill(null);
    mateBoard[squareToIndex("g8")] = { color: "black", type: "k" };
    mateBoard[squareToIndex("f7")] = { color: "black", type: "p" };
    mateBoard[squareToIndex("g7")] = { color: "black", type: "p" };
    mateBoard[squareToIndex("h7")] = { color: "black", type: "p" };
    mateBoard[squareToIndex("a1")] = { color: "white", type: "r" };
    mateBoard[squareToIndex("e1")] = { color: "white", type: "k" };
    const mateState: ChessBoardState = {
      ...createInitialChessState(),
      board: mateBoard,
      castling: { wk: false, wq: false, bk: false, bq: false },
      turn: "white",
    };

    const guruMate = chooseChessBotMove(mateState, "guru");
    expect(guruMate).not.toBeNull();
    const afterMate = applyChessMove(mateState, guruMate!);
    expect(afterMate.phase).toBe("finished");
    expect(afterMate.winner).toBe("white");
    expect(afterMate.winReason).toBe("checkmate");

    // Simulate 16 plies of Beginner vs Professional cleanly
    let sim = createInitialChessState();
    for (let i = 0; i < 16 && sim.phase === "playing"; i++) {
      const m = chooseChessBotMove(sim, i % 2 === 0 ? "beginner" : "professional", () => 0.5);
      expect(m).not.toBeNull();
      sim = applyChessMove(sim, m!);
    }
    expect(sim.history.length).toBeGreaterThan(0);

    // Symmetric K=32 ELO update check
    const elo = calculateChessEloUpdate(1200, 1200, 1);
    expect(elo.newWhiteElo).toBe(1216);
    expect(elo.newBlackElo).toBe(1184);
  });
});
