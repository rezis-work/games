import { randomBytes } from "node:crypto";
import {
  type CasinoDatabase,
  type FeudMatchRow,
  and,
  desc,
  eq,
  feudMatches,
  feudStats,
  friendships,
  inArray,
  ledgerEntries,
  or,
  users,
  wallets,
} from "@casino/db";
import {
  DEFAULT_FEUD_MODE,
  DEFAULT_FEUD_WAGER,
  type FeudBotProfile,
  type FeudGameState,
  type FeudMember,
  type FeudMode,
  type FeudPublicState,
  type FeudTeam,
  applyFeudAction,
  calculateFeudEloUpdate,
  computeFeudBotAction,
  createInitialFeudState,
  getActiveTurnActor,
  getFeudBotProfileInfo,
  getPublicFeudView,
  pickRandomFeudBotProfile,
} from "@casino/game-family-feud/logic";
import { FAST_MONEY_QUESTIONS, MAIN_SURVEY_QUESTIONS } from "@casino/game-family-feud/questions";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { resolveAuthenticatedUser } from "../security.js";
import type { LiveBetHub } from "../ws.js";

function secureRandomFloat(): number {
  return randomBytes(4).readUInt32BE(0) / 0x1_0000_0000;
}

const modeSchema = z.enum(["classic_4", "tv_300"]);

const createBotMatchSchema = z.object({
  botProfile: z.enum(["beginner", "professional", "guru", "random"]).default("random"),
  mode: modeSchema.default(DEFAULT_FEUD_MODE),
  team1Name: z.string().trim().min(1).max(28).optional(),
  team2Name: z.string().trim().min(1).max(28).optional(),
});

const createPvpMatchSchema = z.object({
  friendUserId: z.string().uuid().optional(),
  wager: z.number().int().min(0).max(1_000_000).default(DEFAULT_FEUD_WAGER),
  mode: modeSchema.default(DEFAULT_FEUD_MODE),
  team1Name: z.string().trim().min(1).max(28).optional(),
  team2Name: z.string().trim().min(1).max(28).optional(),
});

const updateConfigSchema = z.object({
  wager: z.number().int().min(0).max(1_000_000).optional(),
  mode: modeSchema.optional(),
  team1Name: z.string().trim().min(1).max(28).optional(),
  team2Name: z.string().trim().min(1).max(28).optional(),
});

const switchTeamSchema = z.object({
  team: z.enum(["team1", "team2"]),
});

const actionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("buzz") }),
  z.object({ type: z.literal("answer"), text: z.string().trim().min(1).max(80) }),
  z.object({ type: z.literal("play_or_pass"), choice: z.enum(["play", "pass"]) }),
  z.object({ type: z.literal("next_round") }),
  z.object({ type: z.literal("start_fast_money") }),
  z.object({ type: z.literal("skip_fast_money") }),
  z.object({ type: z.literal("fast_money_answer"), text: z.string().trim().min(1).max(80) }),
  z.object({ type: z.literal("fast_money_pass") }),
  z.object({ type: z.literal("fast_money_finish_pass") }),
]);

export interface SerializedFeudMember {
  readonly userId: string;
  readonly username: string;
  readonly elo: number;
  readonly online: boolean;
  readonly isBot: boolean;
}

export interface SerializedFeudMatch {
  readonly id: string;
  readonly hostUserId: string;
  readonly status: string;
  readonly mode: FeudMode;
  readonly isBotMatch: boolean;
  readonly botProfile: FeudBotProfile | null;
  readonly wager: number;
  readonly team1Name: string;
  readonly team2Name: string;
  readonly team1Members: readonly SerializedFeudMember[];
  readonly team2Members: readonly SerializedFeudMember[];
  readonly p1Ready: boolean;
  readonly p2Ready: boolean;
  readonly team1SeriesScore: number;
  readonly team2SeriesScore: number;
  readonly gamesPlayed: number;
  readonly myTeam: FeudTeam | null;
  readonly isHost: boolean;
  readonly view: FeudPublicState | null;
  readonly winnerTeam: FeudTeam | null;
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

async function ensureFeudStatsRow(db: CasinoDatabase, userId: string): Promise<void> {
  await db.insert(feudStats).values({ userId }).onConflictDoNothing();
}

/**
 * Loads the union of all Main & Fast Money question IDs already seen by ANY human participant
 * in the room so friends / couples playing together never get repeated questions across matches!
 */
async function loadCombinedSeenQuestions(
  db: CasinoDatabase,
  userIds: readonly string[],
): Promise<{ mainIds: string[]; fmIds: string[] }> {
  const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueIds.length === 0) return { mainIds: [], fmIds: [] };

  const rows = await db
    .select({
      seenMain: feudStats.seenMainQuestionIds,
      seenFm: feudStats.seenFastMoneyIds,
    })
    .from(feudStats)
    .where(inArray(feudStats.userId, uniqueIds));

  const mainOrder: string[] = [];
  const mainSeen = new Set<string>();
  const fmOrder: string[] = [];
  const fmSeen = new Set<string>();

  for (const r of rows) {
    for (const qid of r.seenMain ?? []) {
      if (!mainSeen.has(qid)) {
        mainSeen.add(qid);
        mainOrder.push(qid);
      }
    }
    for (const fid of r.seenFm ?? []) {
      if (!fmSeen.has(fid)) {
        fmSeen.add(fid);
        fmOrder.push(fid);
      }
    }
  }

  return { mainIds: mainOrder, fmIds: fmOrder };
}

/**
 * Persists newly revealed Main / Fast Money question IDs onto every human participant's profile.
 * Automatically cycles cleanly once a user has seen almost the entire bank (keeping the last 12
 * main / 10 Fast Money questions excluded so back-to-back repeats never happen).
 */
async function recordSeenQuestions(
  db: CasinoDatabase,
  userIds: readonly string[],
  newMainIds: readonly string[],
  newFmIds: readonly string[],
): Promise<void> {
  const uniqueUsers = Array.from(new Set(userIds.filter(Boolean)));
  if (uniqueUsers.length === 0 || (newMainIds.length === 0 && newFmIds.length === 0)) return;

  const mainCap = Math.max(20, MAIN_SURVEY_QUESTIONS.length - 5);
  const fmCap = Math.max(10, FAST_MONEY_QUESTIONS.length - 5);

  for (const uid of uniqueUsers) {
    await ensureFeudStatsRow(db, uid);
    const [row] = await db
      .select({
        seenMain: feudStats.seenMainQuestionIds,
        seenFm: feudStats.seenFastMoneyIds,
      })
      .from(feudStats)
      .where(eq(feudStats.userId, uid))
      .limit(1);

    let nextMain = [...(row?.seenMain ?? [])];
    for (const qid of newMainIds) {
      if (qid && !nextMain.includes(qid)) nextMain.push(qid);
    }
    if (nextMain.length >= mainCap) {
      nextMain = nextMain.slice(-12);
    }

    let nextFm = [...(row?.seenFm ?? [])];
    for (const fid of newFmIds) {
      if (fid && !nextFm.includes(fid)) nextFm.push(fid);
    }
    if (nextFm.length >= fmCap) {
      nextFm = nextFm.slice(-10);
    }

    await db
      .update(feudStats)
      .set({
        seenMainQuestionIds: nextMain,
        seenFastMoneyIds: nextFm,
        updatedAt: new Date(),
      })
      .where(eq(feudStats.userId, uid));
  }
}

function getAllHumanIds(row: FeudMatchRow): string[] {
  const set = new Set<string>();
  set.add(row.hostUserId);
  if (row.p2UserId) set.add(row.p2UserId);
  for (const id of row.team1UserIds ?? []) set.add(id);
  for (const id of row.team2UserIds ?? []) set.add(id);
  return Array.from(set);
}

function getUserTeam(row: FeudMatchRow, userId: string): FeudTeam | null {
  if ((row.team1UserIds ?? []).includes(userId)) return "team1";
  if ((row.team2UserIds ?? []).includes(userId)) return "team2";
  if (row.hostUserId === userId) return "team1";
  if (row.p2UserId === userId) return "team2";
  return null;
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

async function serializeFeudMatch(
  db: CasinoDatabase,
  hub: LiveBetHub,
  row: FeudMatchRow,
  viewerUserId: string,
): Promise<SerializedFeudMatch> {
  const humanIds = getAllHumanIds(row);
  const [userRows, statsRows] = await Promise.all([
    humanIds.length > 0
      ? db
          .select({ id: users.id, username: users.username })
          .from(users)
          .where(inArray(users.id, humanIds))
      : Promise.resolve([]),
    humanIds.length > 0
      ? db.select().from(feudStats).where(inArray(feudStats.userId, humanIds))
      : Promise.resolve([]),
  ]);
  const userMap = new Map(userRows.map((u) => [u.id, u.username]));
  const statsMap = new Map(statsRows.map((s) => [s.userId, s]));

  const mapHumans = (ids: readonly string[]): SerializedFeudMember[] =>
    ids.map((uid) => ({
      userId: uid,
      username: userMap.get(uid) ?? "Player",
      elo: statsMap.get(uid)?.elo ?? 1200,
      online: hub.isOnline(uid),
      isBot: false,
    }));

  const t1Ids = (row.team1UserIds?.length ? row.team1UserIds : [row.hostUserId]) as string[];
  const t2Ids = (
    row.team2UserIds?.length ? row.team2UserIds : row.p2UserId ? [row.p2UserId] : []
  ) as string[];

  const botInfo = row.isBotMatch
    ? getFeudBotProfileInfo((row.botProfile as FeudBotProfile | null) ?? "professional")
    : null;

  const team1Members = mapHumans(t1Ids);
  const team2Members: SerializedFeudMember[] = row.isBotMatch
    ? [
        {
          userId: `bot:${botInfo!.profile}`,
          username: `${botInfo!.name} (AI)`,
          elo: botInfo!.elo,
          online: true,
          isBot: true,
        },
      ]
    : mapHumans(t2Ids);

  const rawState = (row.gameState as FeudGameState | null) ?? null;

  return {
    id: row.id,
    hostUserId: row.hostUserId,
    status: row.status,
    mode: (row.mode as FeudMode) ?? DEFAULT_FEUD_MODE,
    isBotMatch: row.isBotMatch,
    botProfile: (row.botProfile as FeudBotProfile | null) ?? null,
    wager: row.wager,
    team1Name: row.team1Name,
    team2Name: row.team2Name,
    team1Members,
    team2Members,
    p1Ready: row.p1Ready,
    p2Ready: row.p2Ready,
    team1SeriesScore: row.team1SeriesScore,
    team2SeriesScore: row.team2SeriesScore,
    gamesPlayed: row.gamesPlayed,
    myTeam: getUserTeam(row, viewerUserId),
    isHost: row.hostUserId === viewerUserId,
    view: rawState ? getPublicFeudView(rawState) : null,
    winnerTeam: (row.winnerTeam as FeudTeam | null) ?? null,
    winnerUserId: row.winnerUserId,
    winReason: row.winReason,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
  };
}

async function notifyAllParticipants(
  db: CasinoDatabase,
  hub: LiveBetHub,
  row: FeudMatchRow,
): Promise<void> {
  const ids = getAllHumanIds(row);
  for (const uid of ids) {
    if (!hub.isOnline(uid)) continue;
    const match = await serializeFeudMatch(db, hub, row, uid);
    hub.sendToUser(uid, { type: "feud:update", match });
  }
}

async function settleFinishedFeudMatch(
  db: CasinoDatabase,
  row: FeudMatchRow,
  finalState: FeudGameState,
  winnerTeam: FeudTeam,
  reason: string,
): Promise<FeudMatchRow> {
  const now = new Date();
  const t1Won = winnerTeam === "team1";
  const nextT1Series = row.team1SeriesScore + (t1Won ? 1 : 0);
  const nextT2Series = row.team2SeriesScore + (t1Won ? 0 : 1);
  const t1Ids = row.team1UserIds?.length ? row.team1UserIds : [row.hostUserId];
  const t2Ids = row.team2UserIds?.length ? row.team2UserIds : row.p2UserId ? [row.p2UserId] : [];
  const winnerUserId = t1Won ? (t1Ids[0] ?? row.hostUserId) : (t2Ids[0] ?? null);
  const fmBonusWon = Boolean(finalState.fastMoney?.wonBonus);

  if (row.isBotMatch || t2Ids.length === 0) {
    const [updated] = await db
      .update(feudMatches)
      .set({
        status: "game_over",
        gameState: finalState,
        team1SeriesScore: nextT1Series,
        team2SeriesScore: nextT2Series,
        gamesPlayed: row.gamesPlayed + 1,
        winnerTeam,
        winnerUserId: t1Won ? row.hostUserId : null,
        winReason: reason,
        p1Rematch: false,
        p2Rematch: true,
        updatedAt: now,
        finishedAt: now,
      })
      .where(eq(feudMatches.id, row.id))
      .returning();

    // Record bot Fast Money bonus / points for solo stats cleanly without touching ELO or wallets
    if (t1Won && fmBonusWon) {
      await ensureFeudStatsRow(db, row.hostUserId);
      const [st] = await db
        .select()
        .from(feudStats)
        .where(eq(feudStats.userId, row.hostUserId))
        .limit(1);
      if (st) {
        await db
          .update(feudStats)
          .set({
            fastMoneyWins: st.fastMoneyWins + 1,
            totalPoints: st.totalPoints + finalState.team1Score,
            updatedAt: now,
          })
          .where(eq(feudStats.userId, row.hostUserId));
      }
    }
    return updated!;
  }

  return db.transaction(async (tx) => {
    const [updated] = await tx
      .update(feudMatches)
      .set({
        status: "game_over",
        gameState: finalState,
        team1SeriesScore: nextT1Series,
        team2SeriesScore: nextT2Series,
        gamesPlayed: row.gamesPlayed + 1,
        winnerTeam,
        winnerUserId,
        winReason: reason,
        p1Rematch: false,
        p2Rematch: false,
        updatedAt: now,
        finishedAt: now,
      })
      .where(and(eq(feudMatches.id, row.id), eq(feudMatches.status, "playing")))
      .returning();

    if (!updated) {
      const [cur] = await tx.select().from(feudMatches).where(eq(feudMatches.id, row.id)).limit(1);
      return cur!;
    }

    const winnerIds = t1Won ? t1Ids : t2Ids;
    const loserIds = t1Won ? t2Ids : t1Ids;
    const totalHumans = t1Ids.length + t2Ids.length;
    const totalPot = row.wager * totalHumans;

    // Distribute full escrowed pot evenly to winning team members when wager > 0
    if (totalPot > 0 && winnerIds.length > 0) {
      const baseShare = Math.floor(totalPot / winnerIds.length);
      const remainder = totalPot - baseShare * winnerIds.length;
      const orderedWinners = [...winnerIds].sort();
      const walletRows = await tx
        .select()
        .from(wallets)
        .where(inArray(wallets.userId, orderedWinners))
        .for("update");
      const wMap = new Map(walletRows.map((w) => [w.userId, w]));

      for (let i = 0; i < winnerIds.length; i++) {
        const uid = winnerIds[i]!;
        const w = wMap.get(uid);
        if (!w) continue;
        const share = baseShare + (i === 0 ? remainder : 0);
        const nextBal = w.balance + share;
        await tx
          .update(wallets)
          .set({ balance: nextBal, updatedAt: now })
          .where(eq(wallets.id, w.id));
        await tx.insert(ledgerEntries).values({
          userId: uid,
          walletId: w.id,
          type: "FEUD_WIN",
          amount: share,
          balanceAfter: nextBal,
          roundId: row.id,
        });
      }
    }

    // Update ELO & Leaderboard stats for all human participants
    const allIds = [...winnerIds, ...loserIds];
    await tx
      .insert(feudStats)
      .values(allIds.map((uid) => ({ userId: uid })))
      .onConflictDoNothing();

    const statsRows = await tx.select().from(feudStats).where(inArray(feudStats.userId, allIds));
    const statMap = new Map(statsRows.map((s) => [s.userId, s]));
    const avgWinnerElo = Math.round(
      winnerIds.reduce((sum, uid) => sum + (statMap.get(uid)?.elo ?? 1200), 0) /
        Math.max(1, winnerIds.length),
    );
    const avgLoserElo = Math.round(
      loserIds.reduce((sum, uid) => sum + (statMap.get(uid)?.elo ?? 1200), 0) /
        Math.max(1, loserIds.length),
    );
    const { delta } = calculateFeudEloUpdate(avgWinnerElo, avgLoserElo);
    const perWinnerProfit =
      row.wager > 0 ? Math.floor((row.wager * loserIds.length) / Math.max(1, winnerIds.length)) : 0;

    for (const uid of winnerIds) {
      const s = statMap.get(uid)!;
      const nextStreak = s.winStreak + 1;
      await tx
        .update(feudStats)
        .set({
          elo: s.elo + delta,
          wins: s.wins + 1,
          fastMoneyWins: s.fastMoneyWins + (fmBonusWon ? 1 : 0),
          totalPoints: s.totalPoints + (t1Won ? finalState.team1Score : finalState.team2Score),
          winStreak: nextStreak,
          bestStreak: Math.max(s.bestStreak, nextStreak),
          netProfit: s.netProfit + perWinnerProfit,
          totalWagered: s.totalWagered + row.wager,
          updatedAt: now,
        })
        .where(eq(feudStats.userId, uid));
    }

    for (const uid of loserIds) {
      const s = statMap.get(uid)!;
      await tx
        .update(feudStats)
        .set({
          elo: Math.max(100, s.elo - delta),
          losses: s.losses + 1,
          totalPoints: s.totalPoints + (t1Won ? finalState.team2Score : finalState.team1Score),
          winStreak: 0,
          netProfit: s.netProfit - row.wager,
          totalWagered: s.totalWagered + row.wager,
          updatedAt: now,
        })
        .where(eq(feudStats.userId, uid));
    }

    return updated;
  });
}

export function registerFeudRoutes(
  app: FastifyInstance,
  db: CasinoDatabase,
  hub: LiveBetHub,
): void {
  // List user's Family Feud matches
  app.get("/api/feud/matches", async (request, reply) => {
    const me = await requireAuth(request, reply, db);
    if (!me) return;
    const rows = await db.select().from(feudMatches).orderBy(desc(feudMatches.updatedAt)).limit(50);
    const mine = rows.filter((r) => getUserTeam(r, me.id) !== null).slice(0, 20);
    const matches = await Promise.all(mine.map((r) => serializeFeudMatch(db, hub, r, me.id)));
    return reply.send({ matches });
  });

  // Get single match
  app.get("/api/feud/matches/:id", async (request, reply) => {
    const me = await requireAuth(request, reply, db);
    if (!me) return;
    const { id } = request.params as { id: string };
    const [row] = await db.select().from(feudMatches).where(eq(feudMatches.id, id)).limit(1);
    if (!row || getUserTeam(row, me.id) === null) {
      return reply.code(404).send({ error: "Family Feud match not found" });
    }
    return reply.send({ match: await serializeFeudMatch(db, hub, row, me.id) });
  });

  // Instant $0 Solo vs 3-Tier Smart AI Bot
  app.post("/api/feud/matches/bot", async (request, reply) => {
    const me = await requireAuth(request, reply, db);
    if (!me) return;
    const parsed = createBotMatchSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: "Invalid bot match options" });

    const profile: FeudBotProfile =
      parsed.data.botProfile === "random"
        ? pickRandomFeudBotProfile(secureRandomFloat)
        : parsed.data.botProfile;
    const botInfo = getFeudBotProfileInfo(profile);
    await ensureFeudStatsRow(db, me.id);

    const team1Name = parsed.data.team1Name || `${me.username}'s Squad`;
    const team2Name = parsed.data.team2Name || `${botInfo.name} AI`;

    const seen = await loadCombinedSeenQuestions(db, [me.id]);

    const initialState = createInitialFeudState({
      mode: parsed.data.mode,
      team1Name,
      team2Name,
      team1Members: [{ userId: me.id, username: me.username, isBot: false }],
      team2Members: [{ userId: `bot:${profile}`, username: `${botInfo.name} (AI)`, isBot: true }],
      excludeMainQuestionIds: seen.mainIds,
      excludeFastMoneyIds: seen.fmIds,
      rng: secureRandomFloat,
    });

    await recordSeenQuestions(db, [me.id], [initialState.round.questionId], []);

    const [created] = await db
      .insert(feudMatches)
      .values({
        hostUserId: me.id,
        p2UserId: null,
        isBotMatch: true,
        botProfile: profile,
        status: "playing",
        mode: parsed.data.mode,
        team1Name,
        team2Name,
        team1UserIds: [me.id],
        team2UserIds: [],
        wager: 0,
        proposedByUserId: me.id,
        p1Ready: true,
        p2Ready: true,
        gameState: initialState,
      })
      .returning();

    return reply.code(201).send({ match: await serializeFeudMatch(db, hub, created!, me.id) });
  });

  // Create PvP Friend Challenge OR Open Party Team Room (2–10 players!)
  app.post("/api/feud/matches", async (request, reply) => {
    const me = await requireAuth(request, reply, db);
    if (!me) return;
    const parsed = createPvpMatchSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: "Invalid Family Feud room options" });

    const { friendUserId, wager, mode } = parsed.data;
    if (friendUserId) {
      if (friendUserId === me.id) {
        return reply.code(400).send({ error: "Cannot challenge yourself" });
      }
      if (!(await areFriends(db, me.id, friendUserId))) {
        return reply.code(403).send({ error: "You must be friends to send a direct challenge" });
      }
      await ensureFeudStatsRow(db, friendUserId);
    }
    await ensureFeudStatsRow(db, me.id);

    const team1Name = parsed.data.team1Name || "Team Blue";
    const team2Name = parsed.data.team2Name || "Team Gold";

    const [created] = await db
      .insert(feudMatches)
      .values({
        hostUserId: me.id,
        p2UserId: friendUserId ?? null,
        isBotMatch: false,
        status: friendUserId ? "negotiating" : "lobby",
        mode,
        team1Name,
        team2Name,
        team1UserIds: [me.id],
        team2UserIds: friendUserId ? [friendUserId] : [],
        wager,
        proposedByUserId: me.id,
      })
      .returning();

    await notifyAllParticipants(db, hub, created!);
    return reply.code(201).send({ match: await serializeFeudMatch(db, hub, created!, me.id) });
  });

  // Switch between Team 1 & Team 2 inside a lobby/negotiation room (up to 5 per team!)
  app.post("/api/feud/matches/:id/switch-team", async (request, reply) => {
    const me = await requireAuth(request, reply, db);
    if (!me) return;
    const { id } = request.params as { id: string };
    const parsed = switchTeamSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: "Invalid team" });

    const [row] = await db.select().from(feudMatches).where(eq(feudMatches.id, id)).limit(1);
    if (!row || getUserTeam(row, me.id) === null) {
      return reply.code(404).send({ error: "Room not found" });
    }
    if (row.status !== "lobby" && row.status !== "negotiating") {
      return reply.code(400).send({ error: "Cannot switch teams once the show has started" });
    }

    const t1 = (row.team1UserIds ?? []).filter((uid) => uid !== me.id);
    const t2 = (row.team2UserIds ?? []).filter((uid) => uid !== me.id);
    if (parsed.data.team === "team1") {
      if (t1.length >= 5) return reply.code(400).send({ error: "Team 1 is full (max 5 players)" });
      t1.push(me.id);
    } else {
      if (t2.length >= 5) return reply.code(400).send({ error: "Team 2 is full (max 5 players)" });
      t2.push(me.id);
    }

    const [updated] = await db
      .update(feudMatches)
      .set({
        team1UserIds: t1,
        team2UserIds: t2,
        p2UserId: t2[0] ?? null,
        p1Ready: false,
        p2Ready: false,
        updatedAt: new Date(),
      })
      .where(eq(feudMatches.id, id))
      .returning();

    await notifyAllParticipants(db, hub, updated!);
    return reply.send({ match: await serializeFeudMatch(db, hub, updated!, me.id) });
  });

  // Update room config (stake, mode, team names) before start
  app.post("/api/feud/matches/:id/config", async (request, reply) => {
    const me = await requireAuth(request, reply, db);
    if (!me) return;
    const { id } = request.params as { id: string };
    const parsed = updateConfigSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: "Invalid room configuration" });

    const [row] = await db.select().from(feudMatches).where(eq(feudMatches.id, id)).limit(1);
    if (!row || getUserTeam(row, me.id) === null) {
      return reply.code(404).send({ error: "Room not found" });
    }
    if (row.status !== "lobby" && row.status !== "negotiating") {
      return reply
        .code(400)
        .send({ error: "Room rules can only be changed before the show starts" });
    }

    const [updated] = await db
      .update(feudMatches)
      .set({
        wager: parsed.data.wager ?? row.wager,
        mode: parsed.data.mode ?? row.mode,
        team1Name: parsed.data.team1Name ?? row.team1Name,
        team2Name: parsed.data.team2Name ?? row.team2Name,
        proposedByUserId: me.id,
        p1Ready: false,
        p2Ready: false,
        updatedAt: new Date(),
      })
      .where(eq(feudMatches.id, id))
      .returning();

    await notifyAllParticipants(db, hub, updated!);
    return reply.send({ match: await serializeFeudMatch(db, hub, updated!, me.id) });
  });

  // Start the Show (Ready up for 1v1 or Host Starts Party Team Battle -> atomic escrow & Round 1 Face-Off!)
  app.post("/api/feud/matches/:id/start", async (request, reply) => {
    const me = await requireAuth(request, reply, db);
    if (!me) return;
    const { id } = request.params as { id: string };

    const [row] = await db.select().from(feudMatches).where(eq(feudMatches.id, id)).limit(1);
    if (!row || getUserTeam(row, me.id) === null) {
      return reply.code(404).send({ error: "Room not found" });
    }
    if (row.status !== "lobby" && row.status !== "negotiating") {
      return reply.code(400).send({ error: "Show has already started" });
    }

    const t1Ids = row.team1UserIds?.length ? row.team1UserIds : [row.hostUserId];
    const t2Ids = row.team2UserIds?.length ? row.team2UserIds : row.p2UserId ? [row.p2UserId] : [];
    if (t1Ids.length === 0 || t2Ids.length === 0) {
      return reply
        .code(400)
        .send({ error: "Both Team 1 and Team 2 need at least 1 player to start!" });
    }

    // For staked matches, require both team captains to ready up; for $0 free party rooms, host can launch immediately!
    const myTeam = getUserTeam(row, me.id)!;
    const nextP1Ready = myTeam === "team1" ? true : row.p1Ready;
    const nextP2Ready = myTeam === "team2" ? true : row.p2Ready;
    const canLaunchNow =
      (row.wager === 0 && row.hostUserId === me.id) || (nextP1Ready && nextP2Ready);

    if (!canLaunchNow) {
      const [updated] = await db
        .update(feudMatches)
        .set({ p1Ready: nextP1Ready, p2Ready: nextP2Ready, updatedAt: new Date() })
        .where(eq(feudMatches.id, id))
        .returning();
      await notifyAllParticipants(db, hub, updated!);
      return reply.send({ match: await serializeFeudMatch(db, hub, updated!, me.id) });
    }

    try {
      const started = await db.transaction(async (tx) => {
        const now = new Date();
        const allIds = Array.from(new Set([...t1Ids, ...t2Ids])).sort();
        const userRows = await tx
          .select({ id: users.id, username: users.username })
          .from(users)
          .where(inArray(users.id, allIds));
        const uMap = new Map(userRows.map((u) => [u.id, u.username]));

        if (row.wager > 0) {
          const walletRows = await tx
            .select()
            .from(wallets)
            .where(inArray(wallets.userId, allIds))
            .for("update");
          const wMap = new Map(walletRows.map((w) => [w.userId, w]));
          for (const uid of allIds) {
            const w = wMap.get(uid);
            if (!w || w.balance < row.wager) {
              throw new Error(
                `${uMap.get(uid) ?? "A player"} has insufficient balance for this stake`,
              );
            }
          }
          for (const uid of allIds) {
            const w = wMap.get(uid)!;
            const nextBal = w.balance - row.wager;
            await tx
              .update(wallets)
              .set({ balance: nextBal, updatedAt: now })
              .where(eq(wallets.id, w.id));
            await tx.insert(ledgerEntries).values({
              userId: uid,
              walletId: w.id,
              type: "FEUD_STAKE",
              amount: -row.wager,
              balanceAfter: nextBal,
              roundId: row.id,
            });
          }
        }

        const toMembers = (ids: readonly string[]): FeudMember[] =>
          ids.map((uid) => ({ userId: uid, username: uMap.get(uid) ?? "Player", isBot: false }));

        const seen = await loadCombinedSeenQuestions(db, [...t1Ids, ...t2Ids]);

        const initialState = createInitialFeudState({
          mode: (row.mode as FeudMode) ?? DEFAULT_FEUD_MODE,
          team1Name: row.team1Name,
          team2Name: row.team2Name,
          team1Members: toMembers(t1Ids),
          team2Members: toMembers(t2Ids),
          excludeMainQuestionIds: seen.mainIds,
          excludeFastMoneyIds: seen.fmIds,
          rng: secureRandomFloat,
        });

        const [updated] = await tx
          .update(feudMatches)
          .set({
            status: "playing",
            p1Ready: true,
            p2Ready: true,
            gameState: initialState,
            winnerTeam: null,
            winnerUserId: null,
            winReason: null,
            updatedAt: now,
          })
          .where(eq(feudMatches.id, row.id))
          .returning();
        return updated!;
      });

      const startedState = started.gameState as FeudGameState | null;
      if (startedState?.round.questionId) {
        await recordSeenQuestions(db, getAllHumanIds(started), [startedState.round.questionId], []);
      }

      await notifyAllParticipants(db, hub, started);
      return reply.send({ match: await serializeFeudMatch(db, hub, started, me.id) });
    } catch (err) {
      return reply
        .code(400)
        .send({ error: err instanceof Error ? err.message : "Could not start show" });
    }
  });

  // Execute Player Action (buzz, answer, play_or_pass, next_round, fast_money_*)
  app.post("/api/feud/matches/:id/action", async (request, reply) => {
    const me = await requireAuth(request, reply, db);
    if (!me) return;
    const { id } = request.params as { id: string };
    const parsed = actionSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: "Invalid Family Feud action" });

    const [row] = await db.select().from(feudMatches).where(eq(feudMatches.id, id)).limit(1);
    if (!row || row.status !== "playing" || !row.gameState) {
      return reply.code(400).send({ error: "Show is not currently live" });
    }
    const myTeam = getUserTeam(row, me.id);
    if (!myTeam) return reply.code(403).send({ error: "You are not a contestant in this show" });

    const curState = row.gameState as FeudGameState;
    let nextState: FeudGameState;
    try {
      nextState = applyFeudAction(curState, myTeam, me.id, parsed.data, Date.now());
    } catch (err) {
      return reply
        .code(400)
        .send({ error: err instanceof Error ? err.message : "Action rejected" });
    }

    let updatedRow: FeudMatchRow;
    if (nextState.phase === "finished" && nextState.winnerTeam) {
      updatedRow = await settleFinishedFeudMatch(
        db,
        row,
        nextState,
        nextState.winnerTeam,
        nextState.winReason ?? "points_victory",
      );
    } else {
      const [u] = await db
        .update(feudMatches)
        .set({ gameState: nextState, updatedAt: new Date() })
        .where(eq(feudMatches.id, row.id))
        .returning();
      updatedRow = u!;
    }

    // Track newly revealed Round 2/3/4/Sudden Death or Fast Money questions for all human players
    const newlyRevealedMain =
      nextState.round.questionId !== curState.round.questionId ? [nextState.round.questionId] : [];
    const newlyRevealedFm =
      !curState.fastMoney && nextState.fastMoney ? nextState.fastMoneyQuestionIds : [];
    if (newlyRevealedMain.length > 0 || newlyRevealedFm.length > 0) {
      await recordSeenQuestions(db, getAllHumanIds(updatedRow), newlyRevealedMain, newlyRevealedFm);
    }

    await notifyAllParticipants(db, hub, updatedRow);
    return reply.send({ match: await serializeFeudMatch(db, hub, updatedRow, me.id) });
  });

  // Execute ONE paced AI Bot step (called by client after realistic studio reaction delay!)
  app.post("/api/feud/matches/:id/bot-turn", async (request, reply) => {
    const me = await requireAuth(request, reply, db);
    if (!me) return;
    const { id } = request.params as { id: string };
    const [row] = await db.select().from(feudMatches).where(eq(feudMatches.id, id)).limit(1);
    if (!row || !row.isBotMatch || row.hostUserId !== me.id) {
      return reply.code(404).send({ error: "Bot match not found" });
    }
    if (row.status !== "playing" || !row.gameState) {
      return reply.send({ match: await serializeFeudMatch(db, hub, row, me.id) });
    }

    const curState = row.gameState as FeudGameState;
    const active = getActiveTurnActor(curState);
    const botCanAct = curState.phase === "face_off_buzz" || active.team === "team2";
    if (!botCanAct || curState.phase === "finished") {
      return reply.send({ match: await serializeFeudMatch(db, hub, row, me.id) });
    }

    const profile = (row.botProfile as FeudBotProfile | null) ?? "professional";
    const botAction = computeFeudBotAction(curState, profile, secureRandomFloat);
    if (!botAction) {
      return reply.send({ match: await serializeFeudMatch(db, hub, row, me.id) });
    }

    const nextState = applyFeudAction(curState, "team2", `bot:${profile}`, botAction, Date.now());

    let updatedRow: FeudMatchRow;
    if (nextState.phase === "finished" && nextState.winnerTeam) {
      updatedRow = await settleFinishedFeudMatch(
        db,
        row,
        nextState,
        nextState.winnerTeam,
        nextState.winReason ?? "points_victory",
      );
    } else {
      const [u] = await db
        .update(feudMatches)
        .set({ gameState: nextState, updatedAt: new Date() })
        .where(eq(feudMatches.id, row.id))
        .returning();
      updatedRow = u!;
    }

    const botNewMain =
      nextState.round.questionId !== curState.round.questionId ? [nextState.round.questionId] : [];
    const botNewFm =
      !curState.fastMoney && nextState.fastMoney ? nextState.fastMoneyQuestionIds : [];
    if (botNewMain.length > 0 || botNewFm.length > 0) {
      await recordSeenQuestions(db, getAllHumanIds(updatedRow), botNewMain, botNewFm);
    }

    return reply.send({ match: await serializeFeudMatch(db, hub, updatedRow, me.id) });
  });

  // Forfeit
  app.post("/api/feud/matches/:id/forfeit", async (request, reply) => {
    const me = await requireAuth(request, reply, db);
    if (!me) return;
    const { id } = request.params as { id: string };
    const [row] = await db.select().from(feudMatches).where(eq(feudMatches.id, id)).limit(1);
    if (!row || row.status !== "playing" || !row.gameState) {
      return reply.code(400).send({ error: "Match is not active" });
    }
    const myTeam = getUserTeam(row, me.id);
    if (!myTeam) return reply.code(403).send({ error: "Not in this show" });

    const winnerTeam: FeudTeam = myTeam === "team1" ? "team2" : "team1";
    const curState = row.gameState as FeudGameState;
    const finishedState: FeudGameState = {
      ...curState,
      phase: "finished",
      winnerTeam,
      winReason: "forfeit",
      hostCallout: `${me.username} forfeited — ${winnerTeam === "team1" ? curState.team1Name : curState.team2Name} wins the show!`,
      lastEvent: "game_over",
      eventSeq: curState.eventSeq + 1,
    };

    const settled = await settleFinishedFeudMatch(db, row, finishedState, winnerTeam, "forfeit");
    await notifyAllParticipants(db, hub, settled);
    return reply.send({ match: await serializeFeudMatch(db, hub, settled, me.id) });
  });

  // Play Again / Rematch
  app.post("/api/feud/matches/:id/rematch", async (request, reply) => {
    const me = await requireAuth(request, reply, db);
    if (!me) return;
    const { id } = request.params as { id: string };
    const [row] = await db.select().from(feudMatches).where(eq(feudMatches.id, id)).limit(1);
    if (!row || getUserTeam(row, me.id) === null) {
      return reply.code(404).send({ error: "Show not found" });
    }

    if (row.isBotMatch) {
      const profile = (row.botProfile as FeudBotProfile | null) ?? "professional";
      const botInfo = getFeudBotProfileInfo(profile);
      const seen = await loadCombinedSeenQuestions(db, [me.id]);
      const nextState = createInitialFeudState({
        mode: (row.mode as FeudMode) ?? DEFAULT_FEUD_MODE,
        team1Name: row.team1Name,
        team2Name: row.team2Name,
        team1Members: [{ userId: me.id, username: me.username, isBot: false }],
        team2Members: [{ userId: `bot:${profile}`, username: `${botInfo.name} (AI)`, isBot: true }],
        excludeMainQuestionIds: seen.mainIds,
        excludeFastMoneyIds: seen.fmIds,
        rng: secureRandomFloat,
      });
      await recordSeenQuestions(db, [me.id], [nextState.round.questionId], []);
      const [updated] = await db
        .update(feudMatches)
        .set({
          status: "playing",
          gameState: nextState,
          winnerTeam: null,
          winnerUserId: null,
          winReason: null,
          finishedAt: null,
          updatedAt: new Date(),
        })
        .where(eq(feudMatches.id, id))
        .returning();
      return reply.send({ match: await serializeFeudMatch(db, hub, updated!, me.id) });
    }

    const [updated] = await db
      .update(feudMatches)
      .set({
        status: "negotiating",
        p1Ready: false,
        p2Ready: false,
        gameState: null,
        winnerTeam: null,
        winnerUserId: null,
        winReason: null,
        finishedAt: null,
        updatedAt: new Date(),
      })
      .where(eq(feudMatches.id, id))
      .returning();
    await notifyAllParticipants(db, hub, updated!);
    return reply.send({ match: await serializeFeudMatch(db, hub, updated!, me.id) });
  });

  // Public Family Feud ELO Leaderboard
  app.get("/api/feud/leaderboard", async (_request, reply) => {
    const rows = await db
      .select({
        userId: feudStats.userId,
        username: users.username,
        elo: feudStats.elo,
        wins: feudStats.wins,
        losses: feudStats.losses,
        fastMoneyWins: feudStats.fastMoneyWins,
        totalPoints: feudStats.totalPoints,
        winStreak: feudStats.winStreak,
        bestStreak: feudStats.bestStreak,
        netProfit: feudStats.netProfit,
      })
      .from(feudStats)
      .innerJoin(users, eq(feudStats.userId, users.id))
      .orderBy(
        desc(feudStats.elo),
        desc(feudStats.wins),
        desc(feudStats.fastMoneyWins),
        desc(feudStats.updatedAt),
      )
      .limit(50);

    const leaderboard = rows.map((r, i) => {
      const games = r.wins + r.losses;
      return {
        rank: i + 1,
        ...r,
        gamesPlayed: games,
        winRate: games > 0 ? Math.round((r.wins / games) * 100) : 0,
        online: hub.isOnline(r.userId),
      };
    });

    return reply.send({ leaderboard });
  });
}
