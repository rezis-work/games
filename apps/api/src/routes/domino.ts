import { randomBytes } from "node:crypto";
import {
  type CasinoDatabase,
  type DominoMatchRow,
  and,
  desc,
  dominoMatches,
  dominoStats,
  eq,
  friendships,
  inArray,
  ledgerEntries,
  or,
  users,
  wallets,
} from "@casino/db";
import {
  DEFAULT_DOMINO_TARGET,
  DEFAULT_DOMINO_VARIANT,
  DEFAULT_DOMINO_WAGER,
  type DominoAction,
  type DominoBotProfile,
  type DominoGameState,
  type DominoPlayerView,
  type DominoSeat,
  type DominoTargetScore,
  type DominoVariant,
  applyDominoAction,
  buildDominoPlayerView,
  calculateDominoEloUpdate,
  createInitialDominoState,
  getDominoBotProfileInfo,
  pickRandomDominoBotProfile,
  runPendingDominoBotTurns,
} from "@casino/game-domino/logic";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { resolveAuthenticatedUser } from "../security.js";
import type { LiveBetHub } from "../ws.js";

function secureRandomFloat(): number {
  return randomBytes(4).readUInt32BE(0) / 0x1_0000_0000;
}

const createMatchSchema = z.object({
  friendUserId: z.string().uuid(),
  wager: z.number().int().min(100).max(1_000_000).default(DEFAULT_DOMINO_WAGER),
  variant: z.enum(["draw", "block"]).default(DEFAULT_DOMINO_VARIANT),
  targetScore: z.union([z.literal(100), z.literal(150)]).default(DEFAULT_DOMINO_TARGET),
});

const createBotMatchSchema = z.object({
  botProfile: z.enum(["beginner", "professional", "guru", "random"]).default("random"),
  variant: z.enum(["draw", "block"]).default(DEFAULT_DOMINO_VARIANT),
  targetScore: z.union([z.literal(100), z.literal(150)]).default(DEFAULT_DOMINO_TARGET),
});

const updateConfigSchema = z.object({
  wager: z.number().int().min(100).max(1_000_000).optional(),
  variant: z.enum(["draw", "block"]).optional(),
  targetScore: z.union([z.literal(100), z.literal(150)]).optional(),
});

const actionSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("play"),
    tileId: z.string().min(3).max(10),
    end: z.enum(["left", "right"]).optional(),
  }),
  z.object({ type: z.literal("draw") }),
  z.object({ type: z.literal("pass") }),
]);

export interface SerializedDominoMatch {
  readonly id: string;
  readonly status: string;
  readonly variant: DominoVariant;
  readonly targetScore: DominoTargetScore;
  readonly isBotMatch: boolean;
  readonly botProfile: DominoBotProfile | null;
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
  readonly view: DominoPlayerView | null;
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
  await db.insert(dominoStats).values({ userId }).onConflictDoNothing();
}

async function serializeDominoMatchForViewer(
  db: CasinoDatabase,
  hub: LiveBetHub,
  match: DominoMatchRow,
  viewerUserId: string,
): Promise<SerializedDominoMatch> {
  const playerIds = [match.p1UserId, ...(match.p2UserId ? [match.p2UserId] : [])];
  const [userRows, statRows] = await Promise.all([
    db
      .select({ id: users.id, username: users.username })
      .from(users)
      .where(inArray(users.id, playerIds)),
    db
      .select({ userId: dominoStats.userId, elo: dominoStats.elo })
      .from(dominoStats)
      .where(inArray(dominoStats.userId, playerIds)),
  ]);

  const uMap = new Map(userRows.map((u) => [u.id, u.username]));
  const sMap = new Map(statRows.map((s) => [s.userId, s.elo]));

  const viewerSeat: DominoSeat = viewerUserId === match.p1UserId ? "p1" : "p2";
  const rawState = match.gameState as DominoGameState | null;
  const view = rawState ? buildDominoPlayerView(rawState, viewerSeat) : null;

  const botProfile = (match.botProfile as DominoBotProfile | null) ?? null;
  const botInfo = botProfile ? getDominoBotProfileInfo(botProfile) : null;
  const botElo =
    botProfile === "beginner"
      ? 900
      : botProfile === "guru"
        ? 1850
        : botProfile === "professional"
          ? 1350
          : 1200;

  return {
    id: match.id,
    status: match.status,
    variant: match.variant === "block" ? "block" : "draw",
    targetScore: match.targetScore === 150 ? 150 : 100,
    isBotMatch: match.isBotMatch,
    botProfile,
    wager: match.wager,
    proposedByUserId: match.proposedByUserId,
    p1: {
      userId: match.p1UserId,
      username: uMap.get(match.p1UserId) ?? "Player 1",
      elo: sMap.get(match.p1UserId) ?? 1200,
      online: hub.isOnline(match.p1UserId),
      ready: match.p1Ready,
      rematch: match.p1Rematch,
      score: match.p1Score,
    },
    p2: match.isBotMatch
      ? {
          userId: `bot:${botProfile ?? "professional"}`,
          username: botInfo ? `${botInfo.icon} ${botInfo.defaultName} Bot` : "🤖 Domino Bot",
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
            username: uMap.get(match.p2UserId) ?? "Player 2",
            elo: sMap.get(match.p2UserId) ?? 1200,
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

async function settleCompletedDominoMatch(
  db: CasinoDatabase,
  hub: LiveBetHub,
  match: DominoMatchRow,
  finalState: DominoGameState,
  overrideWinnerSeat?: DominoSeat,
): Promise<{
  updatedMatch: DominoMatchRow;
  p1Balance: number;
  p2Balance: number;
}> {
  const winnerSeat = overrideWinnerSeat ?? finalState.winnerSeat;
  const winReason = overrideWinnerSeat ? "forfeit" : (finalState.winReason ?? "domino");

  if (match.isBotMatch || !match.p2UserId) {
    const winnerUserId = winnerSeat === "p1" ? match.p1UserId : null;
    const [updatedMatch] = await db
      .update(dominoMatches)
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
      .where(eq(dominoMatches.id, match.id))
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
      throw new Error("Player wallet not found during Domino settlement");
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
        type: "DOMINO_WIN",
        amount: pot,
        balanceAfter: newWinBal,
        roundId: match.id,
      });

      if (winnerUserId === match.p1UserId) p1Balance = newWinBal;
      else p2Balance = newWinBal;
    } else {
      p1Balance += match.wager;
      p2Balance += match.wager;
      await tx
        .update(wallets)
        .set({ balance: p1Balance, updatedAt: new Date() })
        .where(eq(wallets.userId, match.p1UserId));
      await tx
        .update(wallets)
        .set({ balance: p2Balance, updatedAt: new Date() })
        .where(eq(wallets.userId, p2UserId));
      await tx.insert(ledgerEntries).values([
        {
          walletId: p1Wallet.id,
          userId: match.p1UserId,
          type: "DOMINO_REFUND",
          amount: match.wager,
          balanceAfter: p1Balance,
          roundId: match.id,
        },
        {
          walletId: p2Wallet.id,
          userId: p2UserId,
          type: "DOMINO_REFUND",
          amount: match.wager,
          balanceAfter: p2Balance,
          roundId: match.id,
        },
      ]);
    }

    await tx
      .insert(dominoStats)
      .values([{ userId: match.p1UserId }, { userId: p2UserId }])
      .onConflictDoNothing();

    const statsRows = await tx
      .select()
      .from(dominoStats)
      .where(inArray(dominoStats.userId, orderedIds));
    const stMap = new Map(statsRows.map((s) => [s.userId, s]));
    const s1 = stMap.get(match.p1UserId)!;
    const s2 = stMap.get(p2UserId)!;

    const p1ScoreVal: 0 | 0.5 | 1 = winnerSeat === "p1" ? 1 : winnerSeat === "p2" ? 0 : 0.5;
    const eloRes = calculateDominoEloUpdate(s1.elo, s2.elo, p1ScoreVal);

    const p1NextStreak = winnerSeat === "p1" ? s1.winStreak + 1 : 0;
    const p2NextStreak = winnerSeat === "p2" ? s2.winStreak + 1 : 0;

    await tx
      .update(dominoStats)
      .set({
        elo: eloRes.newP1Elo,
        wins: s1.wins + (winnerSeat === "p1" ? 1 : 0),
        losses: s1.losses + (winnerSeat === "p2" ? 1 : 0),
        dominosHit: s1.dominosHit + (finalState.dominosWon?.p1 ?? 0),
        winStreak: p1NextStreak,
        bestStreak: Math.max(s1.bestStreak, p1NextStreak),
        netProfit:
          s1.netProfit +
          (winnerSeat === "p1" ? match.wager : winnerSeat === "p2" ? -match.wager : 0),
        totalWagered: s1.totalWagered + match.wager,
        updatedAt: new Date(),
      })
      .where(eq(dominoStats.userId, match.p1UserId));

    await tx
      .update(dominoStats)
      .set({
        elo: eloRes.newP2Elo,
        wins: s2.wins + (winnerSeat === "p2" ? 1 : 0),
        losses: s2.losses + (winnerSeat === "p1" ? 1 : 0),
        dominosHit: s2.dominosHit + (finalState.dominosWon?.p2 ?? 0),
        winStreak: p2NextStreak,
        bestStreak: Math.max(s2.bestStreak, p2NextStreak),
        netProfit:
          s2.netProfit +
          (winnerSeat === "p2" ? match.wager : winnerSeat === "p1" ? -match.wager : 0),
        totalWagered: s2.totalWagered + match.wager,
        updatedAt: new Date(),
      })
      .where(eq(dominoStats.userId, p2UserId));

    const [updatedMatch] = await tx
      .update(dominoMatches)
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
      .where(eq(dominoMatches.id, match.id))
      .returning();

    return { updatedMatch: updatedMatch!, p1Balance, p2Balance };
  });

  hub.sendToUser(match.p1UserId, { type: "wallet:update", balance: settled.p1Balance });
  hub.sendToUser(p2UserId, { type: "wallet:update", balance: settled.p2Balance });

  return settled;
}

export function registerDominoRoutes(
  app: FastifyInstance,
  db: CasinoDatabase,
  hub: LiveBetHub,
): void {
  const pushMatchToBoth = async (match: DominoMatchRow, eventType: string) => {
    if (match.isBotMatch || !match.p2UserId) {
      const p1View = await serializeDominoMatchForViewer(db, hub, match, match.p1UserId);
      hub.sendToUser(match.p1UserId, { type: eventType, match: p1View });
      return { p1View, p2View: p1View };
    }
    const [p1View, p2View] = await Promise.all([
      serializeDominoMatchForViewer(db, hub, match, match.p1UserId),
      serializeDominoMatchForViewer(db, hub, match, match.p2UserId),
    ]);
    hub.sendToUser(match.p1UserId, { type: eventType, match: p1View });
    hub.sendToUser(match.p2UserId, { type: eventType, match: p2View });
    return { p1View, p2View };
  };

  /** GET /api/domino/leaderboard */
  app.get("/api/domino/leaderboard", async (_request, reply) => {
    const rows = await db
      .select({
        userId: dominoStats.userId,
        username: users.username,
        elo: dominoStats.elo,
        wins: dominoStats.wins,
        losses: dominoStats.losses,
        dominosHit: dominoStats.dominosHit,
        winStreak: dominoStats.winStreak,
        bestStreak: dominoStats.bestStreak,
        netProfit: dominoStats.netProfit,
        totalWagered: dominoStats.totalWagered,
      })
      .from(dominoStats)
      .innerJoin(users, eq(dominoStats.userId, users.id))
      .orderBy(desc(dominoStats.elo), desc(dominoStats.wins))
      .limit(50);

    const leaderboard = rows
      .filter((r) => r.wins + r.losses > 0)
      .map((r, idx) => {
        const gamesPlayed = r.wins + r.losses;
        return {
          rank: idx + 1,
          ...r,
          gamesPlayed,
          winRate: gamesPlayed > 0 ? Math.round((r.wins / gamesPlayed) * 100) : 0,
          online: hub.isOnline(r.userId),
        };
      });

    return reply.send({ leaderboard });
  });

  /** GET /api/domino/matches */
  app.get("/api/domino/matches", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const rows = await db
      .select()
      .from(dominoMatches)
      .where(or(eq(dominoMatches.p1UserId, user.id), eq(dominoMatches.p2UserId, user.id)))
      .orderBy(desc(dominoMatches.updatedAt))
      .limit(30);

    const matches = await Promise.all(
      rows.map((m) => serializeDominoMatchForViewer(db, hub, m, user.id)),
    );
    return reply.send({ matches });
  });

  /** GET /api/domino/matches/:id */
  app.get("/api/domino/matches/:id", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const { id } = request.params as { id: string };
    const [match] = await db.select().from(dominoMatches).where(eq(dominoMatches.id, id)).limit(1);
    if (!match || (match.p1UserId !== user.id && match.p2UserId !== user.id)) {
      return reply.code(404).send({ error: "Domino match not found" });
    }
    const serialized = await serializeDominoMatchForViewer(db, hub, match, user.id);
    return reply.send({ match: serialized });
  });

  /** POST /api/domino/matches/bot — Instant Free ($0) 1v1 Dominoes vs Beginner / Professional / Guru NPC */
  app.post("/api/domino/matches/bot", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const parsed = createBotMatchSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid bot match configuration" });
    }

    const chosenProfile: DominoBotProfile =
      parsed.data.botProfile === "random"
        ? pickRandomDominoBotProfile(secureRandomFloat)
        : parsed.data.botProfile;

    await ensureStatsRow(db, user.id);

    let initialState = createInitialDominoState(
      parsed.data.variant,
      parsed.data.targetScore,
      secureRandomFloat,
    );
    initialState = runPendingDominoBotTurns(initialState, chosenProfile, secureRandomFloat);

    const [created] = await db
      .insert(dominoMatches)
      .values({
        p1UserId: user.id,
        p2UserId: null,
        isBotMatch: true,
        botProfile: chosenProfile,
        status: "playing",
        variant: parsed.data.variant,
        targetScore: parsed.data.targetScore,
        wager: 0,
        proposedByUserId: user.id,
        p1Ready: true,
        p2Ready: true,
        gameState: initialState,
      })
      .returning();

    const views = await pushMatchToBoth(created!, "domino:update");
    return reply.code(201).send({ match: views.p1View });
  });

  /** POST /api/domino/matches — Challenge a friend to 1v1 Dominoes ($50 default) */
  app.post("/api/domino/matches", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const parsed = createMatchSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid Domino challenge payload" });
    }

    const { friendUserId, wager, variant, targetScore } = parsed.data;
    if (friendUserId === user.id) {
      return reply.code(400).send({ error: "You cannot challenge yourself" });
    }

    const friendsOk = await areFriends(db, user.id, friendUserId);
    if (!friendsOk) {
      return reply.code(403).send({ error: "You must be friends before challenging to Dominoes" });
    }

    await Promise.all([ensureStatsRow(db, user.id), ensureStatsRow(db, friendUserId)]);

    const [created] = await db
      .insert(dominoMatches)
      .values({
        p1UserId: user.id,
        p2UserId: friendUserId,
        isBotMatch: false,
        status: "pending_invite",
        variant,
        targetScore,
        wager,
        proposedByUserId: user.id,
      })
      .returning();

    const views = await pushMatchToBoth(created!, "domino:invite");
    return reply.code(201).send({ match: views.p1View });
  });

  /** POST /api/domino/matches/:id/accept */
  app.post("/api/domino/matches/:id/accept", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const { id } = request.params as { id: string };
    const [match] = await db.select().from(dominoMatches).where(eq(dominoMatches.id, id)).limit(1);
    if (!match || match.p2UserId !== user.id) {
      return reply.code(404).send({ error: "Domino invite not found" });
    }
    if (match.status !== "pending_invite") {
      return reply.code(400).send({ error: "Invite is no longer pending" });
    }

    const [updated] = await db
      .update(dominoMatches)
      .set({ status: "negotiating", updatedAt: new Date() })
      .where(eq(dominoMatches.id, match.id))
      .returning();

    const views = await pushMatchToBoth(updated!, "domino:update");
    return reply.send({ match: views.p2View });
  });

  /** POST /api/domino/matches/:id/decline */
  app.post("/api/domino/matches/:id/decline", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const { id } = request.params as { id: string };
    const [match] = await db.select().from(dominoMatches).where(eq(dominoMatches.id, id)).limit(1);
    if (!match || (match.p1UserId !== user.id && match.p2UserId !== user.id)) {
      return reply.code(404).send({ error: "Domino invite not found" });
    }
    if (match.status !== "pending_invite" && match.status !== "negotiating") {
      return reply.code(400).send({ error: "Cannot decline an active or finished match" });
    }

    const [updated] = await db
      .update(dominoMatches)
      .set({ status: "declined", updatedAt: new Date() })
      .where(eq(dominoMatches.id, match.id))
      .returning();

    const views = await pushMatchToBoth(updated!, "domino:update");
    return reply.send({ match: user.id === match.p1UserId ? views.p1View : views.p2View });
  });

  /** POST /api/domino/matches/:id/stake — negotiate stake, variant (draw/block) & target (100/150) */
  app.post("/api/domino/matches/:id/stake", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const parsed = updateConfigSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid stake or rules update" });
    }

    const { id } = request.params as { id: string };
    const [match] = await db.select().from(dominoMatches).where(eq(dominoMatches.id, id)).limit(1);
    if (!match || (match.p1UserId !== user.id && match.p2UserId !== user.id)) {
      return reply.code(404).send({ error: "Domino match not found" });
    }
    if (match.status !== "negotiating") {
      return reply.code(400).send({ error: "Can only adjust rules while negotiating" });
    }

    const [updated] = await db
      .update(dominoMatches)
      .set({
        wager: parsed.data.wager ?? match.wager,
        variant: parsed.data.variant ?? match.variant,
        targetScore: parsed.data.targetScore ?? match.targetScore,
        proposedByUserId: user.id,
        p1Ready: false,
        p2Ready: false,
        updatedAt: new Date(),
      })
      .where(eq(dominoMatches.id, match.id))
      .returning();

    const views = await pushMatchToBoth(updated!, "domino:update");
    return reply.send({ match: user.id === match.p1UserId ? views.p1View : views.p2View });
  });

  /** POST /api/domino/matches/:id/ready — lock stakes atomically & deal Round #1 */
  app.post("/api/domino/matches/:id/ready", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const { id } = request.params as { id: string };
    const result = await db.transaction(async (tx) => {
      const [match] = await tx
        .select()
        .from(dominoMatches)
        .where(eq(dominoMatches.id, id))
        .for("update");
      if (!match || (match.p1UserId !== user.id && match.p2UserId !== user.id) || !match.p2UserId) {
        return { error: "Domino match not found", status: 404 as const };
      }
      if (match.status !== "negotiating") {
        return { error: "Match is not in negotiation phase", status: 400 as const };
      }

      const isP1 = user.id === match.p1UserId;
      const nextP1Ready = isP1 ? true : match.p1Ready;
      const nextP2Ready = isP1 ? match.p2Ready : true;

      if (!nextP1Ready || !nextP2Ready) {
        const [partial] = await tx
          .update(dominoMatches)
          .set({ p1Ready: nextP1Ready, p2Ready: nextP2Ready, updatedAt: new Date() })
          .where(eq(dominoMatches.id, match.id))
          .returning();
        return { match: partial!, started: false };
      }

      const p2Id = match.p2UserId;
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
      if (p1W.balance < match.wager || p2W.balance < match.wager) {
        return {
          error: "One of the players has insufficient balance for the agreed stake",
          status: 400 as const,
        };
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
          type: "DOMINO_STAKE",
          amount: -match.wager,
          balanceAfter: newP1Bal,
          roundId: match.id,
        },
        {
          walletId: p2W.id,
          userId: p2Id,
          type: "DOMINO_STAKE",
          amount: -match.wager,
          balanceAfter: newP2Bal,
          roundId: match.id,
        },
      ]);

      const variant: DominoVariant = match.variant === "block" ? "block" : "draw";
      const targetScore: DominoTargetScore = match.targetScore === 150 ? 150 : 100;
      const initial = createInitialDominoState(variant, targetScore, secureRandomFloat);

      const [started] = await tx
        .update(dominoMatches)
        .set({
          status: "playing",
          p1Ready: true,
          p2Ready: true,
          gameState: initial,
          winnerUserId: null,
          winReason: null,
          updatedAt: new Date(),
        })
        .where(eq(dominoMatches.id, match.id))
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

    const views = await pushMatchToBoth(result.match, "domino:update");
    return reply.send({
      match: user.id === result.match.p1UserId ? views.p1View : views.p2View,
    });
  });

  /** POST /api/domino/matches/:id/action — play, draw, pass */
  app.post("/api/domino/matches/:id/action", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const parsed = actionSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid Domino action" });
    }

    const { id } = request.params as { id: string };
    const [match] = await db.select().from(dominoMatches).where(eq(dominoMatches.id, id)).limit(1);
    if (!match || (match.p1UserId !== user.id && match.p2UserId !== user.id)) {
      return reply.code(404).send({ error: "Domino match not found" });
    }
    if (match.status !== "playing" || !match.gameState) {
      return reply.code(400).send({ error: "Match is not currently live" });
    }

    const seat: DominoSeat = user.id === match.p1UserId ? "p1" : "p2";
    const currentState = match.gameState as DominoGameState;

    let nextState: DominoGameState;
    try {
      nextState = applyDominoAction(
        currentState,
        seat,
        parsed.data as DominoAction,
        secureRandomFloat,
      );
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : "Illegal move",
      });
    }

    if (match.isBotMatch && nextState.phase !== "finished") {
      const botProfile = (match.botProfile as DominoBotProfile) ?? "professional";
      nextState = runPendingDominoBotTurns(nextState, botProfile, secureRandomFloat);
    }

    if (nextState.phase === "finished") {
      const settled = await settleCompletedDominoMatch(db, hub, match, nextState);
      const views = await pushMatchToBoth(settled.updatedMatch, "domino:update");
      return reply.send({ match: seat === "p1" ? views.p1View : views.p2View });
    }

    const [updated] = await db
      .update(dominoMatches)
      .set({ gameState: nextState, updatedAt: new Date() })
      .where(eq(dominoMatches.id, match.id))
      .returning();

    const views = await pushMatchToBoth(updated!, "domino:update");
    return reply.send({ match: seat === "p1" ? views.p1View : views.p2View });
  });

  /** POST /api/domino/matches/:id/forfeit */
  app.post("/api/domino/matches/:id/forfeit", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const { id } = request.params as { id: string };
    const [match] = await db.select().from(dominoMatches).where(eq(dominoMatches.id, id)).limit(1);
    if (!match || (match.p1UserId !== user.id && match.p2UserId !== user.id)) {
      return reply.code(404).send({ error: "Domino match not found" });
    }
    if (match.status !== "playing" || !match.gameState) {
      return reply.code(400).send({ error: "No live game to forfeit" });
    }

    const winnerSeat: DominoSeat = user.id === match.p1UserId ? "p2" : "p1";
    const finalState: DominoGameState = {
      ...(match.gameState as DominoGameState),
      phase: "finished",
      winnerSeat,
      winReason: "forfeit",
      lastEvent: "Player resigned the match.",
    };

    const settled = await settleCompletedDominoMatch(db, hub, match, finalState, winnerSeat);
    const views = await pushMatchToBoth(settled.updatedMatch, "domino:update");
    return reply.send({ match: user.id === match.p1UserId ? views.p1View : views.p2View });
  });

  /** POST /api/domino/matches/:id/rematch */
  app.post("/api/domino/matches/:id/rematch", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const { id } = request.params as { id: string };
    const [match] = await db.select().from(dominoMatches).where(eq(dominoMatches.id, id)).limit(1);
    if (!match || (match.p1UserId !== user.id && match.p2UserId !== user.id)) {
      return reply.code(404).send({ error: "Domino match not found" });
    }
    if (match.status !== "game_over") {
      return reply.code(400).send({ error: "Rematch is only available after a match finishes" });
    }

    if (match.isBotMatch) {
      const variant: DominoVariant = match.variant === "block" ? "block" : "draw";
      const targetScore: DominoTargetScore = match.targetScore === 150 ? 150 : 100;
      const botProfile = (match.botProfile as DominoBotProfile) ?? "professional";
      const nextState = runPendingDominoBotTurns(
        createInitialDominoState(variant, targetScore, secureRandomFloat),
        botProfile,
        secureRandomFloat,
      );
      const [restarted] = await db
        .update(dominoMatches)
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
        .where(eq(dominoMatches.id, match.id))
        .returning();
      const views = await pushMatchToBoth(restarted!, "domino:update");
      return reply.send({ match: views.p1View });
    }

    const isP1 = user.id === match.p1UserId;
    const nextP1Rematch = isP1 ? true : match.p1Rematch;
    const nextP2Rematch = isP1 ? match.p2Rematch : true;
    const bothAgreed = nextP1Rematch && nextP2Rematch;

    const [updated] = await db
      .update(dominoMatches)
      .set({
        status: bothAgreed ? "negotiating" : "game_over",
        p1Rematch: bothAgreed ? false : nextP1Rematch,
        p2Rematch: bothAgreed ? false : nextP2Rematch,
        p1Ready: false,
        p2Ready: false,
        updatedAt: new Date(),
      })
      .where(eq(dominoMatches.id, match.id))
      .returning();

    const views = await pushMatchToBoth(updated!, "domino:update");
    return reply.send({ match: isP1 ? views.p1View : views.p2View });
  });

  /** POST /api/domino/matches/:id/finish */
  app.post("/api/domino/matches/:id/finish", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const { id } = request.params as { id: string };
    const [match] = await db.select().from(dominoMatches).where(eq(dominoMatches.id, id)).limit(1);
    if (!match || (match.p1UserId !== user.id && match.p2UserId !== user.id)) {
      return reply.code(404).send({ error: "Domino match not found" });
    }
    if (match.status === "playing") {
      return reply.code(400).send({ error: "Resign or finish the active game before closing" });
    }

    const [updated] = await db
      .update(dominoMatches)
      .set({ status: "finished", finishedAt: new Date(), updatedAt: new Date() })
      .where(eq(dominoMatches.id, match.id))
      .returning();

    const views = await pushMatchToBoth(updated!, "domino:update");
    return reply.send({ match: user.id === match.p1UserId ? views.p1View : views.p2View });
  });
}
