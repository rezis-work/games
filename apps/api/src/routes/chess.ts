import { randomInt } from "node:crypto";
import {
  type CasinoDatabase,
  type ChessMatchRow,
  and,
  chessMatches,
  chessStats,
  desc,
  eq,
  friendships,
  inArray,
  ledgerEntries,
  or,
  sql,
  users,
  wallets,
} from "@casino/db";
import {
  type ChessBoardState,
  type ChessBotProfile,
  type ChessColor,
  type ChessMove,
  type ChessWinReason,
  DEFAULT_CHESS_WAGER,
  applyChessMove,
  calculateChessEloUpdate,
  chooseChessBotMove,
  computeMaterial,
  createInitialChessState,
  getChessBotProfileInfo,
  getLegalChessMoves,
  pickRandomChessBotProfile,
} from "@casino/game-chess/logic";
import { CHESS_MANIFEST } from "@casino/game-chess/manifest";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { resolveAuthenticatedUser } from "../security.js";
import type { LiveBetHub } from "../ws.js";

const createMatchSchema = z.object({
  friendUserId: z.string().uuid(),
  wager: z
    .number()
    .int()
    .min(CHESS_MANIFEST.minBet)
    .max(CHESS_MANIFEST.maxBet)
    .default(DEFAULT_CHESS_WAGER),
});

const chessBotProfileSchema = z.enum(["random", "beginner", "professional", "guru"]);

const createBotMatchSchema = z.object({
  botProfile: chessBotProfileSchema.optional(),
  playAs: z.enum(["white", "black", "random"]).optional(),
});

const stakeSchema = z.object({
  wager: z.number().int().min(CHESS_MANIFEST.minBet).max(CHESS_MANIFEST.maxBet),
});

const readySchema = z.object({
  ready: z.boolean(),
});

const moveSchema = z.object({
  from: z.number().int().min(0).max(63),
  to: z.number().int().min(0).max(63),
  promotion: z.enum(["q", "r", "b", "n"]).optional(),
});

function secureRandomFloat(): number {
  return randomInt(0, 1_000_000) / 1_000_000;
}

function resolveChessBotProfile(input?: z.infer<typeof chessBotProfileSchema>): ChessBotProfile {
  if (!input || input === "random") {
    return pickRandomChessBotProfile(secureRandomFloat);
  }
  return input;
}

function participantIds(row: Pick<ChessMatchRow, "whiteUserId" | "blackUserId">): string[] {
  return [row.whiteUserId, row.blackUserId].filter((id): id is string => Boolean(id));
}

function isParticipant(
  row: Pick<ChessMatchRow, "whiteUserId" | "blackUserId">,
  userId: string,
): boolean {
  return row.whiteUserId === userId || row.blackUserId === userId;
}

export interface ChessPlayerView {
  readonly id: string;
  readonly username: string;
  readonly elo: number;
  readonly wins: number;
  readonly losses: number;
  readonly draws: number;
  readonly online: boolean;
}

export interface ChessMatchView {
  readonly id: string;
  readonly status: "invited" | "negotiating" | "playing" | "finished" | "declined" | "closed";
  readonly isBotMatch: boolean;
  readonly botProfile: ChessBotProfile | null;
  readonly wager: number;
  readonly proposedByUserId: string;
  readonly white: ChessPlayerView;
  readonly black: ChessPlayerView;
  readonly whiteReady: boolean;
  readonly blackReady: boolean;
  readonly whiteRematch: boolean;
  readonly blackRematch: boolean;
  readonly whiteScore: number;
  readonly blackScore: number;
  readonly draws: number;
  readonly gamesPlayed: number;
  readonly boardState: ChessBoardState | null;
  readonly legalMoves: readonly ChessMove[];
  readonly material: { readonly white: number; readonly black: number } | null;
  readonly winnerUserId: string | null;
  readonly winReason: ChessWinReason | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

async function hydrateMatch(
  db: CasinoDatabase,
  hub: LiveBetHub,
  row: ChessMatchRow,
): Promise<ChessMatchView> {
  const playerIds = participantIds(row);
  const [userRows, statsRows] =
    playerIds.length > 0
      ? await Promise.all([
          db
            .select({ id: users.id, username: users.username })
            .from(users)
            .where(inArray(users.id, playerIds)),
          db.select().from(chessStats).where(inArray(chessStats.userId, playerIds)),
        ])
      : [[], []];

  const userMap = new Map(userRows.map((u) => [u.id, u.username]));
  const statsMap = new Map(statsRows.map((s) => [s.userId, s]));

  const botProfile = (row.botProfile as ChessBotProfile | null) ?? null;
  const botInfo = botProfile ? getChessBotProfileInfo(botProfile) : null;
  const botElo = botProfile === "guru" ? 1950 : botProfile === "professional" ? 1500 : 950;

  const buildPlayer = (id: string | null, isWhiteSide: boolean): ChessPlayerView => {
    if (!id) {
      if (!row.isBotMatch) {
        return {
          id: "open",
          username: "🔗 Open Play Link",
          elo: 1200,
          wins: 0,
          losses: 0,
          draws: 0,
          online: false,
        };
      }
      return {
        id: "bot",
        username: botInfo ? `${botInfo.icon} ${botInfo.defaultName} Bot` : "🤖 Chess Bot",
        elo: botElo,
        wins: isWhiteSide ? row.whiteScore : row.blackScore,
        losses: isWhiteSide ? row.blackScore : row.whiteScore,
        draws: row.draws,
        online: true,
      };
    }
    const st = statsMap.get(id);
    return {
      id,
      username: userMap.get(id) ?? "player",
      elo: st?.elo ?? 1200,
      wins: st?.wins ?? 0,
      losses: st?.losses ?? 0,
      draws: st?.draws ?? 0,
      online: hub.isOnline(id),
    };
  };

  const board = (row.boardState as ChessBoardState | null) ?? null;
  const legalMoves = board && row.status === "playing" ? getLegalChessMoves(board) : [];
  const material = board ? computeMaterial(board.board) : null;

  return {
    id: row.id,
    status: row.status as ChessMatchView["status"],
    isBotMatch: row.isBotMatch,
    botProfile,
    wager: row.wager,
    proposedByUserId: row.proposedByUserId,
    white: buildPlayer(row.whiteUserId, true),
    black: buildPlayer(row.blackUserId, false),
    whiteReady: row.whiteReady,
    blackReady: row.blackReady,
    whiteRematch: row.whiteRematch,
    blackRematch: row.blackRematch,
    whiteScore: row.whiteScore,
    blackScore: row.blackScore,
    draws: row.draws,
    gamesPlayed: row.gamesPlayed,
    boardState: board,
    legalMoves,
    material,
    winnerUserId: row.winnerUserId,
    winReason: (row.winReason as ChessWinReason | null) ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function runChessBotReplyIfNeeded(
  board: ChessBoardState,
  row: Pick<ChessMatchRow, "isBotMatch" | "botProfile" | "whiteUserId" | "blackUserId">,
): ChessBoardState {
  if (!row.isBotMatch || board.phase === "finished") return board;
  const botColor: ChessColor = row.whiteUserId === null ? "white" : "black";
  if (board.turn !== botColor) return board;

  const profile = (row.botProfile as ChessBotProfile) ?? "professional";
  const botMove = chooseChessBotMove(board, profile, secureRandomFloat);
  if (!botMove) return board;
  return applyChessMove(board, botMove);
}

async function settleCompletedChessMatch(params: {
  db: CasinoDatabase;
  hub: LiveBetHub;
  match: ChessMatchRow;
  finalBoard: ChessBoardState;
  overrideWinnerColor?: ChessColor;
}): Promise<{
  updatedMatch: ChessMatchRow;
  whiteBalance: number;
  blackBalance: number;
}> {
  const { db, hub, match, finalBoard, overrideWinnerColor } = params;
  const isDraw = overrideWinnerColor ? false : finalBoard.isDraw;
  const winnerColor: ChessColor | null = overrideWinnerColor ?? finalBoard.winner;
  const winReason: ChessWinReason = overrideWinnerColor
    ? "forfeit"
    : (finalBoard.winReason ?? (isDraw ? "stalemate" : "checkmate"));

  // Free $0 NPC practice match: update series score without touching wallets/ELO!
  if (match.isBotMatch || !match.whiteUserId || !match.blackUserId) {
    const winnerUserId =
      !isDraw && winnerColor
        ? winnerColor === "white"
          ? match.whiteUserId
          : match.blackUserId
        : null;
    const [updatedMatch] = await db
      .update(chessMatches)
      .set({
        status: "finished",
        boardState: finalBoard,
        winnerUserId,
        winReason,
        whiteScore: match.whiteScore + (!isDraw && winnerColor === "white" ? 1 : 0),
        blackScore: match.blackScore + (!isDraw && winnerColor === "black" ? 1 : 0),
        draws: match.draws + (isDraw ? 1 : 0),
        gamesPlayed: match.gamesPlayed + 1,
        whiteReady: match.whiteUserId === null,
        blackReady: match.blackUserId === null,
        whiteRematch: match.whiteUserId === null,
        blackRematch: match.blackUserId === null,
        finishedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(chessMatches.id, match.id))
      .returning();

    return { updatedMatch: updatedMatch!, whiteBalance: 0, blackBalance: 0 };
  }

  const whiteId = match.whiteUserId;
  const blackId = match.blackUserId;
  const winnerUserId =
    !isDraw && winnerColor ? (winnerColor === "white" ? whiteId : blackId) : null;
  const pot = match.wager * 2;
  const orderedIds = [whiteId, blackId].sort();

  const settled = await db.transaction(async (tx) => {
    const lockedWallets = await tx
      .select()
      .from(wallets)
      .where(inArray(wallets.userId, orderedIds))
      .for("update");
    const wMap = new Map(lockedWallets.map((w) => [w.userId, w]));
    const wW = wMap.get(whiteId);
    const bW = wMap.get(blackId);
    if (!wW || !bW) throw new Error("Player wallet not found during chess settlement");

    let whiteBalance = wW.balance;
    let blackBalance = bW.balance;

    if (isDraw) {
      whiteBalance += match.wager;
      blackBalance += match.wager;
      await tx
        .update(wallets)
        .set({ balance: whiteBalance, updatedAt: new Date() })
        .where(eq(wallets.id, wW.id));
      await tx
        .update(wallets)
        .set({ balance: blackBalance, updatedAt: new Date() })
        .where(eq(wallets.id, bW.id));
      await tx.insert(ledgerEntries).values([
        {
          walletId: wW.id,
          userId: whiteId,
          type: "CHESS_DRAW_REFUND",
          amount: match.wager,
          balanceAfter: whiteBalance,
          roundId: match.id,
        },
        {
          walletId: bW.id,
          userId: blackId,
          type: "CHESS_DRAW_REFUND",
          amount: match.wager,
          balanceAfter: blackBalance,
          roundId: match.id,
        },
      ]);
    } else if (winnerUserId) {
      const winWallet = wMap.get(winnerUserId)!;
      const nextBal = winWallet.balance + pot;
      await tx
        .update(wallets)
        .set({ balance: nextBal, updatedAt: new Date() })
        .where(eq(wallets.id, winWallet.id));
      await tx.insert(ledgerEntries).values({
        walletId: winWallet.id,
        userId: winnerUserId,
        type: "CHESS_WIN",
        amount: pot,
        balanceAfter: nextBal,
        roundId: match.id,
      });
      if (winnerUserId === whiteId) whiteBalance = nextBal;
      else blackBalance = nextBal;
    }

    await tx
      .insert(chessStats)
      .values([{ userId: whiteId }, { userId: blackId }])
      .onConflictDoNothing();

    const statRows = await tx
      .select()
      .from(chessStats)
      .where(inArray(chessStats.userId, orderedIds))
      .for("update");
    const sMap = new Map(statRows.map((s) => [s.userId, s]));
    const wStat = sMap.get(whiteId)!;
    const bStat = sMap.get(blackId)!;

    const wScoreVal: 0 | 0.5 | 1 = isDraw ? 0.5 : winnerColor === "white" ? 1 : 0;
    const eloRes = calculateChessEloUpdate(wStat.elo, bStat.elo, wScoreVal);

    if (isDraw) {
      await tx
        .update(chessStats)
        .set({
          elo: eloRes.newWhiteElo,
          draws: wStat.draws + 1,
          totalWagered: wStat.totalWagered + match.wager,
          updatedAt: new Date(),
        })
        .where(eq(chessStats.userId, whiteId));
      await tx
        .update(chessStats)
        .set({
          elo: eloRes.newBlackElo,
          draws: bStat.draws + 1,
          totalWagered: bStat.totalWagered + match.wager,
          updatedAt: new Date(),
        })
        .where(eq(chessStats.userId, blackId));
    } else if (winnerColor === "white") {
      const nextStreak = wStat.winStreak + 1;
      await tx
        .update(chessStats)
        .set({
          elo: eloRes.newWhiteElo,
          wins: wStat.wins + 1,
          winStreak: nextStreak,
          bestStreak: Math.max(wStat.bestStreak, nextStreak),
          netProfit: wStat.netProfit + match.wager,
          totalWagered: wStat.totalWagered + match.wager,
          updatedAt: new Date(),
        })
        .where(eq(chessStats.userId, whiteId));
      await tx
        .update(chessStats)
        .set({
          elo: eloRes.newBlackElo,
          losses: bStat.losses + 1,
          winStreak: 0,
          netProfit: bStat.netProfit - match.wager,
          totalWagered: bStat.totalWagered + match.wager,
          updatedAt: new Date(),
        })
        .where(eq(chessStats.userId, blackId));
    } else {
      const nextStreak = bStat.winStreak + 1;
      await tx
        .update(chessStats)
        .set({
          elo: eloRes.newBlackElo,
          wins: bStat.wins + 1,
          winStreak: nextStreak,
          bestStreak: Math.max(bStat.bestStreak, nextStreak),
          netProfit: bStat.netProfit + match.wager,
          totalWagered: bStat.totalWagered + match.wager,
          updatedAt: new Date(),
        })
        .where(eq(chessStats.userId, blackId));
      await tx
        .update(chessStats)
        .set({
          elo: eloRes.newWhiteElo,
          losses: wStat.losses + 1,
          winStreak: 0,
          netProfit: wStat.netProfit - match.wager,
          totalWagered: wStat.totalWagered + match.wager,
          updatedAt: new Date(),
        })
        .where(eq(chessStats.userId, whiteId));
    }

    const [updatedMatch] = await tx
      .update(chessMatches)
      .set({
        status: "finished",
        boardState: finalBoard,
        winnerUserId,
        winReason,
        whiteScore: match.whiteScore + (!isDraw && winnerColor === "white" ? 1 : 0),
        blackScore: match.blackScore + (!isDraw && winnerColor === "black" ? 1 : 0),
        draws: match.draws + (isDraw ? 1 : 0),
        gamesPlayed: match.gamesPlayed + 1,
        whiteReady: false,
        blackReady: false,
        whiteRematch: false,
        blackRematch: false,
        finishedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(chessMatches.id, match.id))
      .returning();

    return { updatedMatch: updatedMatch!, whiteBalance, blackBalance };
  });

  hub.sendToUser(whiteId, { type: "wallet:update", balance: settled.whiteBalance });
  hub.sendToUser(blackId, { type: "wallet:update", balance: settled.blackBalance });

  if (winnerUserId) {
    const [winnerRow] = await db
      .select({ username: users.username })
      .from(users)
      .where(eq(users.id, winnerUserId))
      .limit(1);
    if (winnerRow) {
      hub.publishBet({
        roundId: `${match.id}-${settled.updatedMatch.gamesPlayed}`,
        username: winnerRow.username,
        gameSlug: "chess",
        wager: match.wager,
        payout: pot,
        multiplier: 2,
        status: "won",
        createdAt: new Date().toISOString(),
      });
    }
  }

  return settled;
}

export function registerChessRoutes(
  app: FastifyInstance,
  db: CasinoDatabase,
  hub: LiveBetHub,
): void {
  // Public Chess ELO Leaderboard
  app.get("/api/chess/leaderboard", async (_request, reply) => {
    const rows = await db
      .select({
        userId: chessStats.userId,
        username: users.username,
        elo: chessStats.elo,
        wins: chessStats.wins,
        losses: chessStats.losses,
        draws: chessStats.draws,
        winStreak: chessStats.winStreak,
        bestStreak: chessStats.bestStreak,
        netProfit: chessStats.netProfit,
        totalWagered: chessStats.totalWagered,
      })
      .from(chessStats)
      .innerJoin(users, eq(chessStats.userId, users.id))
      .orderBy(desc(chessStats.elo), desc(chessStats.wins), desc(chessStats.netProfit))
      .limit(50);

    return reply.send({
      leaderboard: rows.map((r, idx) => {
        const games = r.wins + r.losses + r.draws;
        return {
          rank: idx + 1,
          ...r,
          gamesPlayed: games,
          winRate: games > 0 ? Math.round((r.wins / games) * 1000) / 10 : 0,
          online: hub.isOnline(r.userId),
        };
      }),
    });
  });

  // List my active/pending/recent Chess matches
  app.get("/api/chess/matches", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const rows = await db
      .select()
      .from(chessMatches)
      .where(or(eq(chessMatches.whiteUserId, me.id), eq(chessMatches.blackUserId, me.id)))
      .orderBy(desc(chessMatches.updatedAt))
      .limit(20);

    const matches = await Promise.all(rows.map((r) => hydrateMatch(db, hub, r)));
    return reply.send({ matches });
  });

  // Fetch single Chess match
  app.get("/api/chess/matches/:id", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const { id } = request.params as { id: string };
    const [row] = await db.select().from(chessMatches).where(eq(chessMatches.id, id)).limit(1);
    if (!row || !isParticipant(row, me.id)) {
      return reply.code(404).send({ error: "Chess match not found" });
    }

    return reply.send({ match: await hydrateMatch(db, hub, row) });
  });

  // Instant $0 Free Practice Chess match vs 3-tier NPC Bot (Beginner / Professional / Guru / Random)
  app.post("/api/chess/matches/bot", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const parsed = createBotMatchSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid bot difficulty options" });
    }

    const resolvedProfile = resolveChessBotProfile(parsed.data.botProfile);
    const playAsInput = parsed.data.playAs ?? "white";
    const humanColor: ChessColor =
      playAsInput === "random" ? (randomInt(0, 2) === 0 ? "white" : "black") : playAsInput;

    const whiteUserId = humanColor === "white" ? me.id : null;
    const blackUserId = humanColor === "black" ? me.id : null;

    let board = createInitialChessState();
    board = runChessBotReplyIfNeeded(board, {
      isBotMatch: true,
      botProfile: resolvedProfile,
      whiteUserId,
      blackUserId,
    });

    const [created] = await db
      .insert(chessMatches)
      .values({
        whiteUserId,
        blackUserId,
        isBotMatch: true,
        botProfile: resolvedProfile,
        status: "playing",
        wager: 0,
        proposedByUserId: me.id,
        whiteReady: true,
        blackReady: true,
        whiteRematch: whiteUserId === null,
        blackRematch: blackUserId === null,
        boardState: board,
      })
      .returning();

    const match = await hydrateMatch(db, hub, created!);
    hub.sendToUsers(participantIds(created!), { type: "chess:match", match });
    return reply.code(201).send({ match });
  });

  // Challenge an accepted friend ($50 default stake)
  app.post("/api/chess/matches", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const parsed = createMatchSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid challenge payload (min $1, max $10,000)" });
    }

    const { friendUserId, wager } = parsed.data;
    if (friendUserId === me.id) {
      return reply.code(400).send({ error: "You cannot challenge yourself" });
    }

    const [rel] = await db
      .select()
      .from(friendships)
      .where(
        and(
          eq(friendships.status, "accepted"),
          or(
            and(eq(friendships.requesterId, me.id), eq(friendships.addresseeId, friendUserId)),
            and(eq(friendships.requesterId, friendUserId), eq(friendships.addresseeId, me.id)),
          ),
        ),
      )
      .limit(1);
    if (!rel) {
      return reply.code(403).send({ error: "You must be friends before challenging this player" });
    }

    const [created] = await db
      .insert(chessMatches)
      .values({
        whiteUserId: me.id,
        blackUserId: friendUserId,
        status: "invited",
        wager,
        proposedByUserId: me.id,
      })
      .returning();

    const match = await hydrateMatch(db, hub, created!);
    hub.sendToUser(friendUserId, { type: "chess:invite", match });
    hub.sendToUsers([me.id, friendUserId], { type: "chess:match", match });
    return reply.code(201).send({ match });
  });

  // Accept invite
  app.post("/api/chess/matches/:id/accept", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });
    const { id } = request.params as { id: string };

    const [row] = await db.select().from(chessMatches).where(eq(chessMatches.id, id)).limit(1);
    if (!row || row.blackUserId !== me.id) {
      return reply.code(404).send({ error: "Chess invite not found" });
    }
    if (row.status !== "invited") {
      return reply.code(409).send({ error: "Invite is no longer pending" });
    }

    const [updated] = await db
      .update(chessMatches)
      .set({ status: "negotiating", updatedAt: new Date() })
      .where(eq(chessMatches.id, id))
      .returning();

    const match = await hydrateMatch(db, hub, updated!);
    hub.sendToUsers(participantIds(updated!), { type: "chess:match", match });
    return reply.send({ match });
  });

  // Decline or cancel invite
  app.post("/api/chess/matches/:id/decline", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });
    const { id } = request.params as { id: string };

    const [row] = await db.select().from(chessMatches).where(eq(chessMatches.id, id)).limit(1);
    if (!row || !isParticipant(row, me.id)) {
      return reply.code(404).send({ error: "Match not found" });
    }
    if (row.status !== "invited" && row.status !== "negotiating") {
      return reply.code(409).send({ error: "Match cannot be declined right now" });
    }

    const [updated] = await db
      .update(chessMatches)
      .set({ status: "declined", updatedAt: new Date() })
      .where(eq(chessMatches.id, id))
      .returning();

    const match = await hydrateMatch(db, hub, updated!);
    hub.sendToUsers(participantIds(updated!), { type: "chess:match", match });
    return reply.send({ match });
  });

  // Propose stake
  app.post("/api/chess/matches/:id/stake", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });
    const parsed = stakeSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Stake must be between $1.00 and $10,000.00" });
    }

    const { id } = request.params as { id: string };
    const [row] = await db.select().from(chessMatches).where(eq(chessMatches.id, id)).limit(1);
    if (!row || !isParticipant(row, me.id)) {
      return reply.code(404).send({ error: "Match not found" });
    }
    if (row.status !== "invited" && row.status !== "negotiating") {
      return reply.code(409).send({ error: "Stake can only be changed before the game starts" });
    }

    const [updated] = await db
      .update(chessMatches)
      .set({
        wager: parsed.data.wager,
        proposedByUserId: me.id,
        whiteReady: false,
        blackReady: false,
        updatedAt: new Date(),
      })
      .where(eq(chessMatches.id, id))
      .returning();

    const match = await hydrateMatch(db, hub, updated!);
    hub.sendToUsers(participantIds(updated!), { type: "chess:match", match });
    return reply.send({ match });
  });

  // Ready up -> escrows both stakes atomically and starts game!
  app.post("/api/chess/matches/:id/ready", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });
    const parsed = readySchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Invalid ready payload" });

    const { id } = request.params as { id: string };

    try {
      const outcome = await db.transaction(async (tx) => {
        await tx.execute(sql`SELECT id FROM chess_matches WHERE id = ${id} FOR UPDATE`);
        const [row] = await tx.select().from(chessMatches).where(eq(chessMatches.id, id)).limit(1);
        if (!row || !isParticipant(row, me.id)) {
          throw Object.assign(new Error("Match not found"), { statusCode: 404 });
        }
        if (row.status !== "negotiating") {
          throw Object.assign(new Error("Match is not in stake negotiation"), { statusCode: 409 });
        }

        const isWhite = row.whiteUserId === me.id;
        const nextWhiteReady = isWhite ? parsed.data.ready : row.whiteReady;
        const nextBlackReady = isWhite ? row.blackReady : parsed.data.ready;

        if (!(nextWhiteReady && nextBlackReady)) {
          const [updated] = await tx
            .update(chessMatches)
            .set({
              whiteReady: nextWhiteReady,
              blackReady: nextBlackReady,
              updatedAt: new Date(),
            })
            .where(eq(chessMatches.id, id))
            .returning();
          return { updated: updated!, balances: null as Record<string, number> | null };
        }

        if (!row.whiteUserId || !row.blackUserId) {
          throw Object.assign(new Error("Bot matches start immediately"), { statusCode: 400 });
        }

        const sortedIds = [row.whiteUserId, row.blackUserId].sort();
        const lockedWallets = await tx
          .select()
          .from(wallets)
          .where(inArray(wallets.userId, sortedIds))
          .for("update");
        const wMap = new Map(lockedWallets.map((w) => [w.userId, w]));

        for (const uid of sortedIds) {
          const w = wMap.get(uid);
          if (!w || w.balance < row.wager) {
            throw Object.assign(
              new Error("Insufficient balance for this stake — lower stake or claim +$1K faucet"),
              { statusCode: 400 },
            );
          }
        }

        const nextBalances: Record<string, number> = {};
        for (const uid of sortedIds) {
          const w = wMap.get(uid)!;
          const nextBal = w.balance - row.wager;
          nextBalances[uid] = nextBal;
          await tx
            .update(wallets)
            .set({ balance: nextBal, updatedAt: new Date() })
            .where(eq(wallets.id, w.id));
          await tx.insert(ledgerEntries).values({
            walletId: w.id,
            userId: uid,
            type: "CHESS_STAKE",
            amount: -row.wager,
            balanceAfter: nextBal,
            roundId: row.id,
          });
        }

        const [started] = await tx
          .update(chessMatches)
          .set({
            status: "playing",
            whiteReady: true,
            blackReady: true,
            whiteRematch: false,
            blackRematch: false,
            boardState: createInitialChessState(),
            winnerUserId: null,
            winReason: null,
            finishedAt: null,
            updatedAt: new Date(),
          })
          .where(eq(chessMatches.id, id))
          .returning();

        return { updated: started!, balances: nextBalances };
      });

      const match = await hydrateMatch(db, hub, outcome.updated);
      if (outcome.balances) {
        for (const [uid, bal] of Object.entries(outcome.balances)) {
          hub.sendToUser(uid, { type: "wallet:update", balance: bal });
        }
      }
      hub.sendToUsers(participantIds(outcome.updated), { type: "chess:match", match });
      return reply.send({
        match,
        ...(outcome.balances ? { balance: outcome.balances[me.id] } : {}),
      });
    } catch (err) {
      const code = (err as { statusCode?: number }).statusCode ?? 400;
      return reply.code(code).send({ error: err instanceof Error ? err.message : "Ready failed" });
    }
  });

  // Make a chess move (auto-runs NPC Bot response when playing vs Bot!)
  app.post("/api/chess/matches/:id/move", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const parsed = moveSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Invalid chess move" });

    const { id } = request.params as { id: string };
    const [row] = await db.select().from(chessMatches).where(eq(chessMatches.id, id)).limit(1);
    if (!row || !isParticipant(row, me.id)) {
      return reply.code(404).send({ error: "Match not found" });
    }
    if (row.status !== "playing" || !row.boardState) {
      return reply.code(409).send({ error: "Match is not active" });
    }

    const myColor: ChessColor = row.whiteUserId === me.id ? "white" : "black";
    const board = row.boardState as ChessBoardState;
    if (board.turn !== myColor) {
      return reply.code(403).send({ error: "Wait for your opponent's move" });
    }

    let nextBoard: ChessBoardState;
    try {
      nextBoard = applyChessMove(board, parsed.data);
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : "Illegal move" });
    }

    // If playing vs NPC Bot, automatically reply with the bot's move!
    nextBoard = runChessBotReplyIfNeeded(nextBoard, row);

    if (nextBoard.phase === "finished") {
      const settled = await settleCompletedChessMatch({
        db,
        hub,
        match: row,
        finalBoard: nextBoard,
      });
      const match = await hydrateMatch(db, hub, settled.updatedMatch);
      hub.sendToUsers(participantIds(row), { type: "chess:match", match });
      return reply.send({ match });
    }

    const [updated] = await db
      .update(chessMatches)
      .set({ boardState: nextBoard, updatedAt: new Date() })
      .where(eq(chessMatches.id, id))
      .returning();

    const match = await hydrateMatch(db, hub, updated!);
    hub.sendToUsers(participantIds(row), { type: "chess:match", match });
    return reply.send({ match });
  });

  // Forfeit / Resign active game
  app.post("/api/chess/matches/:id/forfeit", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });
    const { id } = request.params as { id: string };

    const [row] = await db.select().from(chessMatches).where(eq(chessMatches.id, id)).limit(1);
    if (!row || !isParticipant(row, me.id)) {
      return reply.code(404).send({ error: "Match not found" });
    }
    if (row.status !== "playing" || !row.boardState) {
      return reply.code(409).send({ error: "Only active matches can be resigned" });
    }

    const winnerColor: ChessColor = row.whiteUserId === me.id ? "black" : "white";
    const board = row.boardState as ChessBoardState;
    const finalBoard: ChessBoardState = {
      ...board,
      phase: "finished",
      winner: winnerColor,
      isDraw: false,
      winReason: "forfeit",
      turnNotice: `${me.username} resigned — ${winnerColor === "white" ? "White" : "Black"} wins!`,
    };

    const settled = await settleCompletedChessMatch({
      db,
      hub,
      match: row,
      finalBoard,
      overrideWinnerColor: winnerColor,
    });
    const match = await hydrateMatch(db, hub, settled.updatedMatch);
    hub.sendToUsers(participantIds(row), { type: "chess:match", match });
    return reply.send({ match });
  });

  // Request / Instant Rematch
  app.post("/api/chess/matches/:id/rematch", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });
    const { id } = request.params as { id: string };

    const [row] = await db.select().from(chessMatches).where(eq(chessMatches.id, id)).limit(1);
    if (!row || !isParticipant(row, me.id)) {
      return reply.code(404).send({ error: "Match not found" });
    }
    if (row.status !== "finished") {
      return reply.code(409).send({ error: "Rematch is only available after a game finishes" });
    }

    // 1-click instant rematch against NPC Bot!
    if (row.isBotMatch) {
      const nextBoard = runChessBotReplyIfNeeded(createInitialChessState(), row);
      const [restarted] = await db
        .update(chessMatches)
        .set({
          status: "playing",
          whiteReady: true,
          blackReady: true,
          whiteRematch: row.whiteUserId === null,
          blackRematch: row.blackUserId === null,
          boardState: nextBoard,
          winnerUserId: null,
          winReason: null,
          finishedAt: null,
          updatedAt: new Date(),
        })
        .where(eq(chessMatches.id, id))
        .returning();
      const match = await hydrateMatch(db, hub, restarted!);
      hub.sendToUsers(participantIds(restarted!), { type: "chess:match", match });
      return reply.send({ match });
    }

    const isWhite = row.whiteUserId === me.id;
    const nextWhiteRematch = isWhite ? true : row.whiteRematch;
    const nextBlackRematch = isWhite ? row.blackRematch : true;
    const bothWant = nextWhiteRematch && nextBlackRematch;

    const [updated] = await db
      .update(chessMatches)
      .set(
        bothWant
          ? {
              status: "negotiating",
              whiteReady: false,
              blackReady: false,
              whiteRematch: false,
              blackRematch: false,
              boardState: null,
              winnerUserId: null,
              winReason: null,
              updatedAt: new Date(),
            }
          : {
              whiteRematch: nextWhiteRematch,
              blackRematch: nextBlackRematch,
              updatedAt: new Date(),
            },
      )
      .where(eq(chessMatches.id, id))
      .returning();

    const match = await hydrateMatch(db, hub, updated!);
    hub.sendToUsers(participantIds(updated!), { type: "chess:match", match });
    return reply.send({ match });
  });

  // Finish match series cleanly
  app.post("/api/chess/matches/:id/finish", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });
    const { id } = request.params as { id: string };

    const [row] = await db.select().from(chessMatches).where(eq(chessMatches.id, id)).limit(1);
    if (!row || !isParticipant(row, me.id)) {
      return reply.code(404).send({ error: "Match not found" });
    }
    if (row.status === "playing") {
      return reply.code(409).send({ error: "Resign or complete the active game first" });
    }

    const [updated] = await db
      .update(chessMatches)
      .set({
        status: "closed",
        whiteRematch: false,
        blackRematch: false,
        updatedAt: new Date(),
      })
      .where(eq(chessMatches.id, id))
      .returning();

    const match = await hydrateMatch(db, hub, updated!);
    hub.sendToUsers(participantIds(updated!), { type: "chess:match", match });
    return reply.send({ match });
  });
}
