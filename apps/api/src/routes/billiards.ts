import { randomBytes } from "node:crypto";
import {
  type BilliardsMatchRow,
  type CasinoDatabase,
  and,
  billiardsMatches,
  billiardsStats,
  desc,
  eq,
  friendships,
  inArray,
  ledgerEntries,
  or,
  users,
  wallets,
} from "@casino/db";
import {
  type BilliardsBotProfile,
  type BilliardsGameState,
  type BilliardsSeat,
  DEFAULT_BILLIARDS_VARIANT,
  DEFAULT_BILLIARDS_WAGER,
  applyBilliardsShot,
  applyPlaceCueBall,
  applySelectCueBall,
  calculateBilliardsEloUpdate,
  computeBilliardsBotShot,
  createInitialBilliardsState,
  getBilliardsBotProfileInfo,
  pickRandomBilliardsBotProfile,
} from "@casino/game-billiards/logic";
import type { BilliardsVariant } from "@casino/game-billiards/physics";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { resolveAuthenticatedUser } from "../security.js";
import type { LiveBetHub } from "../ws.js";

function secureRandomFloat(): number {
  return randomBytes(4).readUInt32BE(0) / 0x1_0000_0000;
}

const variantSchema = z.enum(["eight_ball", "nine_ball", "pyramid", "snooker"]);

const createMatchSchema = z.object({
  friendUserId: z.string().uuid(),
  wager: z.number().int().min(100).max(1_000_000).default(DEFAULT_BILLIARDS_WAGER),
  variant: variantSchema.default(DEFAULT_BILLIARDS_VARIANT),
});

const createBotMatchSchema = z.object({
  botProfile: z.enum(["beginner", "professional", "guru", "random"]).default("random"),
  variant: variantSchema.default(DEFAULT_BILLIARDS_VARIANT),
});

const updateConfigSchema = z.object({
  wager: z.number().int().min(100).max(1_000_000).optional(),
  variant: variantSchema.optional(),
});

const actionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("shoot"),
    cueBallId: z.number().int().min(0).max(22).optional(),
    angle: z.number().finite(),
    power: z.number().min(0.08).max(1),
    spinX: z.number().min(-1).max(1).optional(),
    spinY: z.number().min(-1).max(1).optional(),
  }),
  z.object({
    type: z.literal("place_cue"),
    x: z.number().finite(),
    y: z.number().finite(),
  }),
  z.object({
    type: z.literal("select_cue_ball"),
    ballId: z.number().int().min(0).max(22),
  }),
]);

export interface SerializedBilliardsMatch {
  readonly id: string;
  readonly status: string;
  readonly variant: BilliardsVariant;
  readonly isBotMatch: boolean;
  readonly botProfile: BilliardsBotProfile | null;
  readonly wager: number;
  readonly proposedByUserId: string;
  readonly p1: {
    readonly userId: string;
    readonly username: string;
    readonly elo: number;
    readonly online: boolean;
    readonly ready: boolean;
    readonly rematch: boolean;
    readonly score: number;
  };
  readonly p2: {
    readonly userId: string;
    readonly username: string;
    readonly elo: number;
    readonly online: boolean;
    readonly ready: boolean;
    readonly rematch: boolean;
    readonly score: number;
  };
  readonly gamesPlayed: number;
  readonly state: BilliardsGameState | null;
  readonly mySeat: BilliardsSeat | null;
  readonly winnerUserId: string | null;
  readonly winReason: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly finishedAt: string | null;
}

async function requireAuth(request: FastifyRequest, reply: FastifyReply, db: CasinoDatabase) {
  const user = await resolveAuthenticatedUser(db, request);
  if (!user) {
    reply.code(401).send({ error: "Authentication required" });
    return null;
  }
  return user;
}

async function areFriends(db: CasinoDatabase, a: string, b: string): Promise<boolean> {
  const [row] = await db
    .select({ id: friendships.id })
    .from(friendships)
    .where(
      and(
        eq(friendships.status, "accepted"),
        or(
          and(eq(friendships.requesterId, a), eq(friendships.addresseeId, b)),
          and(eq(friendships.requesterId, b), eq(friendships.addresseeId, a)),
        ),
      ),
    )
    .limit(1);
  return Boolean(row);
}

async function ensureStatsRow(db: CasinoDatabase, userId: string): Promise<void> {
  await db.insert(billiardsStats).values({ userId }).onConflictDoNothing();
}

function getSeatForUser(row: BilliardsMatchRow, userId: string): BilliardsSeat | null {
  if (row.p1UserId === userId) return "p1";
  if (row.p2UserId === userId) return "p2";
  return null;
}

async function serializeMatch(
  db: CasinoDatabase,
  hub: LiveBetHub,
  row: BilliardsMatchRow,
  viewerUserId: string,
): Promise<SerializedBilliardsMatch> {
  const userIds = [row.p1UserId, row.p2UserId].filter((id): id is string => Boolean(id));
  const [userRows, statsRows] = await Promise.all([
    db
      .select({ id: users.id, username: users.username })
      .from(users)
      .where(inArray(users.id, userIds)),
    db.select().from(billiardsStats).where(inArray(billiardsStats.userId, userIds)),
  ]);
  const userMap = new Map(userRows.map((u) => [u.id, u.username]));
  const statsMap = new Map(statsRows.map((s) => [s.userId, s]));

  const botInfo = row.isBotMatch
    ? getBilliardsBotProfileInfo((row.botProfile as BilliardsBotProfile | null) ?? "professional")
    : null;

  const p2Info = row.isBotMatch
    ? {
        userId: `bot:${botInfo!.profile}`,
        username: `${botInfo!.name} (AI)`,
        elo: botInfo!.elo,
        online: true,
        ready: true,
        rematch: true,
        score: row.p2Score,
      }
    : row.p2UserId
      ? {
          userId: row.p2UserId,
          username: userMap.get(row.p2UserId) ?? "Player 2",
          elo: statsMap.get(row.p2UserId)?.elo ?? 1200,
          online: hub.isOnline(row.p2UserId),
          ready: row.p2Ready,
          rematch: row.p2Rematch,
          score: row.p2Score,
        }
      : {
          userId: "open-seat",
          username: "Waiting for opponent...",
          elo: 1200,
          online: false,
          ready: false,
          rematch: false,
          score: row.p2Score,
        };

  return {
    id: row.id,
    status: row.status,
    variant: (row.variant as BilliardsVariant) ?? DEFAULT_BILLIARDS_VARIANT,
    isBotMatch: row.isBotMatch,
    botProfile: (row.botProfile as BilliardsBotProfile | null) ?? null,
    wager: row.wager,
    proposedByUserId: row.proposedByUserId,
    p1: {
      userId: row.p1UserId,
      username: userMap.get(row.p1UserId) ?? "Player 1",
      elo: statsMap.get(row.p1UserId)?.elo ?? 1200,
      online: hub.isOnline(row.p1UserId),
      ready: row.p1Ready,
      rematch: row.p1Rematch,
      score: row.p1Score,
    },
    p2: p2Info,
    gamesPlayed: row.gamesPlayed,
    state: (row.gameState as BilliardsGameState | null) ?? null,
    mySeat: getSeatForUser(row, viewerUserId),
    winnerUserId: row.winnerUserId,
    winReason: row.winReason,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
  };
}

async function notifyBothPlayers(
  db: CasinoDatabase,
  hub: LiveBetHub,
  row: BilliardsMatchRow,
): Promise<void> {
  const recipients = [row.p1UserId, row.p2UserId].filter((id): id is string => Boolean(id));
  for (const uid of recipients) {
    if (!hub.isOnline(uid)) continue;
    const match = await serializeMatch(db, hub, row, uid);
    hub.sendToUser(uid, { type: "billiards:update", match });
  }
}

async function settleFinishedMatch(
  db: CasinoDatabase,
  row: BilliardsMatchRow,
  finalState: BilliardsGameState,
  winnerSeat: BilliardsSeat,
  reason: string,
): Promise<BilliardsMatchRow> {
  const now = new Date();
  const winnerIsP1 = winnerSeat === "p1";
  const nextP1Score = row.p1Score + (winnerIsP1 ? 1 : 0);
  const nextP2Score = row.p2Score + (winnerIsP1 ? 0 : 1);
  const winnerUserId = winnerIsP1 ? row.p1UserId : row.p2UserId;

  if (row.isBotMatch || !row.p2UserId) {
    const [updated] = await db
      .update(billiardsMatches)
      .set({
        status: "game_over",
        gameState: finalState,
        p1Score: nextP1Score,
        p2Score: nextP2Score,
        gamesPlayed: row.gamesPlayed + 1,
        winnerUserId: winnerIsP1 ? row.p1UserId : null,
        winReason: reason,
        p1Rematch: false,
        p2Rematch: true,
        updatedAt: now,
        finishedAt: now,
      })
      .where(eq(billiardsMatches.id, row.id))
      .returning();
    return updated!;
  }

  const loserUserId = winnerIsP1 ? row.p2UserId : row.p1UserId;
  const pot = row.wager * 2;

  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(billiardsMatches)
      .set({
        status: "game_over",
        gameState: finalState,
        p1Score: nextP1Score,
        p2Score: nextP2Score,
        gamesPlayed: row.gamesPlayed + 1,
        winnerUserId,
        winReason: reason,
        p1Rematch: false,
        p2Rematch: false,
        updatedAt: now,
        finishedAt: now,
      })
      .where(and(eq(billiardsMatches.id, row.id), eq(billiardsMatches.status, "playing")))
      .returning();

    if (!updated) {
      const [cur] = await tx
        .select()
        .from(billiardsMatches)
        .where(eq(billiardsMatches.id, row.id))
        .limit(1);
      return cur!;
    }

    // Credit winner full double-entry pot
    if (winnerUserId && pot > 0) {
      const [wWallet] = await tx
        .select()
        .from(wallets)
        .where(eq(wallets.userId, winnerUserId))
        .for("update");
      if (wWallet) {
        const nextBal = wWallet.balance + pot;
        await tx
          .update(wallets)
          .set({ balance: nextBal, updatedAt: now })
          .where(eq(wallets.id, wWallet.id));
        await tx.insert(ledgerEntries).values({
          userId: winnerUserId,
          walletId: wWallet.id,
          type: "BILLIARDS_WIN",
          amount: pot,
          balanceAfter: nextBal,
          roundId: row.id,
        });
      }
    }

    // Update ELO & Leaderboard stats
    if (winnerUserId && loserUserId) {
      await tx
        .insert(billiardsStats)
        .values([{ userId: winnerUserId }, { userId: loserUserId }])
        .onConflictDoNothing();
      const statsRows = await tx
        .select()
        .from(billiardsStats)
        .where(inArray(billiardsStats.userId, [winnerUserId, loserUserId]));
      const wStat = statsRows.find((s) => s.userId === winnerUserId)!;
      const lStat = statsRows.find((s) => s.userId === loserUserId)!;
      const elo = calculateBilliardsEloUpdate(wStat.elo, lStat.elo);

      const p1Potted = finalState.p1Score;
      const p2Potted = finalState.p2Score;
      const winnerPotted = winnerIsP1 ? p1Potted : p2Potted;
      const loserPotted = winnerIsP1 ? p2Potted : p1Potted;

      await tx
        .update(billiardsStats)
        .set({
          elo: elo.winnerNewElo,
          wins: wStat.wins + 1,
          ballsPotted: wStat.ballsPotted + winnerPotted,
          winStreak: wStat.winStreak + 1,
          bestStreak: Math.max(wStat.bestStreak, wStat.winStreak + 1),
          netProfit: wStat.netProfit + row.wager,
          totalWagered: wStat.totalWagered + row.wager,
          updatedAt: now,
        })
        .where(eq(billiardsStats.userId, winnerUserId));

      await tx
        .update(billiardsStats)
        .set({
          elo: elo.loserNewElo,
          losses: lStat.losses + 1,
          ballsPotted: lStat.ballsPotted + loserPotted,
          winStreak: 0,
          netProfit: lStat.netProfit - row.wager,
          totalWagered: lStat.totalWagered + row.wager,
          updatedAt: now,
        })
        .where(eq(billiardsStats.userId, loserUserId));
    }

    return updated;
  });
}

export function registerBilliardsRoutes(
  app: FastifyInstance,
  db: CasinoDatabase,
  hub: LiveBetHub,
): void {
  // List user's matches
  app.get("/api/billiards/matches", async (request, reply) => {
    const me = await requireAuth(request, reply, db);
    if (!me) return;
    const rows = await db
      .select()
      .from(billiardsMatches)
      .where(or(eq(billiardsMatches.p1UserId, me.id), eq(billiardsMatches.p2UserId, me.id)))
      .orderBy(desc(billiardsMatches.updatedAt))
      .limit(25);
    const matches = await Promise.all(rows.map((r) => serializeMatch(db, hub, r, me.id)));
    return reply.send({ matches });
  });

  // Get single match
  app.get("/api/billiards/matches/:id", async (request, reply) => {
    const me = await requireAuth(request, reply, db);
    if (!me) return;
    const { id } = request.params as { id: string };
    const [row] = await db
      .select()
      .from(billiardsMatches)
      .where(eq(billiardsMatches.id, id))
      .limit(1);
    if (!row || !getSeatForUser(row, me.id)) {
      return reply.code(404).send({ error: "Match not found" });
    }
    return reply.send({ match: await serializeMatch(db, hub, row, me.id) });
  });

  // Instant $0 Billiards vs 3-Tier NPC AI Bot
  app.post("/api/billiards/matches/bot", async (request, reply) => {
    const me = await requireAuth(request, reply, db);
    if (!me) return;
    const parsed = createBotMatchSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: "Invalid bot match options" });

    const profile: BilliardsBotProfile =
      parsed.data.botProfile === "random"
        ? pickRandomBilliardsBotProfile(secureRandomFloat)
        : parsed.data.botProfile;

    await ensureStatsRow(db, me.id);
    const initialState = createInitialBilliardsState(parsed.data.variant, "p1");

    const [created] = await db
      .insert(billiardsMatches)
      .values({
        p1UserId: me.id,
        p2UserId: null,
        isBotMatch: true,
        botProfile: profile,
        status: "playing",
        variant: parsed.data.variant,
        wager: 0,
        proposedByUserId: me.id,
        p1Ready: true,
        p2Ready: true,
        gameState: initialState,
      })
      .returning();

    return reply.code(201).send({ match: await serializeMatch(db, hub, created!, me.id) });
  });

  // Challenge a Friend (1v1 PvP)
  app.post("/api/billiards/matches", async (request, reply) => {
    const me = await requireAuth(request, reply, db);
    if (!me) return;
    const parsed = createMatchSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: "Invalid challenge payload" });

    if (parsed.data.friendUserId === me.id) {
      return reply.code(400).send({ error: "Cannot challenge yourself" });
    }
    const friends = await areFriends(db, me.id, parsed.data.friendUserId);
    if (!friends) {
      return reply.code(403).send({ error: "You must be friends to challenge this player" });
    }

    await Promise.all([ensureStatsRow(db, me.id), ensureStatsRow(db, parsed.data.friendUserId)]);

    const [created] = await db
      .insert(billiardsMatches)
      .values({
        p1UserId: me.id,
        p2UserId: parsed.data.friendUserId,
        isBotMatch: false,
        status: "pending_invite",
        variant: parsed.data.variant,
        wager: parsed.data.wager,
        proposedByUserId: me.id,
      })
      .returning();

    await notifyBothPlayers(db, hub, created!);
    return reply.code(201).send({ match: await serializeMatch(db, hub, created!, me.id) });
  });

  // Accept invite
  app.post("/api/billiards/matches/:id/accept", async (request, reply) => {
    const me = await requireAuth(request, reply, db);
    if (!me) return;
    const { id } = request.params as { id: string };
    const [row] = await db
      .select()
      .from(billiardsMatches)
      .where(eq(billiardsMatches.id, id))
      .limit(1);
    if (!row || row.p2UserId !== me.id) return reply.code(404).send({ error: "Invite not found" });
    if (row.status !== "pending_invite") {
      return reply.code(400).send({ error: "Invite is no longer pending" });
    }

    const [updated] = await db
      .update(billiardsMatches)
      .set({ status: "negotiating", updatedAt: new Date() })
      .where(eq(billiardsMatches.id, id))
      .returning();

    await notifyBothPlayers(db, hub, updated!);
    return reply.send({ match: await serializeMatch(db, hub, updated!, me.id) });
  });

  // Decline invite
  app.post("/api/billiards/matches/:id/decline", async (request, reply) => {
    const me = await requireAuth(request, reply, db);
    if (!me) return;
    const { id } = request.params as { id: string };
    const [row] = await db
      .select()
      .from(billiardsMatches)
      .where(eq(billiardsMatches.id, id))
      .limit(1);
    if (!row || !getSeatForUser(row, me.id)) {
      return reply.code(404).send({ error: "Match not found" });
    }
    const [updated] = await db
      .update(billiardsMatches)
      .set({ status: "declined", updatedAt: new Date() })
      .where(eq(billiardsMatches.id, id))
      .returning();
    await notifyBothPlayers(db, hub, updated!);
    return reply.send({ match: await serializeMatch(db, hub, updated!, me.id) });
  });

  // Update stake & variant during negotiation
  app.post("/api/billiards/matches/:id/stake", async (request, reply) => {
    const me = await requireAuth(request, reply, db);
    if (!me) return;
    const { id } = request.params as { id: string };
    const parsed = updateConfigSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: "Invalid stake/variant" });

    const [row] = await db
      .select()
      .from(billiardsMatches)
      .where(eq(billiardsMatches.id, id))
      .limit(1);
    if (!row || !getSeatForUser(row, me.id)) {
      return reply.code(404).send({ error: "Match not found" });
    }
    if (row.status !== "negotiating") {
      return reply.code(400).send({ error: "Can only change rules while negotiating" });
    }

    const [updated] = await db
      .update(billiardsMatches)
      .set({
        wager: parsed.data.wager ?? row.wager,
        variant: parsed.data.variant ?? row.variant,
        proposedByUserId: me.id,
        p1Ready: false,
        p2Ready: false,
        updatedAt: new Date(),
      })
      .where(eq(billiardsMatches.id, id))
      .returning();

    await notifyBothPlayers(db, hub, updated!);
    return reply.send({ match: await serializeMatch(db, hub, updated!, me.id) });
  });

  // Ready up (when both ready -> atomic escrow & start rack!)
  app.post("/api/billiards/matches/:id/ready", async (request, reply) => {
    const me = await requireAuth(request, reply, db);
    if (!me) return;
    const { id } = request.params as { id: string };
    const [row] = await db
      .select()
      .from(billiardsMatches)
      .where(eq(billiardsMatches.id, id))
      .limit(1);
    if (!row) return reply.code(404).send({ error: "Match not found" });
    const seat = getSeatForUser(row, me.id);
    if (!seat || row.status !== "negotiating" || !row.p2UserId) {
      return reply.code(400).send({ error: "Match is not ready for lock-in" });
    }

    const nextP1Ready = seat === "p1" ? !row.p1Ready : row.p1Ready;
    const nextP2Ready = seat === "p2" ? !row.p2Ready : row.p2Ready;

    if (!(nextP1Ready && nextP2Ready)) {
      const [updated] = await db
        .update(billiardsMatches)
        .set({ p1Ready: nextP1Ready, p2Ready: nextP2Ready, updatedAt: new Date() })
        .where(eq(billiardsMatches.id, id))
        .returning();
      await notifyBothPlayers(db, hub, updated!);
      return reply.send({ match: await serializeMatch(db, hub, updated!, me.id) });
    }

    // Both ready -> atomic escrow debit & rack start!
    try {
      const started = await db.transaction(async (tx) => {
        const now = new Date();
        const orderedIds = [row.p1UserId, row.p2UserId!].sort();
        const walletRows = await tx
          .select()
          .from(wallets)
          .where(inArray(wallets.userId, orderedIds))
          .for("update");
        const wMap = new Map(walletRows.map((w) => [w.userId, w]));
        for (const uid of orderedIds) {
          const w = wMap.get(uid);
          if (!w || w.balance < row.wager) {
            throw new Error("Insufficient balance to escrow match stake");
          }
        }
        for (const uid of orderedIds) {
          const w = wMap.get(uid)!;
          const nextBal = w.balance - row.wager;
          await tx
            .update(wallets)
            .set({ balance: nextBal, updatedAt: now })
            .where(eq(wallets.id, w.id));
          await tx.insert(ledgerEntries).values({
            userId: uid,
            walletId: w.id,
            type: "BILLIARDS_STAKE",
            amount: -row.wager,
            balanceAfter: nextBal,
            roundId: row.id,
          });
        }

        const starter: BilliardsSeat = row.gamesPlayed % 2 === 0 ? "p1" : "p2";
        const initialState = createInitialBilliardsState(row.variant as BilliardsVariant, starter);
        const [updated] = await tx
          .update(billiardsMatches)
          .set({
            status: "playing",
            p1Ready: true,
            p2Ready: true,
            gameState: initialState,
            winnerUserId: null,
            winReason: null,
            updatedAt: now,
          })
          .where(eq(billiardsMatches.id, row.id))
          .returning();
        return updated!;
      });

      await notifyBothPlayers(db, hub, started);
      return reply.send({ match: await serializeMatch(db, hub, started, me.id) });
    } catch (err) {
      return reply
        .code(400)
        .send({ error: err instanceof Error ? err.message : "Could not start match" });
    }
  });

  // Execute Player Action (shoot, place_cue, select_cue_ball)
  app.post("/api/billiards/matches/:id/action", async (request, reply) => {
    const me = await requireAuth(request, reply, db);
    if (!me) return;
    const { id } = request.params as { id: string };
    const parsed = actionSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: "Invalid billiards action" });

    const [row] = await db
      .select()
      .from(billiardsMatches)
      .where(eq(billiardsMatches.id, id))
      .limit(1);
    if (!row || row.status !== "playing" || !row.gameState) {
      return reply.code(400).send({ error: "Match is not currently in play" });
    }
    const seat = getSeatForUser(row, me.id);
    if (!seat) return reply.code(403).send({ error: "You are not in this match" });

    const curState = row.gameState as BilliardsGameState;
    let nextState: BilliardsGameState;
    try {
      if (parsed.data.type === "place_cue") {
        nextState = applyPlaceCueBall(curState, seat, parsed.data.x, parsed.data.y);
      } else if (parsed.data.type === "select_cue_ball") {
        nextState = applySelectCueBall(curState, seat, parsed.data.ballId);
      } else {
        nextState = applyBilliardsShot(curState, seat, parsed.data);
      }
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : "Invalid move" });
    }

    let updatedRow: BilliardsMatchRow;
    if (nextState.phase === "finished" && nextState.winner) {
      updatedRow = await settleFinishedMatch(
        db,
        row,
        nextState,
        nextState.winner,
        nextState.winReason ?? "win",
      );
    } else {
      const [u] = await db
        .update(billiardsMatches)
        .set({ gameState: nextState, updatedAt: new Date() })
        .where(eq(billiardsMatches.id, row.id))
        .returning();
      updatedRow = u!;
    }

    await notifyBothPlayers(db, hub, updatedRow);
    return reply.send({ match: await serializeMatch(db, hub, updatedRow, me.id) });
  });

  // Execute ONE animated Bot Shot (called by client right after human shot animation finishes!)
  app.post("/api/billiards/matches/:id/bot-turn", async (request, reply) => {
    const me = await requireAuth(request, reply, db);
    if (!me) return;
    const { id } = request.params as { id: string };
    const [row] = await db
      .select()
      .from(billiardsMatches)
      .where(eq(billiardsMatches.id, id))
      .limit(1);
    if (!row || !row.isBotMatch || row.p1UserId !== me.id) {
      return reply.code(404).send({ error: "Bot match not found" });
    }
    if (row.status !== "playing" || !row.gameState) {
      return reply.send({ match: await serializeMatch(db, hub, row, me.id) });
    }

    let state = row.gameState as BilliardsGameState;
    if (state.turn !== "p2" || state.phase === "finished") {
      return reply.send({ match: await serializeMatch(db, hub, row, me.id) });
    }

    const profile = (row.botProfile as BilliardsBotProfile | null) ?? "professional";
    const botShot = computeBilliardsBotShot(state, profile, secureRandomFloat);
    if (botShot.placeCue && state.ballInHand) {
      try {
        state = applyPlaceCueBall(state, "p2", botShot.placeCue.x, botShot.placeCue.y);
      } catch {
        // fallback to current cue position
      }
    }
    const nextState = applyBilliardsShot(state, "p2", {
      cueBallId: botShot.cueBallId,
      angle: botShot.angle,
      power: botShot.power,
      spinX: botShot.spinX,
      spinY: botShot.spinY,
    });

    let updatedRow: BilliardsMatchRow;
    if (nextState.phase === "finished" && nextState.winner) {
      updatedRow = await settleFinishedMatch(
        db,
        row,
        nextState,
        nextState.winner,
        nextState.winReason ?? "win",
      );
    } else {
      const [u] = await db
        .update(billiardsMatches)
        .set({ gameState: nextState, updatedAt: new Date() })
        .where(eq(billiardsMatches.id, row.id))
        .returning();
      updatedRow = u!;
    }

    return reply.send({ match: await serializeMatch(db, hub, updatedRow, me.id) });
  });

  // Forfeit
  app.post("/api/billiards/matches/:id/forfeit", async (request, reply) => {
    const me = await requireAuth(request, reply, db);
    if (!me) return;
    const { id } = request.params as { id: string };
    const [row] = await db
      .select()
      .from(billiardsMatches)
      .where(eq(billiardsMatches.id, id))
      .limit(1);
    if (!row || row.status !== "playing" || !row.gameState) {
      return reply.code(400).send({ error: "Match is not active" });
    }
    const seat = getSeatForUser(row, me.id);
    if (!seat) return reply.code(403).send({ error: "Not in this match" });

    const winnerSeat: BilliardsSeat = seat === "p1" ? "p2" : "p1";
    const curState = row.gameState as BilliardsGameState;
    const finishedState: BilliardsGameState = {
      ...curState,
      phase: "finished",
      winner: winnerSeat,
      winReason: "forfeit",
      lastCallout: "Player forfeited the rack.",
    };
    const updatedRow = await settleFinishedMatch(db, row, finishedState, winnerSeat, "forfeit");
    await notifyBothPlayers(db, hub, updatedRow);
    return reply.send({ match: await serializeMatch(db, hub, updatedRow, me.id) });
  });

  // Rematch
  app.post("/api/billiards/matches/:id/rematch", async (request, reply) => {
    const me = await requireAuth(request, reply, db);
    if (!me) return;
    const { id } = request.params as { id: string };
    const [row] = await db
      .select()
      .from(billiardsMatches)
      .where(eq(billiardsMatches.id, id))
      .limit(1);
    if (!row || row.status !== "game_over") {
      return reply.code(400).send({ error: "Rematch is only available after game over" });
    }
    const seat = getSeatForUser(row, me.id);
    if (!seat) return reply.code(403).send({ error: "Not in this match" });

    if (row.isBotMatch) {
      const nextState = createInitialBilliardsState(row.variant as BilliardsVariant, "p1");
      const [updated] = await db
        .update(billiardsMatches)
        .set({
          status: "playing",
          gameState: nextState,
          winnerUserId: null,
          winReason: null,
          p1Rematch: false,
          p2Rematch: true,
          updatedAt: new Date(),
          finishedAt: null,
        })
        .where(eq(billiardsMatches.id, row.id))
        .returning();
      return reply.send({ match: await serializeMatch(db, hub, updated!, me.id) });
    }

    const nextP1Rematch = seat === "p1" ? true : row.p1Rematch;
    const nextP2Rematch = seat === "p2" ? true : row.p2Rematch;
    const bothWant = nextP1Rematch && nextP2Rematch;

    const [updated] = await db
      .update(billiardsMatches)
      .set({
        status: bothWant ? "negotiating" : "game_over",
        p1Rematch: bothWant ? false : nextP1Rematch,
        p2Rematch: bothWant ? false : nextP2Rematch,
        p1Ready: false,
        p2Ready: false,
        updatedAt: new Date(),
      })
      .where(eq(billiardsMatches.id, row.id))
      .returning();

    await notifyBothPlayers(db, hub, updated!);
    return reply.send({ match: await serializeMatch(db, hub, updated!, me.id) });
  });

  // Finish & close series
  app.post("/api/billiards/matches/:id/finish", async (request, reply) => {
    const me = await requireAuth(request, reply, db);
    if (!me) return;
    const { id } = request.params as { id: string };
    const [row] = await db
      .select()
      .from(billiardsMatches)
      .where(eq(billiardsMatches.id, id))
      .limit(1);
    if (!row || !getSeatForUser(row, me.id)) {
      return reply.code(404).send({ error: "Match not found" });
    }
    const [updated] = await db
      .update(billiardsMatches)
      .set({ status: "finished", updatedAt: new Date() })
      .where(eq(billiardsMatches.id, row.id))
      .returning();
    await notifyBothPlayers(db, hub, updated!);
    return reply.send({ match: await serializeMatch(db, hub, updated!, me.id) });
  });

  // ELO Leaderboard
  app.get("/api/billiards/leaderboard", async (_request, reply) => {
    const rows = await db
      .select({
        userId: billiardsStats.userId,
        username: users.username,
        elo: billiardsStats.elo,
        wins: billiardsStats.wins,
        losses: billiardsStats.losses,
        ballsPotted: billiardsStats.ballsPotted,
        winStreak: billiardsStats.winStreak,
        bestStreak: billiardsStats.bestStreak,
        netProfit: billiardsStats.netProfit,
        totalWagered: billiardsStats.totalWagered,
      })
      .from(billiardsStats)
      .innerJoin(users, eq(billiardsStats.userId, users.id))
      .orderBy(desc(billiardsStats.elo), desc(billiardsStats.wins))
      .limit(30);

    return reply.send({
      leaderboard: rows.map((r, i) => {
        const gp = r.wins + r.losses;
        return {
          rank: i + 1,
          ...r,
          gamesPlayed: gp,
          winRate: gp > 0 ? Math.round((r.wins / gp) * 100) : 0,
          online: hub.isOnline(r.userId),
        };
      }),
    });
  });
}
