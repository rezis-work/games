import { randomInt } from "node:crypto";
import {
  type BackgammonMatchRow,
  type CasinoDatabase,
  and,
  backgammonMatches,
  backgammonStats,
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
  type BackgammonBoardState,
  type BackgammonBotProfile,
  type BackgammonColor,
  type BackgammonMove,
  type BackgammonWinType,
  DEFAULT_BACKGAMMON_WAGER,
  applyBackgammonMove,
  applyStagedBackgammonMove,
  calculateEloUpdate,
  chooseBackgammonBotTurn,
  computePipCounts,
  createInitialBoard,
  getBackgammonBotProfileInfo,
  getLegalMoves,
  pickRandomBackgammonBotProfile,
  rollTurnDice,
} from "@casino/game-backgammon/logic";
import { BACKGAMMON_MANIFEST } from "@casino/game-backgammon/manifest";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { resolveAuthenticatedUser } from "../security.js";
import type { LiveBetHub } from "../ws.js";

const createMatchSchema = z.object({
  friendUserId: z.string().uuid(),
  wager: z
    .number()
    .int()
    .min(BACKGAMMON_MANIFEST.minBet)
    .max(BACKGAMMON_MANIFEST.maxBet)
    .default(DEFAULT_BACKGAMMON_WAGER),
});

const botProfileSchema = z.enum(["random", "beginner", "professional", "guru"]);

const createBotMatchSchema = z.object({
  botProfile: botProfileSchema.optional(),
});

function secureRandomFloat(): number {
  return randomInt(0, 1_000_000) / 1_000_000;
}

function resolveBackgammonBotProfile(
  input?: z.infer<typeof botProfileSchema>,
): BackgammonBotProfile {
  if (!input || input === "random") {
    return pickRandomBackgammonBotProfile(secureRandomFloat);
  }
  return input;
}

/** Runs Black NPC Bot's turn(s) cleanly until control returns to White or the game finishes. */
function runPendingBackgammonBotTurns(
  initialBoard: BackgammonBoardState,
  profile: BackgammonBotProfile,
): BackgammonBoardState {
  let board = initialBoard;
  let guard = 0;

  while (board.phase !== "finished" && board.turn === "black" && guard < 12) {
    guard += 1;
    if (board.phase === "rolling") {
      board = rollTurnDice(board, [randomInt(1, 7), randomInt(1, 7)]);
      if (board.turn !== "black" || board.phase !== "moving") {
        break;
      }
    }

    const rolledDice = board.dice;
    const moves = chooseBackgammonBotTurn(board, profile, secureRandomFloat);
    if (moves.length === 0) break;

    let hadHit = false;
    for (const m of moves) {
      if (board.phase !== "moving" || board.turn !== "black") break;
      if (m.hit) hadHit = true;
      board = applyBackgammonMove(board, m);
    }

    if (board.phase !== "finished" && board.turn === "white" && rolledDice) {
      board = {
        ...board,
        turnNotice: hadHit
          ? `Bot rolled ${rolledDice[0]}–${rolledDice[1]} and hit your checker! Your turn.`
          : `Bot rolled ${rolledDice[0]}–${rolledDice[1]} (${moves.length} moves). Your turn!`,
      };
    }
  }
  return board;
}

function participantIds(row: Pick<BackgammonMatchRow, "whiteUserId" | "blackUserId">): string[] {
  return row.blackUserId ? [row.whiteUserId, row.blackUserId] : [row.whiteUserId];
}

const stakeSchema = z.object({
  wager: z.number().int().min(BACKGAMMON_MANIFEST.minBet).max(BACKGAMMON_MANIFEST.maxBet),
});

const readySchema = z.object({
  ready: z.boolean(),
});

const moveSchema = z.object({
  from: z.union([z.literal("bar"), z.number().int().min(0).max(23)]),
  to: z.union([z.literal("off"), z.number().int().min(0).max(23)]),
  die: z.number().int().min(1).max(6),
});

const commitTurnSchema = z.object({
  moves: z.array(moveSchema).min(1).max(4),
});

const previewBodySchema = z.object({
  baseSeq: z.number().int().min(0),
  action: z.enum(["move", "undo", "clear"]),
  moves: z.array(moveSchema).max(4),
  undoneMove: moveSchema.optional(),
});

const wsPreviewSchema = previewBodySchema.extend({
  matchId: z.string().uuid(),
});

/**
 * Validates staged checker moves against the authoritative DB board and streams
 * the resulting live preview board directly to the opponent over WebSocket so they
 * watch every checker move and undo in real time instead of waiting until turn submit.
 */
async function broadcastValidatedBackgammonPreview(params: {
  db: CasinoDatabase;
  hub: LiveBetHub;
  userId: string;
  matchId: string;
  baseSeq: number;
  action: "move" | "undo" | "clear";
  moves: readonly z.infer<typeof moveSchema>[];
  undoneMove?: z.infer<typeof moveSchema>;
}): Promise<boolean> {
  const { db, hub, userId, matchId, baseSeq, action, moves, undoneMove } = params;
  const [row] = await db
    .select()
    .from(backgammonMatches)
    .where(eq(backgammonMatches.id, matchId))
    .limit(1);

  if (!row || row.isBotMatch || !row.blackUserId) return false;
  if (row.status !== "playing" || !row.boardState) return false;
  if (row.whiteUserId !== userId && row.blackUserId !== userId) return false;

  const myColor: BackgammonColor = row.whiteUserId === userId ? "white" : "black";
  const opponentUserId = myColor === "white" ? row.blackUserId : row.whiteUserId;
  const board = row.boardState as BackgammonBoardState;
  const currentSeq = board.stepSeq ?? board.moveCount;

  if (board.turn !== myColor || board.phase !== "moving" || currentSeq !== baseSeq) {
    return false;
  }

  let previewBoard: BackgammonBoardState | null = null;
  if (moves.length > 0) {
    let cur = board;
    try {
      for (const mv of moves) {
        if (cur.phase !== "moving" || cur.turn !== myColor) return false;
        cur = applyStagedBackgammonMove(cur, mv);
      }
      previewBoard = cur;
    } catch {
      return false;
    }
  }

  hub.sendToUser(opponentUserId, {
    type: "bg:preview",
    matchId: row.id,
    baseSeq,
    actor: myColor,
    action,
    boardState: previewBoard,
    undoneMove: action === "undo" ? (undoneMove ?? null) : null,
  });
  return true;
}

export interface BackgammonPlayerView {
  readonly id: string;
  readonly username: string;
  readonly elo: number;
  readonly wins: number;
  readonly losses: number;
  readonly online: boolean;
}

export interface BackgammonMatchView {
  readonly id: string;
  readonly status: "invited" | "negotiating" | "playing" | "finished" | "declined" | "closed";
  readonly isBotMatch: boolean;
  readonly botProfile: BackgammonBotProfile | null;
  readonly wager: number;
  readonly proposedByUserId: string;
  readonly white: BackgammonPlayerView;
  readonly black: BackgammonPlayerView;
  readonly whiteReady: boolean;
  readonly blackReady: boolean;
  readonly whiteRematch: boolean;
  readonly blackRematch: boolean;
  readonly whiteScore: number;
  readonly blackScore: number;
  readonly gamesPlayed: number;
  readonly boardState: BackgammonBoardState | null;
  readonly legalMoves: readonly BackgammonMove[];
  readonly pipCounts: { readonly white: number; readonly black: number } | null;
  readonly winnerUserId: string | null;
  readonly winType: BackgammonWinType | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

function rollOpeningTurn(): { starter: BackgammonColor; dice: [number, number] } {
  while (true) {
    const wDie = randomInt(1, 7);
    const bDie = randomInt(1, 7);
    if (wDie !== bDie) {
      return {
        starter: wDie > bDie ? "white" : "black",
        dice: [wDie, bDie],
      };
    }
  }
}

async function hydrateMatch(
  db: CasinoDatabase,
  hub: LiveBetHub,
  row: BackgammonMatchRow,
): Promise<BackgammonMatchView> {
  const playerIds = participantIds(row);
  const [userRows, statsRows] = await Promise.all([
    db
      .select({ id: users.id, username: users.username })
      .from(users)
      .where(inArray(users.id, playerIds)),
    db.select().from(backgammonStats).where(inArray(backgammonStats.userId, playerIds)),
  ]);

  const userMap = new Map(userRows.map((u) => [u.id, u.username]));
  const statsMap = new Map(statsRows.map((s) => [s.userId, s]));

  const buildPlayer = (id: string): BackgammonPlayerView => {
    const st = statsMap.get(id);
    return {
      id,
      username: userMap.get(id) ?? "player",
      elo: st?.elo ?? 1200,
      wins: st?.wins ?? 0,
      losses: st?.losses ?? 0,
      online: hub.isOnline(id),
    };
  };

  const botProfile = (row.botProfile as BackgammonBotProfile | null) ?? null;
  const botInfo = botProfile ? getBackgammonBotProfileInfo(botProfile) : null;
  const botElo = botProfile === "guru" ? 1850 : botProfile === "professional" ? 1450 : 950;

  const board = (row.boardState as BackgammonBoardState | null) ?? null;
  const legalMoves = board && row.status === "playing" ? getLegalMoves(board) : [];
  const pipCounts = board ? computePipCounts(board) : null;

  return {
    id: row.id,
    status: row.status as BackgammonMatchView["status"],
    isBotMatch: row.isBotMatch,
    botProfile,
    wager: row.wager,
    proposedByUserId: row.proposedByUserId,
    white: buildPlayer(row.whiteUserId),
    black: row.isBotMatch
      ? {
          id: "bot",
          username: botInfo ? `${botInfo.icon} ${botInfo.defaultName} Bot` : "🤖 Backgammon Bot",
          elo: botElo,
          wins: row.blackScore,
          losses: row.whiteScore,
          online: true,
        }
      : !row.blackUserId
        ? {
            id: "open",
            username: "🔗 Open Play Link",
            elo: 1200,
            wins: 0,
            losses: 0,
            online: false,
          }
        : buildPlayer(row.blackUserId),
    whiteReady: row.whiteReady,
    blackReady: row.blackReady,
    whiteRematch: row.whiteRematch,
    blackRematch: row.blackRematch,
    whiteScore: row.whiteScore,
    blackScore: row.blackScore,
    gamesPlayed: row.gamesPlayed,
    boardState: board,
    legalMoves,
    pipCounts,
    winnerUserId: row.winnerUserId,
    winType: (row.winType as BackgammonWinType | null) ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

async function settleCompletedMatch(params: {
  db: CasinoDatabase;
  hub: LiveBetHub;
  match: BackgammonMatchRow;
  winnerColor: BackgammonColor;
  winType: BackgammonWinType;
  finalBoard: BackgammonBoardState;
}): Promise<{
  updatedMatch: BackgammonMatchRow;
  winnerBalance: number;
  winnerUsername: string;
}> {
  const { db, hub, match, winnerColor, winType, finalBoard } = params;

  // Free $0 NPC practice match: update score & board without touching wallets, ELO, or live feed!
  if (match.isBotMatch || !match.blackUserId) {
    const winnerUserId = winnerColor === "white" ? match.whiteUserId : null;
    const [updatedMatch] = await db
      .update(backgammonMatches)
      .set({
        status: "finished",
        boardState: finalBoard,
        winnerUserId,
        winType,
        whiteScore: match.whiteScore + (winnerColor === "white" ? 1 : 0),
        blackScore: match.blackScore + (winnerColor === "black" ? 1 : 0),
        gamesPlayed: match.gamesPlayed + 1,
        whiteReady: false,
        blackReady: true,
        whiteRematch: false,
        blackRematch: true,
        finishedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(backgammonMatches.id, match.id))
      .returning();

    return {
      updatedMatch: updatedMatch!,
      winnerBalance: 0,
      winnerUsername: winnerColor === "white" ? "player" : "Bot",
    };
  }

  const blackUserId = match.blackUserId;
  const winnerUserId = winnerColor === "white" ? match.whiteUserId : blackUserId;
  const loserUserId = winnerColor === "white" ? blackUserId : match.whiteUserId;
  const pot = match.wager * 2;

  const settled = await db.transaction(async (tx) => {
    // Credit winner's wallet atomically
    const walletRows = await tx.execute<{ id: string; balance: string }>(
      sql`SELECT id, balance FROM wallets WHERE user_id = ${winnerUserId} FOR UPDATE`,
    );
    const winnerWallet = walletRows.rows[0];
    if (!winnerWallet) {
      throw new Error("Winner wallet not found");
    }
    const nextWinnerBalance = Number(winnerWallet.balance) + pot;
    await tx
      .update(wallets)
      .set({ balance: nextWinnerBalance, updatedAt: new Date() })
      .where(eq(wallets.id, winnerWallet.id));

    await tx.insert(ledgerEntries).values({
      walletId: winnerWallet.id,
      userId: winnerUserId,
      type: "BACKGAMMON_WIN",
      amount: pot,
      balanceAfter: nextWinnerBalance,
      roundId: match.id,
    });

    // Ensure & update both players' ELO & leaderboard stats
    await tx
      .insert(backgammonStats)
      .values([{ userId: winnerUserId }, { userId: loserUserId }])
      .onConflictDoNothing();

    const statsRows = await tx
      .select()
      .from(backgammonStats)
      .where(inArray(backgammonStats.userId, [winnerUserId, loserUserId]));

    const wStat = statsRows.find((s) => s.userId === winnerUserId)!;
    const lStat = statsRows.find((s) => s.userId === loserUserId)!;
    const { winnerNextElo, loserNextElo } = calculateEloUpdate(wStat.elo, lStat.elo);
    const nextStreak = wStat.winStreak + 1;

    await tx
      .update(backgammonStats)
      .set({
        elo: winnerNextElo,
        wins: wStat.wins + 1,
        winStreak: nextStreak,
        bestStreak: Math.max(wStat.bestStreak, nextStreak),
        netProfit: wStat.netProfit + match.wager,
        totalWagered: wStat.totalWagered + match.wager,
        updatedAt: new Date(),
      })
      .where(eq(backgammonStats.userId, winnerUserId));

    await tx
      .update(backgammonStats)
      .set({
        elo: loserNextElo,
        losses: lStat.losses + 1,
        winStreak: 0,
        netProfit: lStat.netProfit - match.wager,
        totalWagered: lStat.totalWagered + match.wager,
        updatedAt: new Date(),
      })
      .where(eq(backgammonStats.userId, loserUserId));

    const [updatedMatch] = await tx
      .update(backgammonMatches)
      .set({
        status: "finished",
        boardState: finalBoard,
        winnerUserId,
        winType,
        whiteScore: match.whiteScore + (winnerColor === "white" ? 1 : 0),
        blackScore: match.blackScore + (winnerColor === "black" ? 1 : 0),
        gamesPlayed: match.gamesPlayed + 1,
        whiteReady: false,
        blackReady: false,
        whiteRematch: false,
        blackRematch: false,
        finishedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(backgammonMatches.id, match.id))
      .returning();

    const [winnerRow] = await tx
      .select({ username: users.username })
      .from(users)
      .where(eq(users.id, winnerUserId))
      .limit(1);

    return {
      updatedMatch: updatedMatch!,
      winnerBalance: nextWinnerBalance,
      winnerUsername: winnerRow?.username ?? "player",
    };
  });

  // Notify winner's wallet balance + publish to live casino feed
  hub.sendToUser(winnerUserId, { type: "wallet:update", balance: settled.winnerBalance });
  hub.publishBet({
    roundId: match.id,
    username: settled.winnerUsername,
    gameSlug: "backgammon",
    wager: match.wager,
    payout: pot,
    multiplier: 2,
    status: "won",
    createdAt: new Date().toISOString(),
  });

  return settled;
}

export function registerBackgammonRoutes(
  app: FastifyInstance,
  db: CasinoDatabase,
  hub: LiveBetHub,
): void {
  // Real-time WebSocket relay for live staged checker moves & undo previews to the opponent
  hub.onUserMessage((userId, msg) => {
    if (msg.type !== "bg:preview") return;
    const parsed = wsPreviewSchema.safeParse(msg);
    if (!parsed.success) return;
    void broadcastValidatedBackgammonPreview({
      db,
      hub,
      userId,
      matchId: parsed.data.matchId,
      baseSeq: parsed.data.baseSeq,
      action: parsed.data.action,
      moves: parsed.data.moves,
      undoneMove: parsed.data.undoneMove,
    }).catch(() => {});
  });

  // HTTP fallback for live staged move preview if client's WebSocket is momentarily reconnecting
  app.post("/api/backgammon/matches/:id/preview", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });
    const { id } = request.params as { id: string };
    const parsed = previewBodySchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Invalid preview payload" });

    const ok = await broadcastValidatedBackgammonPreview({
      db,
      hub,
      userId: me.id,
      matchId: id,
      baseSeq: parsed.data.baseSeq,
      action: parsed.data.action,
      moves: parsed.data.moves,
      undoneMove: parsed.data.undoneMove,
    });
    return reply.send({ ok });
  });

  // List my active/pending/recent matches
  app.get("/api/backgammon/matches", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const rows = await db
      .select()
      .from(backgammonMatches)
      .where(or(eq(backgammonMatches.whiteUserId, me.id), eq(backgammonMatches.blackUserId, me.id)))
      .orderBy(desc(backgammonMatches.updatedAt))
      .limit(20);

    const matches = await Promise.all(rows.map((r) => hydrateMatch(db, hub, r)));
    return reply.send({ matches });
  });

  // Get single match snapshot
  app.get("/api/backgammon/matches/:id", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const { id } = request.params as { id: string };
    const [row] = await db
      .select()
      .from(backgammonMatches)
      .where(eq(backgammonMatches.id, id))
      .limit(1);

    if (!row || (row.whiteUserId !== me.id && row.blackUserId !== me.id)) {
      return reply.code(404).send({ error: "Backgammon match not found" });
    }

    const match = await hydrateMatch(db, hub, row);
    return reply.send({ match });
  });

  // Instant $0 Free Practice Backgammon match vs NPC Bot (Beginner / Professional / Guru / Random)
  app.post("/api/backgammon/matches/bot", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const parsed = createBotMatchSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid bot difficulty selection" });
    }

    const resolvedProfile = resolveBackgammonBotProfile(parsed.data.botProfile);
    const { starter, dice } = rollOpeningTurn();
    const initialBoard = createInitialBoard(starter, dice);
    const liveBoard =
      initialBoard.turn === "black"
        ? runPendingBackgammonBotTurns(initialBoard, resolvedProfile)
        : initialBoard;

    const [created] = await db
      .insert(backgammonMatches)
      .values({
        whiteUserId: me.id,
        blackUserId: null,
        isBotMatch: true,
        botProfile: resolvedProfile,
        status: "playing",
        wager: 0,
        proposedByUserId: me.id,
        whiteReady: true,
        blackReady: true,
        blackRematch: true,
        boardState: liveBoard,
      })
      .returning();

    const match = await hydrateMatch(db, hub, created!);
    hub.sendToUsers(participantIds(created!), { type: "bg:match", match });
    return reply.code(201).send({ match });
  });

  // Challenge an accepted friend (default wager $50.00 = 5000 minor units)
  app.post("/api/backgammon/matches", async (request, reply) => {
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

    // Verify they are accepted friends first!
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
      .insert(backgammonMatches)
      .values({
        whiteUserId: me.id,
        blackUserId: friendUserId,
        status: "invited",
        wager,
        proposedByUserId: me.id,
        whiteReady: false,
        blackReady: false,
      })
      .returning();

    const match = await hydrateMatch(db, hub, created!);
    hub.sendToUser(friendUserId, { type: "bg:invite", match });
    hub.sendToUsers([me.id, friendUserId], { type: "bg:match", match });

    return reply.code(201).send({ match });
  });

  // Invited friend accepts challenge -> enter stake negotiation room
  app.post("/api/backgammon/matches/:id/accept", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const { id } = request.params as { id: string };
    const [row] = await db
      .select()
      .from(backgammonMatches)
      .where(eq(backgammonMatches.id, id))
      .limit(1);

    if (!row || row.blackUserId !== me.id) {
      return reply.code(404).send({ error: "Match invite not found" });
    }
    if (row.status !== "invited") {
      return reply.code(409).send({ error: "Invite is no longer pending" });
    }

    const [updated] = await db
      .update(backgammonMatches)
      .set({ status: "negotiating", updatedAt: new Date() })
      .where(eq(backgammonMatches.id, id))
      .returning();

    const match = await hydrateMatch(db, hub, updated!);
    hub.sendToUsers(participantIds(row), { type: "bg:match", match });
    return reply.send({ match });
  });

  // Decline or cancel pending invite
  app.post("/api/backgammon/matches/:id/decline", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const { id } = request.params as { id: string };
    const [row] = await db
      .select()
      .from(backgammonMatches)
      .where(eq(backgammonMatches.id, id))
      .limit(1);

    if (!row || (row.whiteUserId !== me.id && row.blackUserId !== me.id)) {
      return reply.code(404).send({ error: "Match not found" });
    }
    if (row.status !== "invited" && row.status !== "negotiating") {
      return reply.code(409).send({ error: "Match cannot be declined in its current state" });
    }

    const [updated] = await db
      .update(backgammonMatches)
      .set({ status: "declined", updatedAt: new Date() })
      .where(eq(backgammonMatches.id, id))
      .returning();

    const match = await hydrateMatch(db, hub, updated!);
    hub.sendToUsers(participantIds(row), { type: "bg:match", match });
    return reply.send({ match });
  });

  // Propose/update match stake (resets ready flags so BOTH must agree!)
  app.post("/api/backgammon/matches/:id/stake", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const parsed = stakeSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Stake must be between $1.00 and $10,000.00" });
    }

    const { id } = request.params as { id: string };
    const [row] = await db
      .select()
      .from(backgammonMatches)
      .where(eq(backgammonMatches.id, id))
      .limit(1);

    if (!row || (row.whiteUserId !== me.id && row.blackUserId !== me.id)) {
      return reply.code(404).send({ error: "Match not found" });
    }
    if (row.status !== "invited" && row.status !== "negotiating") {
      return reply.code(409).send({ error: "Stake can only be changed before the game starts" });
    }

    const [updated] = await db
      .update(backgammonMatches)
      .set({
        wager: parsed.data.wager,
        proposedByUserId: me.id,
        whiteReady: false,
        blackReady: false,
        updatedAt: new Date(),
      })
      .where(eq(backgammonMatches.id, id))
      .returning();

    const match = await hydrateMatch(db, hub, updated!);
    hub.sendToUsers(participantIds(row), { type: "bg:match", match });
    return reply.send({ match });
  });

  // Agree to stake & Ready up -> starts match atomically once BOTH are ready!
  app.post("/api/backgammon/matches/:id/ready", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const parsed = readySchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid ready payload" });
    }

    const { id } = request.params as { id: string };

    try {
      const outcome = await db.transaction(async (tx) => {
        const matchRows = await tx.execute<BackgammonMatchRow>(
          sql`SELECT * FROM backgammon_matches WHERE id = ${id} FOR UPDATE`,
        );
        const raw = matchRows.rows[0] as unknown as Record<string, unknown> | undefined;
        if (!raw) throw Object.assign(new Error("Match not found"), { statusCode: 404 });

        // Fetch strongly-typed Drizzle row inside same transaction lock
        const [row] = await tx
          .select()
          .from(backgammonMatches)
          .where(eq(backgammonMatches.id, id))
          .limit(1);

        if (!row || (row.whiteUserId !== me.id && row.blackUserId !== me.id)) {
          throw Object.assign(new Error("Match not found"), { statusCode: 404 });
        }
        if (row.status !== "negotiating") {
          throw Object.assign(
            new Error(
              row.status === "invited"
                ? "Waiting for friend to accept the invite first"
                : "Match is not in the stake negotiation room",
            ),
            { statusCode: 409 },
          );
        }

        const isWhite = row.whiteUserId === me.id;
        const nextWhiteReady = isWhite ? parsed.data.ready : row.whiteReady;
        const nextBlackReady = isWhite ? row.blackReady : parsed.data.ready;

        if (!(nextWhiteReady && nextBlackReady)) {
          const [updated] = await tx
            .update(backgammonMatches)
            .set({
              whiteReady: nextWhiteReady,
              blackReady: nextBlackReady,
              updatedAt: new Date(),
            })
            .where(eq(backgammonMatches.id, id))
            .returning();
          return { updated: updated!, balances: null as Record<string, number> | null };
        }

        // BOTH players agreed! Lock both wallets in deterministic sorted order (zero deadlocks)
        if (!row.blackUserId) {
          throw Object.assign(new Error("Bot matches start immediately"), { statusCode: 400 });
        }
        const sortedIds = [row.whiteUserId, row.blackUserId].sort();
        const walletMap = new Map<string, { id: string; balance: number }>();

        for (const uid of sortedIds) {
          const wRes = await tx.execute<{ id: string; balance: string }>(
            sql`SELECT id, balance FROM wallets WHERE user_id = ${uid} FOR UPDATE`,
          );
          const w = wRes.rows[0];
          if (!w) {
            throw Object.assign(new Error("Player wallet not found"), { statusCode: 400 });
          }
          walletMap.set(uid, { id: w.id, balance: Number(w.balance) });
        }

        const userRows = await tx
          .select({ id: users.id, username: users.username })
          .from(users)
          .where(inArray(users.id, sortedIds));
        const nameMap = new Map(userRows.map((u) => [u.id, u.username]));

        for (const uid of sortedIds) {
          const w = walletMap.get(uid)!;
          if (w.balance < row.wager) {
            const name = nameMap.get(uid) ?? "A player";
            throw Object.assign(
              new Error(
                `${name} has insufficient balance for $${(row.wager / 100).toFixed(2)} — lower the stake or claim +$1K faucet`,
              ),
              { statusCode: 400 },
            );
          }
        }

        const nextBalances: Record<string, number> = {};
        for (const uid of sortedIds) {
          const w = walletMap.get(uid)!;
          const nextBal = w.balance - row.wager;
          nextBalances[uid] = nextBal;
          await tx
            .update(wallets)
            .set({ balance: nextBal, updatedAt: new Date() })
            .where(eq(wallets.id, w.id));
          await tx.insert(ledgerEntries).values({
            walletId: w.id,
            userId: uid,
            type: "BACKGAMMON_STAKE",
            amount: -row.wager,
            balanceAfter: nextBal,
            roundId: row.id,
          });
        }

        const { starter, dice } = rollOpeningTurn();
        const board = createInitialBoard(starter, dice);

        const [started] = await tx
          .update(backgammonMatches)
          .set({
            status: "playing",
            whiteReady: true,
            blackReady: true,
            whiteRematch: false,
            blackRematch: false,
            boardState: board,
            winnerUserId: null,
            winType: null,
            finishedAt: null,
            updatedAt: new Date(),
          })
          .where(eq(backgammonMatches.id, id))
          .returning();

        return { updated: started!, balances: nextBalances };
      });

      const match = await hydrateMatch(db, hub, outcome.updated);
      if (outcome.balances) {
        for (const [uid, bal] of Object.entries(outcome.balances)) {
          hub.sendToUser(uid, { type: "wallet:update", balance: bal });
        }
      }
      hub.sendToUsers(participantIds(outcome.updated), {
        type: "bg:match",
        match,
      });

      return reply.send({
        match,
        ...(outcome.balances ? { balance: outcome.balances[me.id] } : {}),
      });
    } catch (err) {
      const code = (err as { statusCode?: number }).statusCode ?? 400;
      return reply.code(code).send({ error: err instanceof Error ? err.message : "Ready failed" });
    }
  });

  // Roll dice on your turn
  app.post("/api/backgammon/matches/:id/roll", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const { id } = request.params as { id: string };
    const [row] = await db
      .select()
      .from(backgammonMatches)
      .where(eq(backgammonMatches.id, id))
      .limit(1);

    if (!row || (row.whiteUserId !== me.id && row.blackUserId !== me.id)) {
      return reply.code(404).send({ error: "Match not found" });
    }
    if (row.status !== "playing" || !row.boardState) {
      return reply.code(409).send({ error: "Match is not active" });
    }

    const myColor: BackgammonColor = row.whiteUserId === me.id ? "white" : "black";
    const board = row.boardState as BackgammonBoardState;
    if (board.turn !== myColor) {
      return reply.code(403).send({ error: "Wait for your opponent's turn" });
    }
    if (board.phase !== "rolling") {
      return reply.code(409).send({ error: "Dice already rolled for this turn" });
    }

    let nextBoard = rollTurnDice(board, [randomInt(1, 7), randomInt(1, 7)]);

    // If White had no legal moves and turn passed to Black Bot, run Bot's turn immediately!
    if (row.isBotMatch && nextBoard.phase !== "finished" && nextBoard.turn === "black") {
      const botProfile = (row.botProfile as BackgammonBotProfile) ?? "professional";
      nextBoard = runPendingBackgammonBotTurns(nextBoard, botProfile);
    }

    if (nextBoard.phase === "finished" && nextBoard.winner) {
      const settled = await settleCompletedMatch({
        db,
        hub,
        match: row,
        winnerColor: nextBoard.winner,
        winType: nextBoard.winType ?? "normal",
        finalBoard: nextBoard,
      });
      const match = await hydrateMatch(db, hub, settled.updatedMatch);
      hub.sendToUsers(participantIds(row), { type: "bg:match", match });
      return reply.send({ match });
    }

    const [updated] = await db
      .update(backgammonMatches)
      .set({ boardState: nextBoard, updatedAt: new Date() })
      .where(eq(backgammonMatches.id, id))
      .returning();

    const match = await hydrateMatch(db, hub, updated!);
    hub.sendToUsers(participantIds(row), { type: "bg:match", match });
    return reply.send({ match });
  });

  // Make a checker move on your turn
  app.post("/api/backgammon/matches/:id/move", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const parsed = moveSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid move payload" });
    }

    const { id } = request.params as { id: string };
    const [row] = await db
      .select()
      .from(backgammonMatches)
      .where(eq(backgammonMatches.id, id))
      .limit(1);

    if (!row || (row.whiteUserId !== me.id && row.blackUserId !== me.id)) {
      return reply.code(404).send({ error: "Match not found" });
    }
    if (row.status !== "playing" || !row.boardState) {
      return reply.code(409).send({ error: "Match is not active" });
    }

    const myColor: BackgammonColor = row.whiteUserId === me.id ? "white" : "black";
    const board = row.boardState as BackgammonBoardState;
    if (board.turn !== myColor) {
      return reply.code(403).send({ error: "Not your turn" });
    }

    let nextBoard: BackgammonBoardState;
    try {
      nextBoard = applyBackgammonMove(board, parsed.data);
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : "Illegal move" });
    }

    // If playing vs NPC Bot and White's turn ended, automatically roll & play Black Bot's turn!
    if (row.isBotMatch && nextBoard.phase !== "finished" && nextBoard.turn === "black") {
      const botProfile = (row.botProfile as BackgammonBotProfile) ?? "professional";
      nextBoard = runPendingBackgammonBotTurns(nextBoard, botProfile);
    }

    if (nextBoard.phase === "finished" && nextBoard.winner) {
      const settled = await settleCompletedMatch({
        db,
        hub,
        match: row,
        winnerColor: nextBoard.winner,
        winType: nextBoard.winType ?? "normal",
        finalBoard: nextBoard,
      });
      const match = await hydrateMatch(db, hub, settled.updatedMatch);
      hub.sendToUsers(participantIds(row), { type: "bg:match", match });
      return reply.send({ match, ...(row.isBotMatch ? {} : { balance: settled.winnerBalance }) });
    }

    const [updated] = await db
      .update(backgammonMatches)
      .set({ boardState: nextBoard, updatedAt: new Date() })
      .where(eq(backgammonMatches.id, id))
      .returning();

    const match = await hydrateMatch(db, hub, updated!);
    hub.sendToUsers(participantIds(row), { type: "bg:match", match });
    return reply.send({ match });
  });

  // Commit a full staged turn atomically (supports local Undo of any move before confirming)
  app.post("/api/backgammon/matches/:id/turn", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const parsed = commitTurnSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid turn payload" });
    }

    const { id } = request.params as { id: string };
    const [row] = await db
      .select()
      .from(backgammonMatches)
      .where(eq(backgammonMatches.id, id))
      .limit(1);

    if (!row || (row.whiteUserId !== me.id && row.blackUserId !== me.id)) {
      return reply.code(404).send({ error: "Match not found" });
    }
    if (row.status !== "playing" || !row.boardState) {
      return reply.code(409).send({ error: "Match is not active" });
    }

    const myColor: BackgammonColor = row.whiteUserId === me.id ? "white" : "black";
    const board = row.boardState as BackgammonBoardState;
    if (board.turn !== myColor) {
      return reply.code(403).send({ error: "Not your turn" });
    }
    if (board.phase !== "moving") {
      return reply.code(409).send({ error: "Roll the dice before moving" });
    }

    let nextBoard = board;
    try {
      for (const mv of parsed.data.moves) {
        if (nextBoard.phase !== "moving" || nextBoard.turn !== myColor) {
          throw new Error("Extra move submitted after turn already ended");
        }
        nextBoard = applyBackgammonMove(nextBoard, mv);
      }
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : "Illegal turn" });
    }

    if (nextBoard.phase !== "finished" && nextBoard.turn === myColor) {
      return reply.code(400).send({ error: "Use all playable dice before confirming your turn" });
    }

    // If playing vs NPC Bot and White's turn ended, automatically roll & play Black Bot's turn!
    if (row.isBotMatch && nextBoard.phase !== "finished" && nextBoard.turn === "black") {
      const botProfile = (row.botProfile as BackgammonBotProfile) ?? "professional";
      nextBoard = runPendingBackgammonBotTurns(nextBoard, botProfile);
    }

    if (nextBoard.phase === "finished" && nextBoard.winner) {
      const settled = await settleCompletedMatch({
        db,
        hub,
        match: row,
        winnerColor: nextBoard.winner,
        winType: nextBoard.winType ?? "normal",
        finalBoard: nextBoard,
      });
      const match = await hydrateMatch(db, hub, settled.updatedMatch);
      hub.sendToUsers(participantIds(row), { type: "bg:match", match });
      return reply.send({ match, ...(row.isBotMatch ? {} : { balance: settled.winnerBalance }) });
    }

    const [updated] = await db
      .update(backgammonMatches)
      .set({ boardState: nextBoard, updatedAt: new Date() })
      .where(eq(backgammonMatches.id, id))
      .returning();

    const match = await hydrateMatch(db, hub, updated!);
    hub.sendToUsers(participantIds(row), { type: "bg:match", match });
    return reply.send({ match });
  });

  // Forfeit active match
  app.post("/api/backgammon/matches/:id/forfeit", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const { id } = request.params as { id: string };
    const [row] = await db
      .select()
      .from(backgammonMatches)
      .where(eq(backgammonMatches.id, id))
      .limit(1);

    if (!row || (row.whiteUserId !== me.id && row.blackUserId !== me.id)) {
      return reply.code(404).send({ error: "Match not found" });
    }
    if (row.status !== "playing" || !row.boardState) {
      return reply.code(409).send({ error: "Only active matches can be forfeited" });
    }

    const winnerColor: BackgammonColor = row.whiteUserId === me.id ? "black" : "white";
    const board = row.boardState as BackgammonBoardState;
    const finalBoard: BackgammonBoardState = {
      ...board,
      phase: "finished",
      remainingDice: [],
      winner: winnerColor,
      winType: "forfeit",
      turnNotice: `${me.username} resigned — ${winnerColor === "white" ? "White" : "Black"} wins!`,
    };

    const settled = await settleCompletedMatch({
      db,
      hub,
      match: row,
      winnerColor,
      winType: "forfeit",
      finalBoard,
    });

    const match = await hydrateMatch(db, hub, settled.updatedMatch);
    hub.sendToUsers(participantIds(row), { type: "bg:match", match });
    return reply.send({ match });
  });

  // Request / accept rematch after a game finishes
  app.post("/api/backgammon/matches/:id/rematch", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const { id } = request.params as { id: string };
    const [row] = await db
      .select()
      .from(backgammonMatches)
      .where(eq(backgammonMatches.id, id))
      .limit(1);

    if (!row || (row.whiteUserId !== me.id && row.blackUserId !== me.id)) {
      return reply.code(404).send({ error: "Match not found" });
    }
    if (row.status !== "finished") {
      return reply.code(409).send({ error: "Rematch is only available after a game finishes" });
    }

    // Instant 1-click rematch against NPC Bot!
    if (row.isBotMatch) {
      const botProfile = (row.botProfile as BackgammonBotProfile) ?? "professional";
      const { starter, dice } = rollOpeningTurn();
      const initialBoard = createInitialBoard(starter, dice);
      const liveBoard =
        initialBoard.turn === "black"
          ? runPendingBackgammonBotTurns(initialBoard, botProfile)
          : initialBoard;

      const [restarted] = await db
        .update(backgammonMatches)
        .set({
          status: "playing",
          whiteReady: true,
          blackReady: true,
          whiteRematch: false,
          blackRematch: true,
          boardState: liveBoard,
          winnerUserId: null,
          winType: null,
          finishedAt: null,
          updatedAt: new Date(),
        })
        .where(eq(backgammonMatches.id, id))
        .returning();

      const match = await hydrateMatch(db, hub, restarted!);
      hub.sendToUsers(participantIds(restarted!), { type: "bg:match", match });
      return reply.send({ match });
    }

    const isWhite = row.whiteUserId === me.id;
    const nextWhiteRematch = isWhite ? true : row.whiteRematch;
    const nextBlackRematch = isWhite ? row.blackRematch : true;

    const bothWantRematch = nextWhiteRematch && nextBlackRematch;

    const [updated] = await db
      .update(backgammonMatches)
      .set(
        bothWantRematch
          ? {
              status: "negotiating",
              whiteReady: false,
              blackReady: false,
              whiteRematch: false,
              blackRematch: false,
              boardState: null,
              winnerUserId: null,
              winType: null,
              updatedAt: new Date(),
            }
          : {
              whiteRematch: nextWhiteRematch,
              blackRematch: nextBlackRematch,
              updatedAt: new Date(),
            },
      )
      .where(eq(backgammonMatches.id, id))
      .returning();

    const match = await hydrateMatch(db, hub, updated!);
    hub.sendToUsers(participantIds(row), { type: "bg:match", match });
    return reply.send({ match });
  });

  // Finish match series and leave room
  app.post("/api/backgammon/matches/:id/finish", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const { id } = request.params as { id: string };
    const [row] = await db
      .select()
      .from(backgammonMatches)
      .where(eq(backgammonMatches.id, id))
      .limit(1);

    if (!row || (row.whiteUserId !== me.id && row.blackUserId !== me.id)) {
      return reply.code(404).send({ error: "Match not found" });
    }
    if (row.status === "playing") {
      return reply
        .code(409)
        .send({ error: "Forfeit or complete the active game before finishing" });
    }

    const [updated] = await db
      .update(backgammonMatches)
      .set({
        status: "closed",
        whiteRematch: false,
        blackRematch: false,
        updatedAt: new Date(),
      })
      .where(eq(backgammonMatches.id, id))
      .returning();

    const match = await hydrateMatch(db, hub, updated!);
    hub.sendToUsers(participantIds(row), { type: "bg:match", match });
    return reply.send({ match });
  });

  // Public Backgammon ELO & Winnings Leaderboard
  app.get("/api/backgammon/leaderboard", async (_request, reply) => {
    const rows = await db
      .select({
        userId: backgammonStats.userId,
        username: users.username,
        elo: backgammonStats.elo,
        wins: backgammonStats.wins,
        losses: backgammonStats.losses,
        winStreak: backgammonStats.winStreak,
        bestStreak: backgammonStats.bestStreak,
        netProfit: backgammonStats.netProfit,
        totalWagered: backgammonStats.totalWagered,
      })
      .from(backgammonStats)
      .innerJoin(users, eq(backgammonStats.userId, users.id))
      .orderBy(
        desc(backgammonStats.elo),
        desc(backgammonStats.wins),
        desc(backgammonStats.netProfit),
        desc(backgammonStats.updatedAt),
      )
      .limit(50);

    const leaderboard = rows.map((r, idx) => {
      const games = r.wins + r.losses;
      return {
        rank: idx + 1,
        userId: r.userId,
        username: r.username,
        elo: r.elo,
        wins: r.wins,
        losses: r.losses,
        gamesPlayed: games,
        winRate: games > 0 ? Math.round((r.wins / games) * 1000) / 10 : 0,
        winStreak: r.winStreak,
        bestStreak: r.bestStreak,
        netProfit: r.netProfit,
        totalWagered: r.totalWagered,
        online: hub.isOnline(r.userId),
      };
    });

    return reply.send({ leaderboard });
  });
}
