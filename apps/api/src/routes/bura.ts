import { randomBytes } from "node:crypto";
import {
  type BuraMatchRow,
  type CasinoDatabase,
  and,
  buraMatches,
  buraStats,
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
  type BuraAction,
  type BuraBotProfile,
  type BuraGameState,
  type BuraPlayerView,
  type BuraSeat,
  type BuraTargetScore,
  DEFAULT_BURA_TARGET,
  DEFAULT_BURA_WAGER,
  applyBuraAction,
  buildBuraPlayerView,
  calculateBuraEloUpdate,
  createInitialBuraState,
  getBuraBotProfileInfo,
  pickRandomBuraBotProfile,
  runPendingBuraBotTurns,
} from "@casino/game-bura/logic";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { resolveAuthenticatedUser } from "../security.js";
import type { LiveBetHub } from "../ws.js";

function secureRandomFloat(): number {
  return randomBytes(4).readUInt32BE(0) / 0x1_0000_0000;
}

const createMatchSchema = z.object({
  friendUserId: z.string().uuid(),
  wager: z.number().int().min(100).max(1_000_000).default(DEFAULT_BURA_WAGER),
  targetScore: z.union([z.literal(11), z.literal(21)]).default(DEFAULT_BURA_TARGET),
});

const createBotMatchSchema = z.object({
  botProfile: z.enum(["beginner", "professional", "guru", "random"]).default("random"),
  targetScore: z.union([z.literal(11), z.literal(21)]).default(DEFAULT_BURA_TARGET),
});

const updateConfigSchema = z.object({
  wager: z.number().int().min(100).max(1_000_000).optional(),
  targetScore: z.union([z.literal(11), z.literal(21)]).optional(),
});

const actionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("attack"),
    cardIds: z.array(z.string().min(3).max(20)).min(1).max(3),
  }),
  z.object({
    type: z.literal("defend"),
    cardIds: z.array(z.string().min(3).max(20)).min(1).max(3),
    faceDown: z.boolean().optional(),
  }),
  z.object({ type: z.literal("declare_31") }),
  z.object({ type: z.literal("declare_bura") }),
  z.object({ type: z.literal("declare_malutka") }),
  z.object({ type: z.literal("declare_moscow") }),
  z.object({ type: z.literal("raise") }),
  z.object({ type: z.literal("accept_raise") }),
  z.object({ type: z.literal("fold_raise") }),
]);

export interface SerializedBuraMatch {
  readonly id: string;
  readonly status: string;
  readonly targetScore: BuraTargetScore;
  readonly isBotMatch: boolean;
  readonly botProfile: BuraBotProfile | null;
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
  readonly view: BuraPlayerView | null;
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
    .select({ status: friendships.status })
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
  return row?.status === "accepted";
}

async function ensureStatsRow(db: CasinoDatabase, userId: string): Promise<void> {
  await db.insert(buraStats).values({ userId }).onConflictDoNothing();
}

async function serializeBuraMatchForViewer(
  db: CasinoDatabase,
  hub: LiveBetHub,
  match: BuraMatchRow,
  viewerUserId: string,
): Promise<SerializedBuraMatch> {
  const playerIds = [match.p1UserId, ...(match.p2UserId ? [match.p2UserId] : [])];
  const [userRows, statsRows] = await Promise.all([
    db
      .select({ id: users.id, username: users.username })
      .from(users)
      .where(inArray(users.id, playerIds)),
    db.select().from(buraStats).where(inArray(buraStats.userId, playerIds)),
  ]);

  const userMap = new Map(userRows.map((u) => [u.id, u.username]));
  const statsMap = new Map(statsRows.map((s) => [s.userId, s.elo]));

  const viewerSeat: BuraSeat = viewerUserId === match.p1UserId ? "p1" : "p2";
  const rawState = (match.gameState as BuraGameState | null) ?? null;
  const view = rawState ? buildBuraPlayerView(rawState, viewerSeat) : null;
  const botProfile = (match.botProfile as BuraBotProfile | null) ?? null;
  const botInfo = botProfile ? getBuraBotProfileInfo(botProfile) : null;
  const botElo = botProfile === "guru" ? 1850 : botProfile === "professional" ? 1450 : 950;

  return {
    id: match.id,
    status: match.status,
    targetScore: match.targetScore === 21 ? 21 : 11,
    isBotMatch: match.isBotMatch,
    botProfile,
    wager: match.wager,
    proposedByUserId: match.proposedByUserId,
    p1: {
      userId: match.p1UserId,
      username: userMap.get(match.p1UserId) ?? "Player 1",
      elo: statsMap.get(match.p1UserId) ?? 1200,
      online: hub.isOnline(match.p1UserId),
      ready: match.p1Ready,
      rematch: match.p1Rematch,
      score: match.p1Score,
    },
    p2: match.isBotMatch
      ? {
          userId: "bot",
          username: botInfo ? `${botInfo.icon} ${botInfo.defaultName} Bot` : "🤖 Bura Bot",
          elo: botElo,
          online: true,
          ready: true,
          rematch: true,
          score: match.p2Score,
        }
      : !match.p2UserId
        ? {
            userId: "open",
            username: "🔗 Open Play Link",
            elo: 1200,
            online: false,
            ready: false,
            rematch: false,
            score: match.p2Score,
          }
        : {
            userId: match.p2UserId,
            username: userMap.get(match.p2UserId) ?? "Player 2",
            elo: statsMap.get(match.p2UserId) ?? 1200,
            online: hub.isOnline(match.p2UserId),
            ready: match.p2Ready,
            rematch: match.p2Rematch,
            score: match.p2Score,
          },
    gamesPlayed: match.gamesPlayed,
    view,
    winnerUserId: match.winnerUserId ?? null,
    winReason: match.winReason ?? null,
    createdAt: match.createdAt.toISOString(),
    updatedAt: match.updatedAt.toISOString(),
    finishedAt: match.finishedAt ? match.finishedAt.toISOString() : null,
  };
}

async function settleCompletedBuraMatch(
  db: CasinoDatabase,
  hub: LiveBetHub,
  match: BuraMatchRow,
  finalState: BuraGameState,
  overrideWinnerSeat?: BuraSeat,
): Promise<{
  updatedMatch: BuraMatchRow;
  p1Balance: number;
  p2Balance: number;
}> {
  const winnerSeat = overrideWinnerSeat ?? finalState.winnerSeat;
  const winReason = overrideWinnerSeat ? "forfeit" : (finalState.winReason ?? "declared_31");

  if (match.isBotMatch || !match.p2UserId) {
    const winnerUserId = winnerSeat === "p1" ? match.p1UserId : null;
    const [updatedMatch] = await db
      .update(buraMatches)
      .set({
        status: "game_over",
        gameState: finalState,
        winnerUserId,
        winReason,
        p1Score: match.p1Score + (winnerSeat === "p1" ? 1 : 0),
        p2Score: match.p2Score + (winnerSeat === "p2" ? 1 : 0),
        gamesPlayed: match.gamesPlayed + 1,
        p1Ready: false,
        p2Ready: true,
        p1Rematch: false,
        p2Rematch: true,
        updatedAt: new Date(),
      })
      .where(eq(buraMatches.id, match.id))
      .returning();
    return { updatedMatch: updatedMatch!, p1Balance: 0, p2Balance: 0 };
  }

  const p2UserId = match.p2UserId;
  const winnerUserId = winnerSeat === "p1" ? match.p1UserId : winnerSeat === "p2" ? p2UserId : null;
  const pot = match.wager * 2;
  const orderedIds = [match.p1UserId, p2UserId].sort();

  const settled = await db.transaction(async (tx) => {
    const lockedWallets = await tx
      .select()
      .from(wallets)
      .where(inArray(wallets.userId, orderedIds))
      .for("update");

    const walletMap = new Map(lockedWallets.map((w) => [w.userId, w]));
    const p1Wallet = walletMap.get(match.p1UserId);
    const p2Wallet = walletMap.get(p2UserId);
    if (!p1Wallet || !p2Wallet) {
      throw new Error("Player wallet not found during Bura settlement");
    }

    let p1Balance = p1Wallet.balance;
    let p2Balance = p2Wallet.balance;

    if (winnerUserId) {
      const winnerWallet = walletMap.get(winnerUserId)!;
      const newWinBal = winnerWallet.balance + pot;
      await tx
        .update(wallets)
        .set({ balance: newWinBal, updatedAt: new Date() })
        .where(eq(wallets.userId, winnerUserId));

      await tx.insert(ledgerEntries).values({
        walletId: winnerWallet.id,
        userId: winnerUserId,
        type: "BURA_WIN",
        amount: pot,
        balanceAfter: newWinBal,
        roundId: match.id,
      });

      if (winnerUserId === match.p1UserId) {
        p1Balance = newWinBal;
      } else {
        p2Balance = newWinBal;
      }
    }

    await tx
      .insert(buraStats)
      .values([{ userId: match.p1UserId }, { userId: p2UserId }])
      .onConflictDoNothing();

    const statRows = await tx.select().from(buraStats).where(inArray(buraStats.userId, orderedIds));
    const sMap = new Map(statRows.map((s) => [s.userId, s]));
    const s1 = sMap.get(match.p1UserId)!;
    const s2 = sMap.get(p2UserId)!;

    const p1Result: 0 | 0.5 | 1 = winnerSeat === "p1" ? 1 : winnerSeat === "p2" ? 0 : 0.5;
    const { newP1Elo, newP2Elo } = calculateBuraEloUpdate(s1.elo, s2.elo, p1Result);

    const p1WinStreak = p1Result === 1 ? s1.winStreak + 1 : 0;
    const p2WinStreak = p1Result === 0 ? s2.winStreak + 1 : 0;
    const p1ProfitDelta = p1Result === 1 ? match.wager : p1Result === 0 ? -match.wager : 0;
    const p2ProfitDelta = p1Result === 0 ? match.wager : p1Result === 1 ? -match.wager : 0;

    await tx
      .update(buraStats)
      .set({
        elo: newP1Elo,
        wins: s1.wins + (p1Result === 1 ? 1 : 0),
        losses: s1.losses + (p1Result === 0 ? 1 : 0),
        burasHit: s1.burasHit + (finalState.burasHit?.p1 ?? 0),
        winStreak: p1WinStreak,
        bestStreak: Math.max(s1.bestStreak, p1WinStreak),
        netProfit: s1.netProfit + p1ProfitDelta,
        totalWagered: s1.totalWagered + match.wager,
        updatedAt: new Date(),
      })
      .where(eq(buraStats.userId, match.p1UserId));

    await tx
      .update(buraStats)
      .set({
        elo: newP2Elo,
        wins: s2.wins + (p1Result === 0 ? 1 : 0),
        losses: s2.losses + (p1Result === 1 ? 1 : 0),
        burasHit: s2.burasHit + (finalState.burasHit?.p2 ?? 0),
        winStreak: p2WinStreak,
        bestStreak: Math.max(s2.bestStreak, p2WinStreak),
        netProfit: s2.netProfit + p2ProfitDelta,
        totalWagered: s2.totalWagered + match.wager,
        updatedAt: new Date(),
      })
      .where(eq(buraStats.userId, p2UserId));

    const [updatedMatch] = await tx
      .update(buraMatches)
      .set({
        status: "game_over",
        gameState: finalState,
        winnerUserId,
        winReason,
        p1Score: match.p1Score + (winnerSeat === "p1" ? 1 : 0),
        p2Score: match.p2Score + (winnerSeat === "p2" ? 1 : 0),
        gamesPlayed: match.gamesPlayed + 1,
        p1Ready: false,
        p2Ready: false,
        p1Rematch: false,
        p2Rematch: false,
        updatedAt: new Date(),
      })
      .where(eq(buraMatches.id, match.id))
      .returning();

    return { updatedMatch: updatedMatch!, p1Balance, p2Balance };
  });

  hub.sendToUser(match.p1UserId, { type: "wallet:update", balance: settled.p1Balance });
  hub.sendToUser(p2UserId, { type: "wallet:update", balance: settled.p2Balance });

  return settled;
}

export function registerBuraRoutes(
  app: FastifyInstance,
  db: CasinoDatabase,
  hub: LiveBetHub,
): void {
  const pushMatchToBoth = async (
    match: BuraMatchRow,
    eventType: "bura:invite" | "bura:update",
  ): Promise<{ p1View: SerializedBuraMatch; p2View: SerializedBuraMatch | null }> => {
    const p1View = await serializeBuraMatchForViewer(db, hub, match, match.p1UserId);
    if (match.isBotMatch || !match.p2UserId) {
      return { p1View, p2View: null };
    }
    const p2View = await serializeBuraMatchForViewer(db, hub, match, match.p2UserId);
    hub.sendToUser(match.p1UserId, { type: eventType, match: p1View });
    hub.sendToUser(match.p2UserId, { type: eventType, match: p2View });
    return { p1View, p2View };
  };

  /** GET /api/bura/leaderboard — public ELO rankings */
  app.get("/api/bura/leaderboard", async (_request, reply) => {
    const rows = await db
      .select({
        userId: buraStats.userId,
        username: users.username,
        elo: buraStats.elo,
        wins: buraStats.wins,
        losses: buraStats.losses,
        burasHit: buraStats.burasHit,
        winStreak: buraStats.winStreak,
        bestStreak: buraStats.bestStreak,
        netProfit: buraStats.netProfit,
        totalWagered: buraStats.totalWagered,
      })
      .from(buraStats)
      .innerJoin(users, eq(users.id, buraStats.userId))
      .orderBy(desc(buraStats.elo), desc(buraStats.wins))
      .limit(50);

    const leaderboard = rows
      .filter((r) => r.wins + r.losses > 0)
      .map((r, idx) => {
        const total = r.wins + r.losses;
        return {
          rank: idx + 1,
          userId: r.userId,
          username: r.username,
          elo: r.elo,
          wins: r.wins,
          losses: r.losses,
          burasHit: r.burasHit,
          gamesPlayed: total,
          winRate: total > 0 ? Math.round((r.wins / total) * 100) : 0,
          winStreak: r.winStreak,
          bestStreak: r.bestStreak,
          netProfit: r.netProfit,
          totalWagered: r.totalWagered,
          online: hub.isOnline(r.userId),
        };
      });

    return reply.send({ leaderboard });
  });

  /** GET /api/bura/matches — list active and recent matches */
  app.get("/api/bura/matches", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const rows = await db
      .select()
      .from(buraMatches)
      .where(or(eq(buraMatches.p1UserId, user.id), eq(buraMatches.p2UserId, user.id)))
      .orderBy(desc(buraMatches.updatedAt))
      .limit(30);

    const matches = await Promise.all(
      rows.map((m) => serializeBuraMatchForViewer(db, hub, m, user.id)),
    );
    return reply.send({ matches });
  });

  /** GET /api/bura/matches/:id — fetch single match viewer-safe state */
  app.get("/api/bura/matches/:id", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const { id } = request.params as { id: string };
    const [match] = await db.select().from(buraMatches).where(eq(buraMatches.id, id)).limit(1);
    if (!match || (match.p1UserId !== user.id && match.p2UserId !== user.id)) {
      return reply.code(404).send({ error: "Bura match not found" });
    }

    const serialized = await serializeBuraMatchForViewer(db, hub, match, user.id);
    return reply.send({ match: serialized });
  });

  /** POST /api/bura/matches/bot — instant $0 Free Practice vs Beginner / Professional / Guru NPC */
  app.post("/api/bura/matches/bot", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const parsed = createBotMatchSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid bot match options" });
    }

    const resolvedProfile: BuraBotProfile =
      parsed.data.botProfile === "random"
        ? pickRandomBuraBotProfile(secureRandomFloat)
        : parsed.data.botProfile;

    await ensureStatsRow(db, user.id);
    const initial = createInitialBuraState(parsed.data.targetScore, secureRandomFloat, "p1");

    const [created] = await db
      .insert(buraMatches)
      .values({
        p1UserId: user.id,
        p2UserId: null,
        isBotMatch: true,
        botProfile: resolvedProfile,
        status: "playing",
        targetScore: parsed.data.targetScore,
        wager: 0,
        proposedByUserId: user.id,
        p1Ready: true,
        p2Ready: true,
        p1Rematch: false,
        p2Rematch: true,
        gameState: initial,
      })
      .returning();

    const view = await serializeBuraMatchForViewer(db, hub, created!, user.id);
    return reply.code(201).send({ match: view });
  });

  /** POST /api/bura/matches — challenge a friend ($50 default stake) */
  app.post("/api/bura/matches", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const parsed = createMatchSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid challenge payload" });
    }

    const { friendUserId, wager, targetScore } = parsed.data;
    if (friendUserId === user.id) {
      return reply.code(400).send({ error: "You cannot challenge yourself" });
    }
    if (!(await areFriends(db, user.id, friendUserId))) {
      return reply.code(403).send({ error: "You can only challenge accepted friends" });
    }

    await Promise.all([ensureStatsRow(db, user.id), ensureStatsRow(db, friendUserId)]);

    const [created] = await db
      .insert(buraMatches)
      .values({
        p1UserId: user.id,
        p2UserId: friendUserId,
        status: "pending_invite",
        targetScore,
        wager,
        proposedByUserId: user.id,
      })
      .returning();

    const views = await pushMatchToBoth(created!, "bura:invite");
    return reply.code(201).send({ match: views.p1View });
  });

  /** POST /api/bura/matches/:id/accept */
  app.post("/api/bura/matches/:id/accept", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const { id } = request.params as { id: string };
    const [match] = await db.select().from(buraMatches).where(eq(buraMatches.id, id)).limit(1);
    if (!match || match.p2UserId !== user.id) {
      return reply.code(404).send({ error: "Challenge not found" });
    }
    if (match.status !== "pending_invite") {
      return reply.code(400).send({ error: "Challenge is no longer pending" });
    }

    const [updated] = await db
      .update(buraMatches)
      .set({ status: "negotiating", updatedAt: new Date() })
      .where(eq(buraMatches.id, match.id))
      .returning();

    const views = await pushMatchToBoth(updated!, "bura:update");
    return reply.send({ match: views.p2View });
  });

  /** POST /api/bura/matches/:id/decline */
  app.post("/api/bura/matches/:id/decline", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const { id } = request.params as { id: string };
    const [match] = await db.select().from(buraMatches).where(eq(buraMatches.id, id)).limit(1);
    if (!match || (match.p1UserId !== user.id && match.p2UserId !== user.id)) {
      return reply.code(404).send({ error: "Bura match not found" });
    }
    if (match.status !== "pending_invite" && match.status !== "negotiating") {
      return reply.code(400).send({ error: "Match cannot be declined in this state" });
    }

    const [updated] = await db
      .update(buraMatches)
      .set({ status: "declined", updatedAt: new Date() })
      .where(eq(buraMatches.id, match.id))
      .returning();

    const views = await pushMatchToBoth(updated!, "bura:update");
    return reply.send({ match: user.id === match.p1UserId ? views.p1View : views.p2View });
  });

  /** POST /api/bura/matches/:id/stake — negotiate stake & target score (11 or 21) */
  app.post("/api/bura/matches/:id/stake", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const parsed = updateConfigSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid stake or target score" });
    }

    const { id } = request.params as { id: string };
    const [match] = await db.select().from(buraMatches).where(eq(buraMatches.id, id)).limit(1);
    if (!match || (match.p1UserId !== user.id && match.p2UserId !== user.id)) {
      return reply.code(404).send({ error: "Bura match not found" });
    }
    if (match.status !== "negotiating") {
      return reply.code(400).send({ error: "Settings can only be changed before Ready" });
    }

    const [updated] = await db
      .update(buraMatches)
      .set({
        wager: parsed.data.wager ?? match.wager,
        targetScore: parsed.data.targetScore ?? match.targetScore,
        proposedByUserId: user.id,
        p1Ready: false,
        p2Ready: false,
        updatedAt: new Date(),
      })
      .where(eq(buraMatches.id, match.id))
      .returning();

    const views = await pushMatchToBoth(updated!, "bura:update");
    return reply.send({ match: user.id === match.p1UserId ? views.p1View : views.p2View });
  });

  /** POST /api/bura/matches/:id/ready — lock stakes atomically and deal Round 1 */
  app.post("/api/bura/matches/:id/ready", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const { id } = request.params as { id: string };
    const [match] = await db.select().from(buraMatches).where(eq(buraMatches.id, id)).limit(1);
    if (!match || (match.p1UserId !== user.id && match.p2UserId !== user.id)) {
      return reply.code(404).send({ error: "Bura match not found" });
    }
    if (match.status !== "negotiating" || !match.p2UserId) {
      return reply.code(400).send({ error: "Match is not in stake negotiation" });
    }

    const isP1 = user.id === match.p1UserId;
    const nextP1Ready = isP1 ? true : match.p1Ready;
    const nextP2Ready = isP1 ? match.p2Ready : true;
    const p2Id = match.p2UserId;

    const result = await db.transaction(async (tx) => {
      if (!(nextP1Ready && nextP2Ready)) {
        const [partial] = await tx
          .update(buraMatches)
          .set({ p1Ready: nextP1Ready, p2Ready: nextP2Ready, updatedAt: new Date() })
          .where(eq(buraMatches.id, match.id))
          .returning();
        return { match: partial!, started: false, p1Balance: 0, p2Balance: 0 };
      }

      const orderedIds = [match.p1UserId, p2Id].sort();
      const lockedWallets = await tx
        .select()
        .from(wallets)
        .where(inArray(wallets.userId, orderedIds))
        .for("update");
      const wMap = new Map(lockedWallets.map((w) => [w.userId, w]));
      const p1W = wMap.get(match.p1UserId);
      const p2W = wMap.get(p2Id);
      if (!p1W || !p2W) {
        return { error: "Player wallet missing", status: 400 as const };
      }
      if (p1W.balance < match.wager) {
        return { error: "Player 1 has insufficient balance for this stake", status: 400 as const };
      }
      if (p2W.balance < match.wager) {
        return { error: "Player 2 has insufficient balance for this stake", status: 400 as const };
      }

      const newP1Bal = p1W.balance - match.wager;
      const newP2Bal = p2W.balance - match.wager;

      await tx
        .update(wallets)
        .set({ balance: newP1Bal, updatedAt: new Date() })
        .where(eq(wallets.userId, match.p1UserId));
      await tx
        .update(wallets)
        .set({ balance: newP2Bal, updatedAt: new Date() })
        .where(eq(wallets.userId, p2Id));

      await tx.insert(ledgerEntries).values([
        {
          walletId: p1W.id,
          userId: match.p1UserId,
          type: "BURA_STAKE",
          amount: -match.wager,
          balanceAfter: newP1Bal,
          roundId: match.id,
        },
        {
          walletId: p2W.id,
          userId: p2Id,
          type: "BURA_STAKE",
          amount: -match.wager,
          balanceAfter: newP2Bal,
          roundId: match.id,
        },
      ]);

      const targetScore: BuraTargetScore = match.targetScore === 21 ? 21 : 11;
      const firstLeader: BuraSeat = match.gamesPlayed % 2 === 0 ? "p1" : "p2";
      const initial = createInitialBuraState(targetScore, secureRandomFloat, firstLeader);

      const [started] = await tx
        .update(buraMatches)
        .set({
          status: "playing",
          p1Ready: true,
          p2Ready: true,
          gameState: initial,
          winnerUserId: null,
          winReason: null,
          updatedAt: new Date(),
        })
        .where(eq(buraMatches.id, match.id))
        .returning();

      return { match: started!, started: true, p1Balance: newP1Bal, p2Balance: newP2Bal };
    });

    if (!("match" in result) || !result.match) {
      return reply.code(result.status ?? 400).send({ error: result.error ?? "Failed" });
    }

    if (result.started) {
      hub.sendToUser(result.match.p1UserId, { type: "wallet:update", balance: result.p1Balance });
      if (result.match.p2UserId) {
        hub.sendToUser(result.match.p2UserId, { type: "wallet:update", balance: result.p2Balance });
      }
    }

    const views = await pushMatchToBoth(result.match, "bura:update");
    return reply.send({
      match: user.id === result.match.p1UserId ? views.p1View : views.p2View,
    });
  });

  /** POST /api/bura/matches/:id/action — attack, defend, declare_31, bura, malutka, moscow, raise, accept, fold */
  app.post("/api/bura/matches/:id/action", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const parsed = actionSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid Bura action" });
    }

    const { id } = request.params as { id: string };
    const [match] = await db.select().from(buraMatches).where(eq(buraMatches.id, id)).limit(1);
    if (!match || (match.p1UserId !== user.id && match.p2UserId !== user.id)) {
      return reply.code(404).send({ error: "Bura match not found" });
    }
    if (match.status !== "playing" || !match.gameState) {
      return reply.code(400).send({ error: "Match is not currently live" });
    }

    const seat: BuraSeat = user.id === match.p1UserId ? "p1" : "p2";
    const currentState = match.gameState as BuraGameState;

    let nextState: BuraGameState;
    try {
      nextState = applyBuraAction(currentState, seat, parsed.data as BuraAction, secureRandomFloat);
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : "Illegal move",
      });
    }

    if (match.isBotMatch && nextState.phase !== "finished") {
      const botProfile = (match.botProfile as BuraBotProfile) ?? "professional";
      nextState = runPendingBuraBotTurns(nextState, botProfile, secureRandomFloat);
    }

    if (nextState.phase === "finished") {
      const settled = await settleCompletedBuraMatch(db, hub, match, nextState);
      const views = await pushMatchToBoth(settled.updatedMatch, "bura:update");
      return reply.send({ match: seat === "p1" ? views.p1View : views.p2View });
    }

    const [updated] = await db
      .update(buraMatches)
      .set({ gameState: nextState, updatedAt: new Date() })
      .where(eq(buraMatches.id, match.id))
      .returning();

    const views = await pushMatchToBoth(updated!, "bura:update");
    return reply.send({ match: seat === "p1" ? views.p1View : views.p2View });
  });

  /** POST /api/bura/matches/:id/forfeit */
  app.post("/api/bura/matches/:id/forfeit", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const { id } = request.params as { id: string };
    const [match] = await db.select().from(buraMatches).where(eq(buraMatches.id, id)).limit(1);
    if (!match || (match.p1UserId !== user.id && match.p2UserId !== user.id)) {
      return reply.code(404).send({ error: "Bura match not found" });
    }
    if (match.status !== "playing" || !match.gameState) {
      return reply.code(400).send({ error: "No live game to forfeit" });
    }

    const winnerSeat: BuraSeat = user.id === match.p1UserId ? "p2" : "p1";
    const finalState: BuraGameState = {
      ...(match.gameState as BuraGameState),
      phase: "finished",
      winnerSeat,
      winReason: "forfeit",
      lastEvent: "Player resigned the match.",
    };

    const settled = await settleCompletedBuraMatch(db, hub, match, finalState, winnerSeat);
    const views = await pushMatchToBoth(settled.updatedMatch, "bura:update");
    return reply.send({ match: user.id === match.p1UserId ? views.p1View : views.p2View });
  });

  /** POST /api/bura/matches/:id/rematch */
  app.post("/api/bura/matches/:id/rematch", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const { id } = request.params as { id: string };
    const [match] = await db.select().from(buraMatches).where(eq(buraMatches.id, id)).limit(1);
    if (!match || (match.p1UserId !== user.id && match.p2UserId !== user.id)) {
      return reply.code(404).send({ error: "Bura match not found" });
    }
    if (match.status !== "game_over") {
      return reply.code(400).send({ error: "Rematch is only available after a match finishes" });
    }

    if (match.isBotMatch) {
      const targetScore: BuraTargetScore = match.targetScore === 21 ? 21 : 11;
      const botProfile = (match.botProfile as BuraBotProfile) ?? "professional";
      const firstLeader: BuraSeat = match.gamesPlayed % 2 === 0 ? "p1" : "p2";
      const nextState = runPendingBuraBotTurns(
        createInitialBuraState(targetScore, secureRandomFloat, firstLeader),
        botProfile,
        secureRandomFloat,
      );
      const [restarted] = await db
        .update(buraMatches)
        .set({
          status: "playing",
          p1Ready: true,
          p2Ready: true,
          p1Rematch: false,
          p2Rematch: true,
          gameState: nextState,
          winnerUserId: null,
          winReason: null,
          updatedAt: new Date(),
        })
        .where(eq(buraMatches.id, match.id))
        .returning();
      const views = await pushMatchToBoth(restarted!, "bura:update");
      return reply.send({ match: views.p1View });
    }

    const isP1 = user.id === match.p1UserId;
    const nextP1Rematch = isP1 ? true : match.p1Rematch;
    const nextP2Rematch = isP1 ? match.p2Rematch : true;
    const bothAgreed = nextP1Rematch && nextP2Rematch;

    const [updated] = await db
      .update(buraMatches)
      .set({
        status: bothAgreed ? "negotiating" : "game_over",
        p1Rematch: bothAgreed ? false : nextP1Rematch,
        p2Rematch: bothAgreed ? false : nextP2Rematch,
        p1Ready: false,
        p2Ready: false,
        updatedAt: new Date(),
      })
      .where(eq(buraMatches.id, match.id))
      .returning();

    const views = await pushMatchToBoth(updated!, "bura:update");
    return reply.send({ match: isP1 ? views.p1View : views.p2View });
  });

  /** POST /api/bura/matches/:id/finish */
  app.post("/api/bura/matches/:id/finish", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const { id } = request.params as { id: string };
    const [match] = await db.select().from(buraMatches).where(eq(buraMatches.id, id)).limit(1);
    if (!match || (match.p1UserId !== user.id && match.p2UserId !== user.id)) {
      return reply.code(404).send({ error: "Bura match not found" });
    }
    if (match.status === "playing") {
      return reply.code(400).send({ error: "Resign or finish the active game before closing" });
    }

    const [updated] = await db
      .update(buraMatches)
      .set({ status: "finished", finishedAt: new Date(), updatedAt: new Date() })
      .where(eq(buraMatches.id, match.id))
      .returning();

    const views = await pushMatchToBoth(updated!, "bura:update");
    return reply.send({ match: user.id === match.p1UserId ? views.p1View : views.p2View });
  });
}
