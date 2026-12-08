import crypto from "node:crypto";
import {
  type CasinoDatabase,
  type DurakMatchRow,
  and,
  desc,
  durakMatches,
  durakStats,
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
  DEFAULT_DURAK_WAGER,
  type DurakAction,
  type DurakBotProfile,
  type DurakGameState,
  type DurakPlayerView,
  type DurakSeat,
  type DurakVariant,
  applyDurakAction,
  buildDurakPlayerView,
  calculateDurakEloUpdate,
  chooseDurakBotAction,
  createInitialDurakState,
  getDurakBotProfileInfo,
  isDurakSeatTurnToAct,
  pickRandomDurakBotProfile,
} from "@casino/game-durak/logic";
import { DURAK_MANIFEST } from "@casino/game-durak/manifest";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { resolveAuthenticatedUser } from "../security.js";
import type { LiveBetHub } from "../ws.js";

async function requireAuth(request: FastifyRequest, reply: FastifyReply, db: CasinoDatabase) {
  const user = await resolveAuthenticatedUser(db, request);
  if (!user) {
    reply.code(401).send({ error: "Authentication required" });
    return null;
  }
  return user;
}

const createChallengeSchema = z.object({
  friendUserId: z.string().uuid(),
  wager: z.number().int().min(DURAK_MANIFEST.minBet).max(DURAK_MANIFEST.maxBet).optional(),
  variant: z.enum(["podkidnoy", "perevodnoy"]).optional(),
});

const durakBotProfileSchema = z.enum(["random", "beginner", "professional", "guru"]);

const createBotMatchSchema = z.object({
  botProfile: durakBotProfileSchema.optional(),
  variant: z.enum(["podkidnoy", "perevodnoy"]).optional(),
});

function resolveDurakBotProfile(input?: z.infer<typeof durakBotProfileSchema>): DurakBotProfile {
  if (!input || input === "random") {
    return pickRandomDurakBotProfile(secureRandomFloat);
  }
  return input;
}

function runPendingDurakBotTurns(
  initialState: DurakGameState,
  profile: DurakBotProfile,
): DurakGameState {
  let state = initialState;
  let guard = 0;
  while (state.phase !== "finished" && isDurakSeatTurnToAct(state, "p2") && guard < 40) {
    const action = chooseDurakBotAction(state, "p2", profile, secureRandomFloat);
    if (!action) break;
    state = applyDurakAction(state, "p2", action);
    guard += 1;
  }
  return state;
}

const updateConfigSchema = z.object({
  wager: z.number().int().min(DURAK_MANIFEST.minBet).max(DURAK_MANIFEST.maxBet).optional(),
  variant: z.enum(["podkidnoy", "perevodnoy"]).optional(),
});

const actionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("attack"), cardId: z.string().min(2).max(32) }),
  z.object({
    type: z.literal("defend"),
    cardId: z.string().min(2).max(32),
    attackIndex: z.number().int().min(0).max(5),
  }),
  z.object({ type: z.literal("transfer"), cardId: z.string().min(2).max(32) }),
  z.object({ type: z.literal("pass") }),
  z.object({ type: z.literal("take") }),
]);

function secureRandomFloat(): number {
  return crypto.randomInt(0, 1_000_000) / 1_000_000;
}

export interface SerializedDurakMatch {
  id: string;
  status: string;
  variant: DurakVariant;
  isBotMatch: boolean;
  botProfile: DurakBotProfile | null;
  wager: number;
  proposedByUserId: string;
  p1: {
    userId: string;
    username: string;
    elo: number;
    online: boolean;
    ready: boolean;
    rematch: boolean;
    score: number;
  };
  p2: {
    userId: string;
    username: string;
    elo: number;
    online: boolean;
    ready: boolean;
    rematch: boolean;
    score: number;
  };
  draws: number;
  gamesPlayed: number;
  view: DurakPlayerView | null;
  winnerUserId: string | null;
  winReason: string | null;
  createdAt: string;
  updatedAt: string;
  finishedAt: string | null;
}

async function ensureStatsRow(db: CasinoDatabase, userId: string): Promise<void> {
  await db.insert(durakStats).values({ userId }).onConflictDoNothing();
}

async function serializeDurakMatchForViewer(
  db: CasinoDatabase,
  hub: LiveBetHub,
  match: DurakMatchRow,
  viewerUserId: string,
): Promise<SerializedDurakMatch> {
  const playerIds = [match.p1UserId, ...(match.p2UserId ? [match.p2UserId] : [])];
  const [userRows, statsRows] = await Promise.all([
    db
      .select({ id: users.id, username: users.username })
      .from(users)
      .where(inArray(users.id, playerIds)),
    db.select().from(durakStats).where(inArray(durakStats.userId, playerIds)),
  ]);

  const userMap = new Map(userRows.map((u) => [u.id, u.username]));
  const statsMap = new Map(statsRows.map((s) => [s.userId, s.elo]));

  const viewerSeat: DurakSeat = viewerUserId === match.p1UserId ? "p1" : "p2";
  const rawState = (match.gameState as DurakGameState | null) ?? null;
  const view = rawState ? buildDurakPlayerView(rawState, viewerSeat) : null;
  const botProfile = (match.botProfile as DurakBotProfile | null) ?? null;
  const botInfo = botProfile ? getDurakBotProfileInfo(botProfile) : null;
  const botElo = botProfile === "guru" ? 1850 : botProfile === "professional" ? 1450 : 950;

  return {
    id: match.id,
    status: match.status,
    variant: match.variant === "perevodnoy" ? "perevodnoy" : "podkidnoy",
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
          username: botInfo ? `${botInfo.icon} ${botInfo.defaultName} Bot` : "🤖 Durak Bot",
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
    draws: match.draws,
    gamesPlayed: match.gamesPlayed,
    view,
    winnerUserId: match.winnerUserId ?? null,
    winReason: match.winReason ?? null,
    createdAt: match.createdAt.toISOString(),
    updatedAt: match.updatedAt.toISOString(),
    finishedAt: match.finishedAt ? match.finishedAt.toISOString() : null,
  };
}

/**
 * Settles a completed Durak game (Win, Forfeit, or Draw) atomically:
 * - Win/Forfeit: Winner receives 2 * wager (0% rake)
 * - Draw: Both players are refunded 1 * wager
 * - Updates durak_stats ELO, streaks, wins/losses/draws, netProfit
 */
async function settleCompletedDurakGame(
  db: CasinoDatabase,
  hub: LiveBetHub,
  match: DurakMatchRow,
  finalState: DurakGameState,
  overrideWinnerSeat?: DurakSeat,
): Promise<{
  updatedMatch: DurakMatchRow;
  p1Balance: number;
  p2Balance: number;
}> {
  const isDraw = overrideWinnerSeat ? false : finalState.isDraw;
  const winnerSeat = overrideWinnerSeat ?? finalState.winnerSeat;
  const winReason = overrideWinnerSeat ? "forfeit" : (finalState.winReason ?? "emptied");

  // Free $0 NPC practice match: record game outcome & series score with zero wallet/ELO farming!
  if (match.isBotMatch || !match.p2UserId) {
    const winnerUserId = !isDraw && winnerSeat === "p1" ? match.p1UserId : null;
    const [updatedMatch] = await db
      .update(durakMatches)
      .set({
        status: "game_over",
        gameState: finalState,
        winnerUserId,
        winReason,
        p1Score: match.p1Score + (!isDraw && winnerSeat === "p1" ? 1 : 0),
        p2Score: match.p2Score + (!isDraw && winnerSeat === "p2" ? 1 : 0),
        draws: match.draws + (isDraw ? 1 : 0),
        gamesPlayed: match.gamesPlayed + 1,
        p1Ready: false,
        p2Ready: true,
        p1Rematch: false,
        p2Rematch: true,
        updatedAt: new Date(),
      })
      .where(eq(durakMatches.id, match.id))
      .returning();
    return { updatedMatch: updatedMatch!, p1Balance: 0, p2Balance: 0 };
  }

  const p2UserId = match.p2UserId;
  const winnerUserId =
    !isDraw && winnerSeat ? (winnerSeat === "p1" ? match.p1UserId : p2UserId) : null;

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
      throw new Error("Player wallet not found during settlement");
    }

    let p1Balance = p1Wallet.balance;
    let p2Balance = p2Wallet.balance;

    if (isDraw) {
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
          type: "DURAK_DRAW_REFUND",
          amount: match.wager,
          balanceAfter: p1Balance,
          roundId: match.id,
        },
        {
          walletId: p2Wallet.id,
          userId: p2UserId,
          type: "DURAK_DRAW_REFUND",
          amount: match.wager,
          balanceAfter: p2Balance,
          roundId: match.id,
        },
      ]);
    } else if (winnerUserId) {
      const winnerWallet = walletMap.get(winnerUserId)!;
      const newWinnerBal = winnerWallet.balance + pot;
      await tx
        .update(wallets)
        .set({ balance: newWinnerBal, updatedAt: new Date() })
        .where(eq(wallets.userId, winnerUserId));

      await tx.insert(ledgerEntries).values({
        walletId: winnerWallet.id,
        userId: winnerUserId,
        type: "DURAK_WIN",
        amount: pot,
        balanceAfter: newWinnerBal,
        roundId: match.id,
      });

      if (winnerUserId === match.p1UserId) {
        p1Balance = newWinnerBal;
      } else {
        p2Balance = newWinnerBal;
      }
    }

    // Ensure stats rows exist and compute ELO
    await tx
      .insert(durakStats)
      .values([{ userId: match.p1UserId }, { userId: p2UserId }])
      .onConflictDoNothing();

    const statsRows = await tx
      .select()
      .from(durakStats)
      .where(inArray(durakStats.userId, orderedIds))
      .for("update");
    const statsMap = new Map(statsRows.map((s) => [s.userId, s]));
    const p1Stat = statsMap.get(match.p1UserId)!;
    const p2Stat = statsMap.get(p2UserId)!;

    const p1ScoreVal: 0 | 0.5 | 1 = isDraw ? 0.5 : winnerSeat === "p1" ? 1 : 0;
    const eloRes = calculateDurakEloUpdate(p1Stat.elo, p2Stat.elo, p1ScoreVal);

    if (isDraw) {
      await tx
        .update(durakStats)
        .set({
          elo: eloRes.newP1Elo,
          draws: p1Stat.draws + 1,
          totalWagered: p1Stat.totalWagered + match.wager,
          updatedAt: new Date(),
        })
        .where(eq(durakStats.userId, match.p1UserId));
      await tx
        .update(durakStats)
        .set({
          elo: eloRes.newP2Elo,
          draws: p2Stat.draws + 1,
          totalWagered: p2Stat.totalWagered + match.wager,
          updatedAt: new Date(),
        })
        .where(eq(durakStats.userId, p2UserId));
    } else if (winnerSeat === "p1") {
      const nextStreak = p1Stat.winStreak + 1;
      await tx
        .update(durakStats)
        .set({
          elo: eloRes.newP1Elo,
          wins: p1Stat.wins + 1,
          winStreak: nextStreak,
          bestStreak: Math.max(p1Stat.bestStreak, nextStreak),
          netProfit: p1Stat.netProfit + match.wager,
          totalWagered: p1Stat.totalWagered + match.wager,
          updatedAt: new Date(),
        })
        .where(eq(durakStats.userId, match.p1UserId));
      await tx
        .update(durakStats)
        .set({
          elo: eloRes.newP2Elo,
          losses: p2Stat.losses + 1,
          winStreak: 0,
          netProfit: p2Stat.netProfit - match.wager,
          totalWagered: p2Stat.totalWagered + match.wager,
          updatedAt: new Date(),
        })
        .where(eq(durakStats.userId, p2UserId));
    } else {
      const nextStreak = p2Stat.winStreak + 1;
      await tx
        .update(durakStats)
        .set({
          elo: eloRes.newP2Elo,
          wins: p2Stat.wins + 1,
          winStreak: nextStreak,
          bestStreak: Math.max(p2Stat.bestStreak, nextStreak),
          netProfit: p2Stat.netProfit + match.wager,
          totalWagered: p2Stat.totalWagered + match.wager,
          updatedAt: new Date(),
        })
        .where(eq(durakStats.userId, p2UserId));
      await tx
        .update(durakStats)
        .set({
          elo: eloRes.newP1Elo,
          losses: p1Stat.losses + 1,
          winStreak: 0,
          netProfit: p1Stat.netProfit - match.wager,
          totalWagered: p1Stat.totalWagered + match.wager,
          updatedAt: new Date(),
        })
        .where(eq(durakStats.userId, match.p1UserId));
    }

    const [updatedMatch] = await tx
      .update(durakMatches)
      .set({
        status: "game_over",
        gameState: finalState,
        winnerUserId,
        winReason,
        p1Score: match.p1Score + (!isDraw && winnerSeat === "p1" ? 1 : 0),
        p2Score: match.p2Score + (!isDraw && winnerSeat === "p2" ? 1 : 0),
        draws: match.draws + (isDraw ? 1 : 0),
        gamesPlayed: match.gamesPlayed + 1,
        p1Ready: false,
        p2Ready: false,
        p1Rematch: false,
        p2Rematch: false,
        updatedAt: new Date(),
      })
      .where(eq(durakMatches.id, match.id))
      .returning();

    return { updatedMatch: updatedMatch!, p1Balance, p2Balance };
  });

  // Broadcast live wallet balances
  hub.sendToUser(match.p1UserId, { type: "wallet:update", balance: settled.p1Balance });
  hub.sendToUser(p2UserId, { type: "wallet:update", balance: settled.p2Balance });

  // Publish win to global live casino feed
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
        gameSlug: "durak",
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

export function registerDurakRoutes(
  app: FastifyInstance,
  db: CasinoDatabase,
  hub: LiveBetHub,
): void {
  async function pushMatchToBoth(match: DurakMatchRow, eventType = "durak:update") {
    const p1View = await serializeDurakMatchForViewer(db, hub, match, match.p1UserId);
    hub.sendToUser(match.p1UserId, { type: eventType, match: p1View });
    let p2View: SerializedDurakMatch = p1View;
    if (match.p2UserId) {
      p2View = await serializeDurakMatchForViewer(db, hub, match, match.p2UserId);
      hub.sendToUser(match.p2UserId, { type: eventType, match: p2View });
    }
    return { p1View, p2View };
  }

  /** GET /api/durak/leaderboard — public ELO leaderboard */
  app.get("/api/durak/leaderboard", async (_request, reply) => {
    const rows = await db
      .select({
        userId: durakStats.userId,
        username: users.username,
        elo: durakStats.elo,
        wins: durakStats.wins,
        losses: durakStats.losses,
        draws: durakStats.draws,
        winStreak: durakStats.winStreak,
        bestStreak: durakStats.bestStreak,
        netProfit: durakStats.netProfit,
        totalWagered: durakStats.totalWagered,
      })
      .from(durakStats)
      .innerJoin(users, eq(durakStats.userId, users.id))
      .where(sql`(${durakStats.wins} + ${durakStats.losses} + ${durakStats.draws}) > 0`)
      .orderBy(
        desc(durakStats.elo),
        desc(durakStats.wins),
        desc(durakStats.netProfit),
        desc(durakStats.updatedAt),
      )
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

  /** GET /api/durak/matches — list current user's active, invited & recent matches */
  app.get("/api/durak/matches", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const rows = await db
      .select()
      .from(durakMatches)
      .where(or(eq(durakMatches.p1UserId, user.id), eq(durakMatches.p2UserId, user.id)))
      .orderBy(desc(durakMatches.updatedAt))
      .limit(30);

    const serialized = await Promise.all(
      rows.map((m) => serializeDurakMatchForViewer(db, hub, m, user.id)),
    );

    return reply.send({ matches: serialized });
  });

  /** GET /api/durak/matches/:id — fetch sanitized match state for viewer */
  app.get("/api/durak/matches/:id", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const { id } = request.params as { id: string };
    const [match] = await db.select().from(durakMatches).where(eq(durakMatches.id, id)).limit(1);
    if (!match || (match.p1UserId !== user.id && match.p2UserId !== user.id)) {
      return reply.code(404).send({ error: "Durak match not found" });
    }

    return reply.send({
      match: await serializeDurakMatchForViewer(db, hub, match, user.id),
    });
  });

  /** POST /api/durak/matches/bot — start an instant $0 free practice Durak match vs NPC Bot */
  app.post("/api/durak/matches/bot", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const parsed = createBotMatchSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid bot match options" });
    }

    const variant: DurakVariant = parsed.data.variant ?? "podkidnoy";
    const resolvedProfile = resolveDurakBotProfile(parsed.data.botProfile);
    const initialState = createInitialDurakState(variant, secureRandomFloat, "p1");
    const liveState = runPendingDurakBotTurns(initialState, resolvedProfile);

    await ensureStatsRow(db, user.id);

    const [created] = await db
      .insert(durakMatches)
      .values({
        p1UserId: user.id,
        p2UserId: null,
        isBotMatch: true,
        botProfile: resolvedProfile,
        status: "playing",
        variant,
        wager: 0,
        proposedByUserId: user.id,
        p1Ready: true,
        p2Ready: true,
        p2Rematch: true,
        gameState: liveState,
      })
      .returning();

    const views = await pushMatchToBoth(created!, "durak:update");
    return reply.code(201).send({ match: views.p1View });
  });

  /** POST /api/durak/matches — challenge an accepted friend (default $50, Podkidnoy) */
  app.post("/api/durak/matches", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const parsed = createChallengeSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid challenge parameters" });
    }

    const { friendUserId } = parsed.data;
    const wager = parsed.data.wager ?? DEFAULT_DURAK_WAGER;
    const variant = parsed.data.variant ?? "podkidnoy";

    if (friendUserId === user.id) {
      return reply.code(400).send({ error: "You cannot challenge yourself" });
    }

    // Verify accepted friendship first!
    const [friendship] = await db
      .select()
      .from(friendships)
      .where(
        and(
          eq(friendships.status, "accepted"),
          or(
            and(eq(friendships.requesterId, user.id), eq(friendships.addresseeId, friendUserId)),
            and(eq(friendships.requesterId, friendUserId), eq(friendships.addresseeId, user.id)),
          ),
        ),
      )
      .limit(1);

    if (!friendship) {
      return reply.code(403).send({
        error: "You must be friends first before challenging this player to Durak",
      });
    }

    // Check if an active match already exists between these two players
    const [existing] = await db
      .select()
      .from(durakMatches)
      .where(
        and(
          inArray(durakMatches.status, ["pending_invite", "negotiating", "playing", "game_over"]),
          or(
            and(eq(durakMatches.p1UserId, user.id), eq(durakMatches.p2UserId, friendUserId)),
            and(eq(durakMatches.p1UserId, friendUserId), eq(durakMatches.p2UserId, user.id)),
          ),
        ),
      )
      .limit(1);

    if (existing) {
      return reply.send({
        match: await serializeDurakMatchForViewer(db, hub, existing, user.id),
        reused: true,
      });
    }

    await Promise.all([ensureStatsRow(db, user.id), ensureStatsRow(db, friendUserId)]);

    const [created] = await db
      .insert(durakMatches)
      .values({
        p1UserId: user.id,
        p2UserId: friendUserId,
        status: "pending_invite",
        variant,
        wager,
        proposedByUserId: user.id,
      })
      .returning();

    const views = await pushMatchToBoth(created!, "durak:invite");
    return reply.code(201).send({ match: views.p1View });
  });

  /** POST /api/durak/matches/:id/accept — invited friend joins the match room */
  app.post("/api/durak/matches/:id/accept", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const { id } = request.params as { id: string };
    const [match] = await db.select().from(durakMatches).where(eq(durakMatches.id, id)).limit(1);
    if (!match || match.p2UserId !== user.id) {
      return reply.code(404).send({ error: "Durak invite not found" });
    }
    if (match.status !== "pending_invite") {
      return reply.send({
        match: await serializeDurakMatchForViewer(db, hub, match, user.id),
      });
    }

    const [updated] = await db
      .update(durakMatches)
      .set({
        status: "negotiating",
        p1Ready: false,
        p2Ready: false,
        updatedAt: new Date(),
      })
      .where(eq(durakMatches.id, match.id))
      .returning();

    const views = await pushMatchToBoth(updated!, "durak:update");
    return reply.send({ match: views.p2View });
  });

  /** POST /api/durak/matches/:id/decline — decline or cancel pending invite */
  app.post("/api/durak/matches/:id/decline", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const { id } = request.params as { id: string };
    const [match] = await db.select().from(durakMatches).where(eq(durakMatches.id, id)).limit(1);
    if (!match || (match.p1UserId !== user.id && match.p2UserId !== user.id)) {
      return reply.code(404).send({ error: "Durak match not found" });
    }
    if (match.status !== "pending_invite" && match.status !== "negotiating") {
      return reply.code(400).send({ error: "Match can no longer be declined" });
    }

    const nextStatus = match.p1UserId === user.id ? "cancelled" : "declined";
    const [updated] = await db
      .update(durakMatches)
      .set({ status: nextStatus, finishedAt: new Date(), updatedAt: new Date() })
      .where(eq(durakMatches.id, match.id))
      .returning();

    const views = await pushMatchToBoth(updated!, "durak:update");
    return reply.send({
      match: user.id === match.p1UserId ? views.p1View : views.p2View,
    });
  });

  /** POST /api/durak/matches/:id/stake — propose new stake and/or variant (resets ready flags) */
  app.post("/api/durak/matches/:id/stake", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const parsed = updateConfigSchema.safeParse(request.body);
    if (!parsed.success || (parsed.data.wager === undefined && parsed.data.variant === undefined)) {
      return reply.code(400).send({ error: "Provide a valid stake or variant" });
    }

    const { id } = request.params as { id: string };
    const [match] = await db.select().from(durakMatches).where(eq(durakMatches.id, id)).limit(1);
    if (!match || (match.p1UserId !== user.id && match.p2UserId !== user.id)) {
      return reply.code(404).send({ error: "Durak match not found" });
    }
    if (match.status !== "negotiating") {
      return reply.code(400).send({ error: "Stake and rules can only be changed before starting" });
    }

    const [updated] = await db
      .update(durakMatches)
      .set({
        wager: parsed.data.wager ?? match.wager,
        variant: parsed.data.variant ?? match.variant,
        proposedByUserId: user.id,
        p1Ready: false,
        p2Ready: false,
        updatedAt: new Date(),
      })
      .where(eq(durakMatches.id, match.id))
      .returning();

    const views = await pushMatchToBoth(updated!, "durak:update");
    return reply.send({
      match: user.id === match.p1UserId ? views.p1View : views.p2View,
    });
  });

  /** POST /api/durak/matches/:id/ready — agree on stake/variant; when both ready, escrow & deal! */
  app.post("/api/durak/matches/:id/ready", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const { id } = request.params as { id: string };
    const orderedResult = await db.transaction(async (tx) => {
      const [match] = await tx
        .select()
        .from(durakMatches)
        .where(eq(durakMatches.id, id))
        .for("update");

      if (!match || (match.p1UserId !== user.id && match.p2UserId !== user.id)) {
        return { error: "Durak match not found", status: 404 as const };
      }
      if (match.status !== "negotiating") {
        return { error: "Match is not in stake negotiation", status: 400 as const };
      }

      const isP1 = user.id === match.p1UserId;
      const nextP1Ready = isP1 ? true : match.p1Ready;
      const nextP2Ready = !isP1 ? true : match.p2Ready;

      // Check caller's balance right away
      const [callerWallet] = await tx
        .select()
        .from(wallets)
        .where(eq(wallets.userId, user.id))
        .limit(1);
      if (!callerWallet || callerWallet.balance < match.wager) {
        return {
          error: "Insufficient balance for this stake — claim +$1K credits or lower the stake",
          status: 400 as const,
        };
      }

      if (!(nextP1Ready && nextP2Ready)) {
        const [updated] = await tx
          .update(durakMatches)
          .set({
            p1Ready: nextP1Ready,
            p2Ready: nextP2Ready,
            updatedAt: new Date(),
          })
          .where(eq(durakMatches.id, match.id))
          .returning();
        return { match: updated!, started: false };
      }

      // Both players agreed! Lock both wallets in deterministic sorted userId order to avoid deadlocks.
      const p2Id = match.p2UserId;
      if (!p2Id) {
        return { error: "Bot matches start immediately", status: 400 as const };
      }
      const orderedIds = [match.p1UserId, p2Id].sort();
      const lockedWallets = await tx
        .select()
        .from(wallets)
        .where(inArray(wallets.userId, orderedIds))
        .for("update");
      const walletMap = new Map(lockedWallets.map((w) => [w.userId, w]));
      const p1W = walletMap.get(match.p1UserId);
      const p2W = walletMap.get(p2Id);

      if (!p1W || p1W.balance < match.wager) {
        return {
          error: "Player 1 does not have enough balance for this stake",
          status: 400 as const,
        };
      }
      if (!p2W || p2W.balance < match.wager) {
        return {
          error: "Player 2 does not have enough balance for this stake",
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
          type: "DURAK_STAKE",
          amount: -match.wager,
          balanceAfter: newP1Bal,
          roundId: match.id,
        },
        {
          walletId: p2W.id,
          userId: p2Id,
          type: "DURAK_STAKE",
          amount: -match.wager,
          balanceAfter: newP2Bal,
          roundId: match.id,
        },
      ]);

      const variant: DurakVariant = match.variant === "perevodnoy" ? "perevodnoy" : "podkidnoy";
      const fallbackFirst: DurakSeat = match.gamesPlayed % 2 === 0 ? "p1" : "p2";
      const initialState = createInitialDurakState(variant, secureRandomFloat, fallbackFirst);

      const [startedMatch] = await tx
        .update(durakMatches)
        .set({
          status: "playing",
          p1Ready: true,
          p2Ready: true,
          gameState: initialState,
          winnerUserId: null,
          winReason: null,
          updatedAt: new Date(),
        })
        .where(eq(durakMatches.id, match.id))
        .returning();

      return {
        match: startedMatch!,
        started: true,
        p1Balance: newP1Bal,
        p2Balance: newP2Bal,
      };
    });

    if (!("match" in orderedResult) || !orderedResult.match) {
      return reply
        .code(orderedResult.status ?? 400)
        .send({ error: orderedResult.error ?? "Failed" });
    }

    if (orderedResult.started) {
      hub.sendToUser(orderedResult.match.p1UserId, {
        type: "wallet:update",
        balance: orderedResult.p1Balance,
      });
      if (orderedResult.match.p2UserId) {
        hub.sendToUser(orderedResult.match.p2UserId, {
          type: "wallet:update",
          balance: orderedResult.p2Balance,
        });
      }
    }

    const views = await pushMatchToBoth(orderedResult.match, "durak:update");
    return reply.send({
      match: user.id === orderedResult.match.p1UserId ? views.p1View : views.p2View,
    });
  });

  /** POST /api/durak/matches/:id/action — execute attack, defend, transfer, pass, or take */
  app.post("/api/durak/matches/:id/action", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const parsed = actionSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid Durak action" });
    }

    const { id } = request.params as { id: string };
    const [match] = await db.select().from(durakMatches).where(eq(durakMatches.id, id)).limit(1);
    if (!match || (match.p1UserId !== user.id && match.p2UserId !== user.id)) {
      return reply.code(404).send({ error: "Durak match not found" });
    }
    if (match.status !== "playing" || !match.gameState) {
      return reply.code(400).send({ error: "Match is not currently live" });
    }

    const seat: DurakSeat = user.id === match.p1UserId ? "p1" : "p2";
    const currentState = match.gameState as DurakGameState;

    let nextState: DurakGameState;
    try {
      nextState = applyDurakAction(currentState, seat, parsed.data as DurakAction);
    } catch (err) {
      return reply.code(400).send({
        error: err instanceof Error ? err.message : "Illegal move",
      });
    }

    // If playing vs NPC Bot, automatically execute bot responses until it's the human's turn or game over
    if (match.isBotMatch && nextState.phase !== "finished") {
      const botProfile = (match.botProfile as DurakBotProfile) ?? "professional";
      nextState = runPendingDurakBotTurns(nextState, botProfile);
    }

    if (nextState.phase === "finished") {
      const settled = await settleCompletedDurakGame(db, hub, match, nextState);
      const views = await pushMatchToBoth(settled.updatedMatch, "durak:update");
      return reply.send({
        match: seat === "p1" ? views.p1View : views.p2View,
      });
    }

    const [updated] = await db
      .update(durakMatches)
      .set({ gameState: nextState, updatedAt: new Date() })
      .where(eq(durakMatches.id, match.id))
      .returning();

    const views = await pushMatchToBoth(updated!, "durak:update");
    return reply.send({
      match: seat === "p1" ? views.p1View : views.p2View,
    });
  });

  /** POST /api/durak/matches/:id/forfeit — resign active game; opponent wins pot */
  app.post("/api/durak/matches/:id/forfeit", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const { id } = request.params as { id: string };
    const [match] = await db.select().from(durakMatches).where(eq(durakMatches.id, id)).limit(1);
    if (!match || (match.p1UserId !== user.id && match.p2UserId !== user.id)) {
      return reply.code(404).send({ error: "Durak match not found" });
    }
    if (match.status !== "playing" || !match.gameState) {
      return reply.code(400).send({ error: "No live game to forfeit" });
    }

    const winnerSeat: DurakSeat = user.id === match.p1UserId ? "p2" : "p1";
    const finalState: DurakGameState = {
      ...(match.gameState as DurakGameState),
      phase: "finished",
      winnerSeat,
      isDraw: false,
      winReason: "forfeit",
      lastEvent: "Player resigned the game.",
    };

    const settled = await settleCompletedDurakGame(db, hub, match, finalState, winnerSeat);
    const views = await pushMatchToBoth(settled.updatedMatch, "durak:update");
    return reply.send({
      match: user.id === match.p1UserId ? views.p1View : views.p2View,
    });
  });

  /** POST /api/durak/matches/:id/rematch — vote Retry; when both vote, re-enter stake agreement */
  app.post("/api/durak/matches/:id/rematch", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const { id } = request.params as { id: string };
    const [match] = await db.select().from(durakMatches).where(eq(durakMatches.id, id)).limit(1);
    if (!match || (match.p1UserId !== user.id && match.p2UserId !== user.id)) {
      return reply.code(404).send({ error: "Durak match not found" });
    }
    if (match.status !== "game_over") {
      return reply.code(400).send({ error: "Rematch is only available after a game finishes" });
    }

    // Instant 1-click rematch against NPC Bot!
    if (match.isBotMatch) {
      const variant: DurakVariant = match.variant === "perevodnoy" ? "perevodnoy" : "podkidnoy";
      const botProfile = (match.botProfile as DurakBotProfile) ?? "professional";
      const fallbackFirst: DurakSeat = match.gamesPlayed % 2 === 0 ? "p1" : "p2";
      const nextState = runPendingDurakBotTurns(
        createInitialDurakState(variant, secureRandomFloat, fallbackFirst),
        botProfile,
      );
      const [restarted] = await db
        .update(durakMatches)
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
        .where(eq(durakMatches.id, match.id))
        .returning();
      const views = await pushMatchToBoth(restarted!, "durak:update");
      return reply.send({ match: views.p1View });
    }

    const isP1 = user.id === match.p1UserId;
    const nextP1Rematch = isP1 ? true : match.p1Rematch;
    const nextP2Rematch = !isP1 ? true : match.p2Rematch;
    const bothWantRematch = nextP1Rematch && nextP2Rematch;

    const [updated] = await db
      .update(durakMatches)
      .set({
        status: bothWantRematch ? "negotiating" : "game_over",
        p1Rematch: bothWantRematch ? false : nextP1Rematch,
        p2Rematch: bothWantRematch ? false : nextP2Rematch,
        p1Ready: false,
        p2Ready: false,
        gameState: bothWantRematch ? null : match.gameState,
        winnerUserId: bothWantRematch ? null : match.winnerUserId,
        winReason: bothWantRematch ? null : match.winReason,
        updatedAt: new Date(),
      })
      .where(eq(durakMatches.id, match.id))
      .returning();

    const views = await pushMatchToBoth(updated!, "durak:update");
    return reply.send({
      match: isP1 ? views.p1View : views.p2View,
    });
  });

  /** POST /api/durak/matches/:id/finish — close match series cleanly */
  app.post("/api/durak/matches/:id/finish", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const { id } = request.params as { id: string };
    const [match] = await db.select().from(durakMatches).where(eq(durakMatches.id, id)).limit(1);
    if (!match || (match.p1UserId !== user.id && match.p2UserId !== user.id)) {
      return reply.code(404).send({ error: "Durak match not found" });
    }
    if (match.status === "playing") {
      return reply.code(400).send({ error: "Finish or resign the active game first" });
    }

    const [updated] = await db
      .update(durakMatches)
      .set({
        status: "finished",
        p1Ready: false,
        p2Ready: false,
        p1Rematch: false,
        p2Rematch: false,
        finishedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(durakMatches.id, match.id))
      .returning();

    const views = await pushMatchToBoth(updated!, "durak:update");
    return reply.send({
      match: user.id === match.p1UserId ? views.p1View : views.p2View,
    });
  });
}
