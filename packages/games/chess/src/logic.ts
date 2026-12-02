export type ChessColor = "white" | "black";
export type ChessPieceType = "p" | "n" | "b" | "r" | "q" | "k";
export type ChessPromotionPiece = "q" | "r" | "b" | "n";
export type ChessWinReason =
  | "checkmate"
  | "stalemate"
  | "insufficient_material"
  | "threefold_repetition"
  | "fifty_move_rule"
  | "forfeit";

export interface ChessPiece {
  readonly color: ChessColor;
  readonly type: ChessPieceType;
}

export interface ChessCastlingRights {
  readonly wk: boolean;
  readonly wq: boolean;
  readonly bk: boolean;
  readonly bq: boolean;
}

export interface ChessMove {
  /** 0..63 (0 = a8, 7 = h8, 56 = a1, 63 = h1) */
  readonly from: number;
  readonly to: number;
  readonly promotion?: ChessPromotionPiece;
  readonly isCapture?: boolean;
  readonly isEnPassant?: boolean;
  readonly castle?: "kingside" | "queenside";
}

export interface ChessHistoryEntry {
  readonly ply: number;
  readonly color: ChessColor;
  readonly from: number;
  readonly to: number;
  readonly san: string;
  readonly piece: ChessPieceType;
  readonly captured?: ChessPieceType;
  readonly promotion?: ChessPromotionPiece;
  readonly castle?: "kingside" | "queenside";
}

export interface ChessBoardState {
  /** 64 squares: index 0 = a8, 7 = h8, 56 = a1, 63 = h1 */
  readonly board: readonly (ChessPiece | null)[];
  readonly turn: ChessColor;
  readonly castling: ChessCastlingRights;
  readonly enPassantSquare: number | null;
  readonly halfmoveClock: number;
  readonly fullmoveNumber: number;
  readonly phase: "playing" | "finished";
  readonly inCheck: boolean;
  readonly winner: ChessColor | null;
  readonly isDraw: boolean;
  readonly winReason: ChessWinReason | null;
  readonly lastMove: ChessHistoryEntry | null;
  readonly history: readonly ChessHistoryEntry[];
  readonly capturedByWhite: readonly ChessPieceType[];
  readonly capturedByBlack: readonly ChessPieceType[];
  readonly positionCounts: Readonly<Record<string, number>>;
  readonly turnNotice: string;
}

export const DEFAULT_CHESS_WAGER = 5_000; // $50.00 in minor units

export const PIECE_VALUES: Record<ChessPieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"] as const;

export function opponentColor(color: ChessColor): ChessColor {
  return color === "white" ? "black" : "white";
}

export function indexToSquare(idx: number): string {
  const row = Math.floor(idx / 8);
  const col = idx % 8;
  return `${FILES[col]}${8 - row}`;
}

export function squareToIndex(sq: string): number {
  const file = sq.charCodeAt(0) - 97;
  const rank = 8 - Number.parseInt(sq[1] ?? "0", 10);
  if (file < 0 || file > 7 || rank < 0 || rank > 7) {
    throw new Error(`Invalid square: ${sq}`);
  }
  return rank * 8 + file;
}

/** True if square (0..63) is a light square (h1 = 63 and a8 = 0 are light!). */
export function isLightSquare(idx: number): boolean {
  const row = Math.floor(idx / 8);
  const col = idx % 8;
  return (row + col) % 2 === 0;
}

export function createStartingBoard(): (ChessPiece | null)[] {
  const board = new Array<ChessPiece | null>(64).fill(null);
  const backRow: ChessPieceType[] = ["r", "n", "b", "q", "k", "b", "n", "r"];

  for (let col = 0; col < 8; col++) {
    board[col] = { color: "black", type: backRow[col]! }; // row 0 (rank 8)
    board[8 + col] = { color: "black", type: "p" }; // row 1 (rank 7)
    board[48 + col] = { color: "white", type: "p" }; // row 6 (rank 2)
    board[56 + col] = { color: "white", type: backRow[col]! }; // row 7 (rank 1)
  }
  return board;
}

function positionSignature(
  board: readonly (ChessPiece | null)[],
  turn: ChessColor,
  castling: ChessCastlingRights,
  enPassantSquare: number | null,
): string {
  let out = "";
  for (let i = 0; i < 64; i++) {
    const p = board[i];
    if (!p) {
      out += ".";
    } else {
      out += p.color === "white" ? p.type.toUpperCase() : p.type;
    }
  }
  const cStr =
    (castling.wk ? "K" : "") +
    (castling.wq ? "Q" : "") +
    (castling.bk ? "k" : "") +
    (castling.bq ? "q" : "");
  return `${out}|${turn[0]}|${cStr || "-"}|${enPassantSquare ?? "-"}`;
}

export function createInitialChessState(): ChessBoardState {
  const board = createStartingBoard();
  const castling: ChessCastlingRights = { wk: true, wq: true, bk: true, bq: true };
  const sig = positionSignature(board, "white", castling, null);
  return {
    board,
    turn: "white",
    castling,
    enPassantSquare: null,
    halfmoveClock: 0,
    fullmoveNumber: 1,
    phase: "playing",
    inCheck: false,
    winner: null,
    isDraw: false,
    winReason: null,
    lastMove: null,
    history: [],
    capturedByWhite: [],
    capturedByBlack: [],
    positionCounts: { [sig]: 1 },
    turnNotice: "White to move.",
  };
}

export function findKingSquare(board: readonly (ChessPiece | null)[], color: ChessColor): number {
  for (let i = 0; i < 64; i++) {
    const p = board[i];
    if (p && p.color === color && p.type === "k") return i;
  }
  return -1;
}

const KNIGHT_OFFSETS: readonly [number, number][] = [
  [-2, -1],
  [-2, 1],
  [-1, -2],
  [-1, 2],
  [1, -2],
  [1, 2],
  [2, -1],
  [2, 1],
];

const BISHOP_DIRS: readonly [number, number][] = [
  [-1, -1],
  [-1, 1],
  [1, -1],
  [1, 1],
];

const ROOK_DIRS: readonly [number, number][] = [
  [-1, 0],
  [1, 0],
  [0, -1],
  [0, 1],
];

const KING_OFFSETS: readonly [number, number][] = [
  [-1, -1],
  [-1, 0],
  [-1, 1],
  [0, -1],
  [0, 1],
  [1, -1],
  [1, 0],
  [1, 1],
];

/** Returns true if square `sq` is attacked by any piece belonging to `byColor`. */
export function isSquareAttacked(
  board: readonly (ChessPiece | null)[],
  sq: number,
  byColor: ChessColor,
): boolean {
  const row = Math.floor(sq / 8);
  const col = sq % 8;

  // 1. Pawn attacks (white pawns attack upward row-1, so look at row+1 for white attacker)
  const pawnAttackRow = byColor === "white" ? row + 1 : row - 1;
  if (pawnAttackRow >= 0 && pawnAttackRow < 8) {
    if (col - 1 >= 0) {
      const p = board[pawnAttackRow * 8 + (col - 1)];
      if (p && p.color === byColor && p.type === "p") return true;
    }
    if (col + 1 < 8) {
      const p = board[pawnAttackRow * 8 + (col + 1)];
      if (p && p.color === byColor && p.type === "p") return true;
    }
  }

  // 2. Knight attacks
  for (const [dr, dc] of KNIGHT_OFFSETS) {
    const r = row + dr;
    const c = col + dc;
    if (r >= 0 && r < 8 && c >= 0 && c < 8) {
      const p = board[r * 8 + c];
      if (p && p.color === byColor && p.type === "n") return true;
    }
  }

  // 3. King attacks
  for (const [dr, dc] of KING_OFFSETS) {
    const r = row + dr;
    const c = col + dc;
    if (r >= 0 && r < 8 && c >= 0 && c < 8) {
      const p = board[r * 8 + c];
      if (p && p.color === byColor && p.type === "k") return true;
    }
  }

  // 4. Diagonal rays (Bishop / Queen)
  for (const [dr, dc] of BISHOP_DIRS) {
    let r = row + dr;
    let c = col + dc;
    while (r >= 0 && r < 8 && c >= 0 && c < 8) {
      const p = board[r * 8 + c];
      if (p) {
        if (p.color === byColor && (p.type === "b" || p.type === "q")) return true;
        break;
      }
      r += dr;
      c += dc;
    }
  }

  // 5. Orthogonal rays (Rook / Queen)
  for (const [dr, dc] of ROOK_DIRS) {
    let r = row + dr;
    let c = col + dc;
    while (r >= 0 && r < 8 && c >= 0 && c < 8) {
      const p = board[r * 8 + c];
      if (p) {
        if (p.color === byColor && (p.type === "r" || p.type === "q")) return true;
        break;
      }
      r += dr;
      c += dc;
    }
  }

  return false;
}

export function isKingInCheck(board: readonly (ChessPiece | null)[], color: ChessColor): boolean {
  const kSq = findKingSquare(board, color);
  if (kSq === -1) return false;
  return isSquareAttacked(board, kSq, opponentColor(color));
}

function applyMoveToBoardRaw(
  board: readonly (ChessPiece | null)[],
  move: ChessMove,
): (ChessPiece | null)[] {
  const next = [...board];
  const moving = next[move.from];
  if (!moving) return next;

  next[move.from] = null;

  if (move.isEnPassant) {
    const fromRow = Math.floor(move.from / 8);
    const toCol = move.to % 8;
    next[fromRow * 8 + toCol] = null;
  }

  if (move.castle === "kingside") {
    const row = Math.floor(move.from / 8);
    next[row * 8 + 7] = null;
    next[row * 8 + 5] = { color: moving.color, type: "r" };
  } else if (move.castle === "queenside") {
    const row = Math.floor(move.from / 8);
    next[row * 8 + 0] = null;
    next[row * 8 + 3] = { color: moving.color, type: "r" };
  }

  next[move.to] = move.promotion ? { color: moving.color, type: move.promotion } : moving;
  return next;
}

function generatePseudoLegalMoves(
  board: readonly (ChessPiece | null)[],
  color: ChessColor,
  castling: ChessCastlingRights,
  enPassantSquare: number | null,
): ChessMove[] {
  const moves: ChessMove[] = [];
  const opp = opponentColor(color);
  const promos: readonly ChessPromotionPiece[] = ["q", "r", "b", "n"];

  for (let sq = 0; sq < 64; sq++) {
    const piece = board[sq];
    if (!piece || piece.color !== color) continue;
    const row = Math.floor(sq / 8);
    const col = sq % 8;

    if (piece.type === "p") {
      const dir = color === "white" ? -1 : 1;
      const startRow = color === "white" ? 6 : 1;
      const promoRow = color === "white" ? 0 : 7;

      // 1-step forward
      const r1 = row + dir;
      if (r1 >= 0 && r1 < 8) {
        const to1 = r1 * 8 + col;
        if (!board[to1]) {
          if (r1 === promoRow) {
            for (const pr of promos) {
              moves.push({ from: sq, to: to1, promotion: pr });
            }
          } else {
            moves.push({ from: sq, to: to1 });
            // 2-step double push from starting row
            if (row === startRow) {
              const r2 = row + dir * 2;
              const to2 = r2 * 8 + col;
              if (!board[to2]) {
                moves.push({ from: sq, to: to2 });
              }
            }
          }
        }

        // Diagonal captures & En Passant
        for (const dc of [-1, 1] as const) {
          const c = col + dc;
          if (c < 0 || c > 7) continue;
          const capIdx = r1 * 8 + c;
          const target = board[capIdx];
          if (target && target.color === opp) {
            if (r1 === promoRow) {
              for (const pr of promos) {
                moves.push({ from: sq, to: capIdx, promotion: pr, isCapture: true });
              }
            } else {
              moves.push({ from: sq, to: capIdx, isCapture: true });
            }
          } else if (enPassantSquare !== null && capIdx === enPassantSquare) {
            moves.push({ from: sq, to: capIdx, isCapture: true, isEnPassant: true });
          }
        }
      }
      continue;
    }

    if (piece.type === "n") {
      for (const [dr, dc] of KNIGHT_OFFSETS) {
        const r = row + dr;
        const c = col + dc;
        if (r < 0 || r > 7 || c < 0 || c > 7) continue;
        const to = r * 8 + c;
        const target = board[to];
        if (!target) {
          moves.push({ from: sq, to });
        } else if (target.color === opp) {
          moves.push({ from: sq, to, isCapture: true });
        }
      }
      continue;
    }

    if (piece.type === "b" || piece.type === "r" || piece.type === "q") {
      const dirs =
        piece.type === "b"
          ? BISHOP_DIRS
          : piece.type === "r"
            ? ROOK_DIRS
            : [...BISHOP_DIRS, ...ROOK_DIRS];
      for (const [dr, dc] of dirs) {
        let r = row + dr;
        let c = col + dc;
        while (r >= 0 && r < 8 && c >= 0 && c < 8) {
          const to = r * 8 + c;
          const target = board[to];
          if (!target) {
            moves.push({ from: sq, to });
          } else {
            if (target.color === opp) {
              moves.push({ from: sq, to, isCapture: true });
            }
            break;
          }
          r += dr;
          c += dc;
        }
      }
      continue;
    }

    // King
    for (const [dr, dc] of KING_OFFSETS) {
      const r = row + dr;
      const c = col + dc;
      if (r < 0 || r > 7 || c < 0 || c > 7) continue;
      const to = r * 8 + c;
      const target = board[to];
      if (!target) {
        moves.push({ from: sq, to });
      } else if (target.color === opp) {
        moves.push({ from: sq, to, isCapture: true });
      }
    }

    // Castling (King not in check, path clear, rook present, does not pass through or land on attacked square)
    const homeRow = color === "white" ? 7 : 0;
    const kingHome = homeRow * 8 + 4;
    if (sq === kingHome && !isSquareAttacked(board, kingHome, opp)) {
      const canKS = color === "white" ? castling.wk : castling.bk;
      const ksRook = board[homeRow * 8 + 7];
      if (
        canKS &&
        ksRook &&
        ksRook.color === color &&
        ksRook.type === "r" &&
        !board[homeRow * 8 + 5] &&
        !board[homeRow * 8 + 6] &&
        !isSquareAttacked(board, homeRow * 8 + 5, opp) &&
        !isSquareAttacked(board, homeRow * 8 + 6, opp)
      ) {
        moves.push({ from: kingHome, to: homeRow * 8 + 6, castle: "kingside" });
      }

      const canQS = color === "white" ? castling.wq : castling.bq;
      const qsRook = board[homeRow * 8 + 0];
      if (
        canQS &&
        qsRook &&
        qsRook.color === color &&
        qsRook.type === "r" &&
        !board[homeRow * 8 + 1] &&
        !board[homeRow * 8 + 2] &&
        !board[homeRow * 8 + 3] &&
        !isSquareAttacked(board, homeRow * 8 + 3, opp) &&
        !isSquareAttacked(board, homeRow * 8 + 2, opp)
      ) {
        moves.push({ from: kingHome, to: homeRow * 8 + 2, castle: "queenside" });
      }
    }
  }

  return moves;
}

/** Generates ALL strictly legal FIDE moves for the active side (never leaves own King in check). */
export function getLegalChessMoves(state: ChessBoardState): ChessMove[] {
  if (state.phase === "finished") return [];
  return getLegalMovesFromPosition(state.board, state.turn, state.castling, state.enPassantSquare);
}

function getLegalMovesFromPosition(
  board: readonly (ChessPiece | null)[],
  color: ChessColor,
  castling: ChessCastlingRights,
  enPassantSquare: number | null,
): ChessMove[] {
  const pseudo = generatePseudoLegalMoves(board, color, castling, enPassantSquare);
  const legal: ChessMove[] = [];
  for (const m of pseudo) {
    const after = applyMoveToBoardRaw(board, m);
    if (!isKingInCheck(after, color)) {
      legal.push(m);
    }
  }
  return legal;
}

/** Official FIDE insufficient material draw check (K vs K, K+B vs K, K+N vs K, K+B vs K+B same color). */
export function isInsufficientMaterial(board: readonly (ChessPiece | null)[]): boolean {
  const minors: Array<{ color: ChessColor; type: "b" | "n"; light: boolean }> = [];
  for (let i = 0; i < 64; i++) {
    const p = board[i];
    if (!p || p.type === "k") continue;
    if (p.type === "p" || p.type === "r" || p.type === "q") return false;
    minors.push({ color: p.color, type: p.type, light: isLightSquare(i) });
  }
  if (minors.length <= 1) return true; // K vs K, K+B vs K, K+N vs K
  if (
    minors.length === 2 &&
    minors[0]!.type === "b" &&
    minors[1]!.type === "b" &&
    minors[0]!.color !== minors[1]!.color &&
    minors[0]!.light === minors[1]!.light
  ) {
    return true; // K+B vs K+B on same-colored squares
  }
  return false;
}

function buildSan(
  state: ChessBoardState,
  move: ChessMove,
  allLegal: readonly ChessMove[],
  movingPiece: ChessPiece,
  givesCheck: boolean,
  isCheckmate: boolean,
): string {
  const suffix = isCheckmate ? "#" : givesCheck ? "+" : "";
  if (move.castle === "kingside") return `O-O${suffix}`;
  if (move.castle === "queenside") return `O-O-O${suffix}`;

  const dest = indexToSquare(move.to);
  const promoStr = move.promotion ? `=${move.promotion.toUpperCase()}` : "";

  if (movingPiece.type === "p") {
    if (move.isCapture) {
      return `${FILES[move.from % 8]}x${dest}${promoStr}${suffix}`;
    }
    return `${dest}${promoStr}${suffix}`;
  }

  const letter = movingPiece.type.toUpperCase();
  // Disambiguate if another identical piece can move to the same square
  const peers = allLegal.filter(
    (other) =>
      other.from !== move.from &&
      other.to === move.to &&
      state.board[other.from]?.type === movingPiece.type &&
      state.board[other.from]?.color === movingPiece.color,
  );
  let disambig = "";
  if (peers.length > 0) {
    const sameFile = peers.some((p) => p.from % 8 === move.from % 8);
    const sameRank = peers.some((p) => Math.floor(p.from / 8) === Math.floor(move.from / 8));
    if (!sameFile) {
      disambig = FILES[move.from % 8]!;
    } else if (!sameRank) {
      disambig = String(8 - Math.floor(move.from / 8));
    } else {
      disambig = indexToSquare(move.from);
    }
  }
  const cap = move.isCapture ? "x" : "";
  return `${letter}${disambig}${cap}${dest}${suffix}`;
}

function nextCastlingRights(
  castling: ChessCastlingRights,
  move: ChessMove,
  moving: ChessPiece,
): ChessCastlingRights {
  let { wk, wq, bk, bq } = castling;
  if (moving.type === "k") {
    if (moving.color === "white") {
      wk = false;
      wq = false;
    } else {
      bk = false;
      bq = false;
    }
  }
  if (move.from === 63 || move.to === 63) wk = false;
  if (move.from === 56 || move.to === 56) wq = false;
  if (move.from === 7 || move.to === 7) bk = false;
  if (move.from === 0 || move.to === 0) bq = false;
  return { wk, wq, bk, bq };
}

/** Applies a legal move, updates all FIDE clocks/rights/captures/SAN, and checks win/draw conditions. */
export function applyChessMove(
  state: ChessBoardState,
  requested: { from: number; to: number; promotion?: ChessPromotionPiece },
): ChessBoardState {
  if (state.phase === "finished") {
    throw new Error("Chess game is already finished.");
  }

  const allLegal = getLegalChessMoves(state);
  const matched = allLegal.find(
    (m) =>
      m.from === requested.from &&
      m.to === requested.to &&
      (m.promotion === undefined
        ? requested.promotion === undefined
        : m.promotion === (requested.promotion ?? "q")),
  );
  if (!matched) {
    throw new Error("Illegal chess move.");
  }

  const moving = state.board[matched.from]!;
  let capturedType: ChessPieceType | undefined;
  if (matched.isEnPassant) {
    capturedType = "p";
  } else {
    capturedType = state.board[matched.to]?.type;
  }

  const nextBoard = applyMoveToBoardRaw(state.board, matched);
  const nextTurn = opponentColor(state.turn);
  const nextCastling = nextCastlingRights(state.castling, matched, moving);

  // En passant target if pawn advanced 2 squares
  let nextEnPassant: number | null = null;
  if (moving.type === "p" && Math.abs(matched.to - matched.from) === 16) {
    nextEnPassant = (matched.from + matched.to) / 2;
  }

  const nextHalfmove = moving.type === "p" || matched.isCapture ? 0 : state.halfmoveClock + 1;
  const nextFullmove = state.turn === "black" ? state.fullmoveNumber + 1 : state.fullmoveNumber;

  const oppInCheck = isKingInCheck(nextBoard, nextTurn);
  const oppLegalMoves = getLegalMovesFromPosition(nextBoard, nextTurn, nextCastling, nextEnPassant);

  const isCheckmate = oppLegalMoves.length === 0 && oppInCheck;
  const isStalemate = oppLegalMoves.length === 0 && !oppInCheck;

  const sig = positionSignature(nextBoard, nextTurn, nextCastling, nextEnPassant);
  const nextPosCounts: Record<string, number> = {
    ...state.positionCounts,
    [sig]: (state.positionCounts[sig] ?? 0) + 1,
  };

  const san = buildSan(state, matched, allLegal, moving, oppInCheck, isCheckmate);
  const historyEntry: ChessHistoryEntry = {
    ply: state.history.length + 1,
    color: state.turn,
    from: matched.from,
    to: matched.to,
    san,
    piece: moving.type,
    ...(capturedType ? { captured: capturedType } : {}),
    ...(matched.promotion ? { promotion: matched.promotion } : {}),
    ...(matched.castle ? { castle: matched.castle } : {}),
  };

  const capturedByWhite =
    capturedType && state.turn === "white"
      ? [...state.capturedByWhite, capturedType]
      : [...state.capturedByWhite];
  const capturedByBlack =
    capturedType && state.turn === "black"
      ? [...state.capturedByBlack, capturedType]
      : [...state.capturedByBlack];

  let phase: "playing" | "finished" = "playing";
  let winner: ChessColor | null = null;
  let isDraw = false;
  let winReason: ChessWinReason | null = null;
  let turnNotice = oppInCheck
    ? `${nextTurn === "white" ? "White" : "Black"} is in CHECK! (${san})`
    : `${state.turn === "white" ? "White" : "Black"} played ${san}`;

  if (isCheckmate) {
    phase = "finished";
    winner = state.turn;
    winReason = "checkmate";
    turnNotice = `Checkmate! ${state.turn === "white" ? "White" : "Black"} wins (${san})!`;
  } else if (isStalemate) {
    phase = "finished";
    isDraw = true;
    winReason = "stalemate";
    turnNotice = "Draw by Stalemate!";
  } else if (isInsufficientMaterial(nextBoard)) {
    phase = "finished";
    isDraw = true;
    winReason = "insufficient_material";
    turnNotice = "Draw by Insufficient Material!";
  } else if ((nextPosCounts[sig] ?? 0) >= 3) {
    phase = "finished";
    isDraw = true;
    winReason = "threefold_repetition";
    turnNotice = "Draw by Threefold Repetition!";
  } else if (nextHalfmove >= 100) {
    phase = "finished";
    isDraw = true;
    winReason = "fifty_move_rule";
    turnNotice = "Draw by 50-Move Rule!";
  }

  return {
    board: nextBoard,
    turn: nextTurn,
    castling: nextCastling,
    enPassantSquare: nextEnPassant,
    halfmoveClock: nextHalfmove,
    fullmoveNumber: nextFullmove,
    phase,
    inCheck: oppInCheck,
    winner,
    isDraw,
    winReason,
    lastMove: historyEntry,
    history: [...state.history, historyEntry],
    capturedByWhite,
    capturedByBlack,
    positionCounts: nextPosCounts,
    turnNotice,
  };
}

/** Computes material points for both sides (P=1, N=3, B=3, R=5, Q=9). */
export function computeMaterial(board: readonly (ChessPiece | null)[]): {
  white: number;
  black: number;
} {
  let white = 0;
  let black = 0;
  for (let i = 0; i < 64; i++) {
    const p = board[i];
    if (!p) continue;
    const val = PIECE_VALUES[p.type];
    if (p.color === "white") white += val;
    else black += val;
  }
  return { white, black };
}

/** Standard K=32 ELO update supporting Win (1), Draw (0.5), Loss (0). */
export function calculateChessEloUpdate(
  whiteElo: number,
  blackElo: number,
  whiteScore: 0 | 0.5 | 1,
): { newWhiteElo: number; newBlackElo: number; whiteDelta: number; blackDelta: number } {
  const k = 32;
  const expectedWhite = 1 / (1 + 10 ** ((blackElo - whiteElo) / 400));
  const whiteDelta = Math.round(k * (whiteScore - expectedWhite));
  const blackDelta = whiteDelta === 0 ? 0 : -whiteDelta;
  return {
    newWhiteElo: Math.max(100, whiteElo + whiteDelta),
    newBlackElo: Math.max(100, blackElo + blackDelta),
    whiteDelta,
    blackDelta,
  };
}

// ============================================================================
// 3-TIER CHESS NPC ENGINE (Beginner, Professional, Guru)
// Alpha-Beta Minimax + Quiescence Search + Piece-Square Tables
// ============================================================================

export type ChessBotProfile = "beginner" | "professional" | "guru";

export interface ChessBotProfileInfo {
  readonly id: ChessBotProfile;
  readonly icon: string;
  readonly defaultName: string;
  readonly tier: number;
}

export const CHESS_BOT_PROFILES: readonly ChessBotProfileInfo[] = [
  { id: "beginner", icon: "🐣", defaultName: "Beginner", tier: 1 },
  { id: "professional", icon: "💼", defaultName: "Professional", tier: 2 },
  { id: "guru", icon: "🧠", defaultName: "Guru", tier: 3 },
] as const;

export const CHESS_BOT_PROFILE_IDS: readonly ChessBotProfile[] = CHESS_BOT_PROFILES.map(
  (p) => p.id,
);

export function pickRandomChessBotProfile(rng: () => number = Math.random): ChessBotProfile {
  const idx = Math.floor(rng() * CHESS_BOT_PROFILE_IDS.length);
  return CHESS_BOT_PROFILE_IDS[idx] ?? "professional";
}

export function getChessBotProfileInfo(profile: ChessBotProfile): ChessBotProfileInfo {
  return CHESS_BOT_PROFILES.find((p) => p.id === profile) ?? CHESS_BOT_PROFILES[1]!;
}

const CP_VALUE: Record<ChessPieceType, number> = {
  p: 100,
  n: 320,
  b: 330,
  r: 500,
  q: 900,
  k: 20_000,
};

// Piece-square tables from White's perspective (index 0 = a8, 63 = h1)
const PST_PAWN = [
  0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10,
  27, 27, 10, 5, 5, 0, 0, 0, 24, 24, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10,
  10, 5, 0, 0, 0, 0, 0, 0, 0, 0,
];

const PST_KNIGHT = [
  -50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0,
  -30, -30, 5, 15, 22, 22, 15, 5, -30, -30, 0, 15, 22, 22, 15, 0, -30, -30, 5, 12, 15, 15, 12, 5,
  -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50,
];

const PST_BISHOP = [
  -20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 6, 10, 10, 6, 0, -10,
  -10, 5, 6, 12, 12, 6, 5, -10, -10, 0, 10, 12, 12, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10,
  -10, 6, 0, 0, 0, 0, 6, -10, -20, -10, -10, -10, -10, -10, -10, -20,
];

const PST_ROOK = [
  0, 0, 0, 0, 0, 0, 0, 0, 6, 12, 12, 12, 12, 12, 12, 6, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0,
  0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 6,
  6, 0, 0, 0,
];

const PST_QUEEN = [
  -20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5,
  0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0,
  -10, -20, -10, -10, -5, -5, -10, -10, -20,
];

const PST_KING_MID = [
  -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40,
  -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30,
  -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 32, 10, 0, 0,
  10, 32, 20,
];

const PST_KING_END = [
  -50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30,
  20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10,
  20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50,
];

function evaluateBoardCentipawns(
  board: readonly (ChessPiece | null)[],
  perspective: ChessColor,
): number {
  let whiteScore = 0;
  let blackScore = 0;
  let nonPawnMaterial = 0;
  let whiteBishops = 0;
  let blackBishops = 0;

  for (let i = 0; i < 64; i++) {
    const p = board[i];
    if (!p || p.type === "p" || p.type === "k") continue;
    nonPawnMaterial += CP_VALUE[p.type];
  }
  const isEndgame = nonPawnMaterial <= 2600;

  for (let i = 0; i < 64; i++) {
    const p = board[i];
    if (!p) continue;
    // Mirror rank for Black pieces so PST tables apply symmetrically
    const pstIdx = p.color === "white" ? i : (7 - Math.floor(i / 8)) * 8 + (i % 8);
    let bonus = 0;
    if (p.type === "p") bonus = PST_PAWN[pstIdx]!;
    else if (p.type === "n") bonus = PST_KNIGHT[pstIdx]!;
    else if (p.type === "b") {
      bonus = PST_BISHOP[pstIdx]!;
      if (p.color === "white") whiteBishops += 1;
      else blackBishops += 1;
    } else if (p.type === "r") bonus = PST_ROOK[pstIdx]!;
    else if (p.type === "q") bonus = PST_QUEEN[pstIdx]!;
    else bonus = isEndgame ? PST_KING_END[pstIdx]! : PST_KING_MID[pstIdx]!;

    const total = CP_VALUE[p.type] + bonus;
    if (p.color === "white") whiteScore += total;
    else blackScore += total;
  }

  // Bishop pair bonus
  if (whiteBishops >= 2) whiteScore += 30;
  if (blackBishops >= 2) blackScore += 30;

  return perspective === "white" ? whiteScore - blackScore : blackScore - whiteScore;
}

/** MVV-LVA move ordering for super fast Alpha-Beta cutoffs! */
function orderMoves(board: readonly (ChessPiece | null)[], moves: ChessMove[]): ChessMove[] {
  return [...moves].sort((a, b) => {
    const scoreOf = (m: ChessMove): number => {
      let s = 0;
      if (m.promotion) s += CP_VALUE[m.promotion];
      if (m.castle) s += 60;
      if (m.isCapture) {
        const victim = m.isEnPassant ? "p" : (board[m.to]?.type ?? "p");
        const attacker = board[m.from]?.type ?? "p";
        s += 10 * CP_VALUE[victim] - CP_VALUE[attacker];
      }
      return s;
    };
    return scoreOf(b) - scoreOf(a);
  });
}

function quiescence(
  board: readonly (ChessPiece | null)[],
  turn: ChessColor,
  castling: ChessCastlingRights,
  enPassant: number | null,
  alpha: number,
  beta: number,
  qDepth: number,
): number {
  const standPat = evaluateBoardCentipawns(board, turn);
  if (standPat >= beta) return standPat;
  let a = Math.max(alpha, standPat);
  if (qDepth <= 0) return a;

  const legal = getLegalMovesFromPosition(board, turn, castling, enPassant);
  const tactical = orderMoves(
    board,
    legal.filter((m) => m.isCapture || m.promotion !== undefined),
  );

  let best = standPat;
  for (const m of tactical) {
    const moving = board[m.from]!;
    const nextB = applyMoveToBoardRaw(board, m);
    const nextC = nextCastlingRights(castling, m, moving);
    const score = -quiescence(nextB, opponentColor(turn), nextC, null, -beta, -a, qDepth - 1);
    if (score > best) best = score;
    if (score >= beta) return best;
    if (score > a) a = score;
  }
  return best;
}

function negamax(
  board: readonly (ChessPiece | null)[],
  turn: ChessColor,
  castling: ChessCastlingRights,
  enPassant: number | null,
  depth: number,
  alpha: number,
  beta: number,
  ply: number,
  useQuiescence: boolean,
): number {
  const legal = getLegalMovesFromPosition(board, turn, castling, enPassant);
  if (legal.length === 0) {
    if (isKingInCheck(board, turn)) {
      // Checkmate — prefer fastest forced mate!
      return -100_000 + ply * 10;
    }
    return 0; // Stalemate
  }

  if (depth <= 0) {
    return useQuiescence
      ? quiescence(board, turn, castling, enPassant, alpha, beta, 3)
      : evaluateBoardCentipawns(board, turn);
  }

  const ordered = orderMoves(board, legal);
  let a = alpha;
  let best = Number.NEGATIVE_INFINITY;

  for (const m of ordered) {
    const moving = board[m.from]!;
    const nextB = applyMoveToBoardRaw(board, m);
    const nextC = nextCastlingRights(castling, m, moving);
    const nextEp =
      moving.type === "p" && Math.abs(m.to - m.from) === 16 ? (m.from + m.to) / 2 : null;

    const score = -negamax(
      nextB,
      opponentColor(turn),
      nextC,
      nextEp,
      depth - 1,
      -beta,
      -a,
      ply + 1,
      useQuiescence,
    );
    if (score > best) best = score;
    if (score > a) a = score;
    if (a >= beta) break;
  }

  return best;
}

/**
 * Selects a legal chess move for the active player at the chosen NPC tier:
 * - beginner: 1-ply with casual variance / occasional loose moves
 * - professional: depth-2 Alpha-Beta minimax with center control, development & tactics
 * - guru: depth-3 Alpha-Beta minimax + Quiescence capture search + Mate hunting
 */
export function chooseChessBotMove(
  state: ChessBoardState,
  profile: ChessBotProfile = "professional",
  rng: () => number = Math.random,
): ChessMove | null {
  if (state.phase === "finished") return null;
  const legal = getLegalChessMoves(state);
  if (legal.length === 0) return null;
  if (legal.length === 1) return legal[0]!;

  const ordered = orderMoves(state.board, legal);
  const depth = profile === "guru" ? 3 : profile === "professional" ? 2 : 1;
  const useQuiescence = profile === "guru";

  const scored: Array<{ move: ChessMove; score: number }> = [];
  let alpha = -200_000;
  const beta = 200_000;

  for (const m of ordered) {
    const moving = state.board[m.from]!;
    const nextB = applyMoveToBoardRaw(state.board, m);
    const nextC = nextCastlingRights(state.castling, m, moving);
    const nextEp =
      moving.type === "p" && Math.abs(m.to - m.from) === 16 ? (m.from + m.to) / 2 : null;

    // Keep a 10cp margin below alpha so genuine near-ties are accurately scored while fail-low moves stay strictly below!
    const childBeta = profile === "guru" ? -(alpha - 10) : beta;
    const score = -negamax(
      nextB,
      opponentColor(state.turn),
      nextC,
      nextEp,
      depth - 1,
      -beta,
      childBeta,
      1,
      useQuiescence,
    );

    scored.push({ move: m, score });
    if (profile === "guru" && score > alpha) {
      alpha = score;
    }
  }

  scored.sort((a, b) => b.score - a.score);

  if (profile === "beginner") {
    // Casual play: 45% picks randomly from top 6 legal moves, else picks from top 2
    if (rng() < 0.45) {
      const pool = scored.slice(0, Math.min(6, scored.length));
      return pool[Math.floor(rng() * pool.length)]!.move;
    }
    const pool = scored.slice(0, Math.min(2, scored.length));
    return pool[Math.floor(rng() * pool.length)]!.move;
  }

  if (profile === "professional") {
    // Pick best move or near-equal tactical alternative within 18 centipawns
    const bestScore = scored[0]!.score;
    const nearBest = scored.filter((s) => s.score >= bestScore - 18);
    return nearBest[Math.floor(rng() * nearBest.length)]!.move;
  }

  // Guru: ruthless optimal play (only randomize among exact ties within 4 centipawns)
  const bestScore = scored[0]!.score;
  const ties = scored.filter((s) => s.score >= bestScore - 4);
  return ties[Math.floor(rng() * ties.length)]!.move;
}
