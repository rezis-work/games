import { randomBytes } from "node:crypto";
import {
  type CasinoDatabase,
  type WordBattleMatchRow,
  and,
  desc,
  eq,
  friendships,
  inArray,
  ledgerEntries,
  or,
  users,
  wallets,
  wordBattleMatches,
  wordBattleStats,
} from "@casino/db";
import {
  type BotDifficulty,
  COIN_HINT_COST_MINOR,
  type HintType,
  type PublicWordBattleState,
  type TeamSide,
  type WordBattleMode,
  type WordBattleState,
  createLobbyState,
  evaluateNewAchievements,
  getRankForXp,
  needsTiebreakerNext,
  resolveModeDefaults,
  startRound,
  submitGuess,
  tickWordBattleState,
  toPublicWordBattleState,
  useHint,
} from "@casino/game-word-battle/logic";
import {
  type WordBattleCategory,
  type WordBattleDifficulty,
  type WordBattleLang,
  getIsoWeekKey,
  getUtcDateKey,
} from "@casino/game-word-battle/words";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { resolveAuthenticatedUser } from "../security.js";
import type { LiveBetHub } from "../ws.js";

const modeSchema = z.enum([
  "classic",
  "head_to_head",
  "speed",
  "hint_battle",
  "daily",
  "survival",
  "team",
  "sudden_death",
]);

const langSchema = z.enum(["en", "ka", "ru", "es"]);
const difficultySchema = z.enum(["easy", "medium", "hard", "expert"]);
const categorySchema = z.enum([
  "all",
  "animals",
  "food",
  "countries",
  "sports",
  "technology",
  "movies",
  "nature",
  "general",
]);
const botDifficultySchema = z.enum(["easy", "medium", "hard"]);
const hintTypeSchema = z.enum([
  "first_letter",
  "last_letter",
  "random_letter",
  "category",
  "definition",
  "vowel_count",
]);

const createMatchSchema = z.object({
  mode: modeSchema.default("classic"),
  language: langSchema.default("en"),
  difficulty: difficultySchema.default("medium"),
  category: categorySchema.default("all"),
  wordLength: z.number().int().min(4).max(7).optional(),
  maxAttempts: z.number().int().min(1).max(8).optional(),
  roundDurationSec: z.number().int().min(30).max(300).optional(),
  hintsPerPlayer: z.number().int().min(0).max(6).optional(),
  maxPlayers: z.number().int().min(1).max(8).optional(),
  totalRounds: z.number().int().min(1).max(5).optional(),
  isPublic: z.boolean().default(true),
  botCount: z.number().int().min(0).max(7).default(0),
  botDifficulty: botDifficultySchema.default("medium"),
  autoStart: z.boolean().default(false),
});

const quickMatchSchema = z.object({
  mode: modeSchema.default("classic"),
  language: langSchema.default("en"),
});

const dailySchema = z.object({
  language: langSchema.default("en"),
});

const joinCodeSchema = z.object({
  code: z.string().trim().min(4).max(12),
});

const guessSchema = z.object({
  word: z.string().trim().min(1).max(16),
});

const hintSchema = z.object({
  hintType: hintTypeSchema,
  useCoins: z.boolean().default(false),
});

const botManageSchema = z.object({
  action: z.enum(["add", "remove"]),
  difficulty: botDifficultySchema.default("medium"),
  botId: z.string().optional(),
});

const reactSchema = z.object({
  emoji: z.enum(["🔥", "🎯", "🤯", "👏", "😂", "⚡", "💀", "🏆"]),
});

const BOT_NAMES = [
  "LexiBot",
  "WordSmith AI",
  "CipherBot",
  "AlphaMind",
  "VocaBot",
  "RuneBot",
  "Syntax AI",
];

function generateRoomCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(6);
  let out = "";
  for (let i = 0; i < 6; i++) {
    out += alphabet[bytes[i]! % alphabet.length];
  }
  return out;
}

async function requireAuth(request: FastifyRequest, reply: FastifyReply, db: CasinoDatabase) {
  const user = await resolveAuthenticatedUser(db, request);
  if (!user) {
    reply.code(401).send({ error: "Authentication required" });
    return null;
  }
  return user;
}

export interface SerializedWordBattleMatch {
  readonly id: string;
  readonly roomCode: string;
  readonly hostUserId: string;
  readonly hostUsername: string;
  readonly isPublic: boolean;
  readonly isBotMatch: boolean;
  readonly status: string;
  readonly mode: WordBattleMode;
  readonly language: WordBattleLang;
  readonly difficulty: WordBattleDifficulty;
  readonly category: WordBattleCategory;
  readonly wordLength: number;
  readonly maxAttempts: number;
  readonly roundDurationSec: number;
  readonly hintsPerPlayer: number;
  readonly maxPlayers: number;
  readonly playerUserIds: readonly string[];
  readonly spectatorCount: number;
  readonly isHost: boolean;
  readonly isPlayer: boolean;
  readonly isSpectator: boolean;
  readonly canStart: boolean;
  readonly needsTiebreaker: boolean;
  readonly newlyUnlockedAchievements?: readonly string[];
  readonly xpAwarded?: number;
  readonly view: PublicWordBattleState;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly finishedAt: string | null;
}

function serializeMatch(
  row: WordBattleMatchRow,
  state: WordBattleState,
  hostUsername: string,
  viewerId: string | null,
  extras?: { newlyUnlockedAchievements?: readonly string[]; xpAwarded?: number },
): SerializedWordBattleMatch {
  const nowMs = Date.now();
  const isPlayer = viewerId ? state.players.some((p) => p.id === viewerId) : false;
  const isSpectator = viewerId
    ? !isPlayer && (row.spectatorUserIds ?? []).includes(viewerId)
    : false;
  const minToStart = state.settings.mode === "daily" || state.settings.mode === "survival" ? 1 : 2;

  return {
    id: row.id,
    roomCode: row.roomCode,
    hostUserId: row.hostUserId,
    hostUsername,
    isPublic: row.isPublic,
    isBotMatch: row.isBotMatch,
    status: row.status,
    mode: row.mode as WordBattleMode,
    language: row.language as WordBattleLang,
    difficulty: row.difficulty as WordBattleDifficulty,
    category: row.category as WordBattleCategory,
    wordLength: row.wordLength,
    maxAttempts: row.maxAttempts,
    roundDurationSec: row.roundDurationSec,
    hintsPerPlayer: row.hintsPerPlayer,
    maxPlayers: row.maxPlayers,
    playerUserIds: row.playerUserIds ?? [],
    spectatorCount: (row.spectatorUserIds ?? []).length,
    isHost: viewerId === row.hostUserId,
    isPlayer,
    isSpectator,
    canStart:
      viewerId === row.hostUserId && state.phase === "lobby" && state.players.length >= minToStart,
    needsTiebreaker: needsTiebreakerNext(state),
    newlyUnlockedAchievements: extras?.newlyUnlockedAchievements,
    xpAwarded: extras?.xpAwarded,
    view: toPublicWordBattleState(state, viewerId, nowMs),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
  };
}

async function resolveHostUsername(db: CasinoDatabase, hostUserId: string): Promise<string> {
  const [u] = await db
    .select({ username: users.username })
    .from(users)
    .where(eq(users.id, hostUserId))
    .limit(1);
  return u?.username ?? "Host";
}

async function broadcastMatchUpdate(
  hub: LiveBetHub,
  row: WordBattleMatchRow,
  state: WordBattleState,
  hostUsername: string,
): Promise<void> {
  const recipients = new Set<string>([
    row.hostUserId,
    ...(row.playerUserIds ?? []),
    ...(row.spectatorUserIds ?? []),
  ]);
  for (const uid of recipients) {
    const serialized = serializeMatch(row, state, hostUsername, uid);
    hub.sendToUser(uid, { type: "wb:update", match: serialized });
  }
}

async function settleFinishedMatchStats(
  db: CasinoDatabase,
  row: WordBattleMatchRow,
  state: WordBattleState,
): Promise<Map<string, { unlocked: string[]; xpAwarded: number }>> {
  const rewardMap = new Map<string, { unlocked: string[]; xpAwarded: number }>();
  const humanPlayers = state.players.filter((p) => !p.isBot);
  if (humanPlayers.length === 0) return rewardMap;

  const weekKey = getIsoWeekKey();
  const todayKey = state.dailyDateKey ?? getUtcDateKey();

  for (const p of humanPlayers) {
    await db.insert(wordBattleStats).values({ userId: p.id }).onConflictDoNothing();
    const [existing] = await db
      .select()
      .from(wordBattleStats)
      .where(eq(wordBattleStats.userId, p.id))
      .limit(1);
    if (!existing) continue;

    const won =
      state.settings.mode === "team"
        ? p.team !== undefined && p.team === state.matchWinnerTeam
        : state.matchWinnerId === p.id;

    // Count solved words & first-attempt solves across round history
    let solvedCount = 0;
    let firstAttemptCount = 0;
    for (const rh of state.roundHistory) {
      const pr = rh.results.find((r) => r.playerId === p.id);
      if (pr?.solved) {
        solvedCount++;
        if (pr.attempts === 1) firstAttemptCount++;
      }
    }

    const usedAnyHint = p.round.hintsUsed > 0;
    const isMultiPlayer = state.players.length >= 2;
    const nextWinStreak = won ? existing.winStreak + 1 : 0;
    const nextBestStreak = Math.max(existing.bestStreak, nextWinStreak);
    const nextSurvivalBest = Math.max(existing.bestSurvivalStreak, p.survivalStreak);

    const prevLangs = new Set<string>(existing.languagesWon ?? []);
    if (won) prevLangs.add(state.settings.language);

    const prevDailyDates = new Set<string>(existing.dailySolvedDates ?? []);
    const solvedDaily = state.settings.mode === "daily" && solvedCount > 0;
    if (solvedDaily) prevDailyDates.add(`${todayKey}:${state.settings.language}`);

    const unlocked = evaluateNewAchievements({
      existing: existing.achievements ?? [],
      won,
      mode: state.settings.mode,
      firstAttemptSolve: firstAttemptCount > 0,
      fastestSolveMs: p.fastestSolveMs,
      usedAnyHint,
      winStreak: nextWinStreak,
      languagesWonCount: prevLangs.size,
      survivalStreak: p.survivalStreak,
      solvedDaily,
    });

    const baseXp = (won ? 45 : 15) + Math.min(80, Math.round(p.totalScore * 0.4));
    const achievementXp = unlocked.length * 75;
    const totalXpGain = baseXp + achievementXp;

    const eloDelta = isMultiPlayer ? (won ? 22 : -12) : won ? 8 : 0;
    const nextElo = Math.max(800, existing.elo + eloDelta);
    const nextWeeklyScore =
      existing.weeklyResetKey === weekKey ? existing.weeklyScore + p.totalScore : p.totalScore;
    const nextFastest =
      p.fastestSolveMs !== null
        ? existing.fastestSolveMs !== null
          ? Math.min(existing.fastestSolveMs, p.fastestSolveMs)
          : p.fastestSolveMs
        : existing.fastestSolveMs;

    await db
      .update(wordBattleStats)
      .set({
        elo: nextElo,
        xp: existing.xp + totalXpGain,
        wins: existing.wins + (won ? 1 : 0),
        losses: existing.losses + (won ? 0 : 1),
        matchesPlayed: existing.matchesPlayed + 1,
        wordsSolved: existing.wordsSolved + solvedCount,
        firstAttemptSolves: existing.firstAttemptSolves + firstAttemptCount,
        totalScore: existing.totalScore + p.totalScore,
        weeklyScore: nextWeeklyScore,
        weeklyResetKey: weekKey,
        winStreak: nextWinStreak,
        bestStreak: nextBestStreak,
        bestSurvivalStreak: nextSurvivalBest,
        fastestSolveMs: nextFastest,
        languagesWon: Array.from(prevLangs),
        achievements: [...(existing.achievements ?? []), ...unlocked],
        dailySolvedDates: Array.from(prevDailyDates).slice(-60),
        updatedAt: new Date(),
      })
      .where(eq(wordBattleStats.userId, p.id));

    rewardMap.set(p.id, { unlocked, xpAwarded: totalXpGain });
  }

  return rewardMap;
}

async function persistAndMaybeTickMatch(
  db: CasinoDatabase,
  hub: LiveBetHub,
  row: WordBattleMatchRow,
): Promise<{
  row: WordBattleMatchRow;
  state: WordBattleState;
  rewards?: Map<string, { unlocked: string[]; xpAwarded: number }>;
}> {
  const currentState = row.gameState as WordBattleState;
  if (!currentState || currentState.phase !== "playing") {
    return { row, state: currentState };
  }

  const ticked = tickWordBattleState(currentState, Date.now());
  if (!ticked.changed) {
    return { row, state: currentState };
  }

  const justFinished = ticked.state.phase === "finished" && row.status !== "finished";
  const nextStatus = ticked.state.phase;
  const now = new Date();

  const [updated] = await db
    .update(wordBattleMatches)
    .set({
      status: nextStatus,
      gameState: ticked.state,
      winnerUserId: ticked.state.matchWinnerId,
      winnerTeam: ticked.state.matchWinnerTeam,
      updatedAt: now,
      finishedAt: justFinished ? now : row.finishedAt,
    })
    .where(eq(wordBattleMatches.id, row.id))
    .returning();

  const finalRow = updated ?? row;
  let rewards: Map<string, { unlocked: string[]; xpAwarded: number }> | undefined;
  if (justFinished) {
    rewards = await settleFinishedMatchStats(db, finalRow, ticked.state);
  }

  const hostName = await resolveHostUsername(db, finalRow.hostUserId);
  await broadcastMatchUpdate(hub, finalRow, ticked.state, hostName);
  return { row: finalRow, state: ticked.state, rewards };
}

export function registerWordBattleRoutes(
  app: FastifyInstance,
  db: CasinoDatabase,
  hub: LiveBetHub,
): void {
  // ── GET /api/word-battle/overview ────────────────────────────────────────
  app.get("/api/word-battle/overview", async (request, reply) => {
    const user = await resolveAuthenticatedUser(db, request);
    const query = request.query as { scope?: string };
    const scope = query.scope === "weekly" || query.scope === "friends" ? query.scope : "global";
    const weekKey = getIsoWeekKey();
    const todayKey = getUtcDateKey();

    // 1. Player profile & stats
    let profile: {
      userId: string;
      username: string;
      elo: number;
      xp: number;
      rank: ReturnType<typeof getRankForXp>;
      wins: number;
      losses: number;
      matchesPlayed: number;
      wordsSolved: number;
      firstAttemptSolves: number;
      totalScore: number;
      weeklyScore: number;
      winStreak: number;
      bestStreak: number;
      bestSurvivalStreak: number;
      fastestSolveMs: number | null;
      languagesWon: string[];
      achievements: string[];
      dailySolvedToday: string[];
    } | null = null;

    if (user) {
      await db.insert(wordBattleStats).values({ userId: user.id }).onConflictDoNothing();
      const [s] = await db
        .select()
        .from(wordBattleStats)
        .where(eq(wordBattleStats.userId, user.id))
        .limit(1);
      if (s) {
        const solvedToday = (s.dailySolvedDates ?? [])
          .filter((d) => d.startsWith(`${todayKey}:`))
          .map((d) => d.split(":")[1] ?? "");
        profile = {
          userId: user.id,
          username: user.username,
          elo: s.elo,
          xp: s.xp,
          rank: getRankForXp(s.xp),
          wins: s.wins,
          losses: s.losses,
          matchesPlayed: s.matchesPlayed,
          wordsSolved: s.wordsSolved,
          firstAttemptSolves: s.firstAttemptSolves,
          totalScore: s.totalScore,
          weeklyScore: s.weeklyResetKey === weekKey ? s.weeklyScore : 0,
          winStreak: s.winStreak,
          bestStreak: s.bestStreak,
          bestSurvivalStreak: s.bestSurvivalStreak,
          fastestSolveMs: s.fastestSolveMs,
          languagesWon: s.languagesWon ?? [],
          achievements: s.achievements ?? [],
          dailySolvedToday: solvedToday,
        };
      }
    }

    // 2. Open lobbies & live matches to spectate
    const recentPublic = await db
      .select({
        match: wordBattleMatches,
        hostUsername: users.username,
      })
      .from(wordBattleMatches)
      .innerJoin(users, eq(wordBattleMatches.hostUserId, users.id))
      .where(
        and(
          eq(wordBattleMatches.isPublic, true),
          inArray(wordBattleMatches.status, ["lobby", "playing", "round_over"]),
        ),
      )
      .orderBy(desc(wordBattleMatches.updatedAt))
      .limit(24);

    const openRooms = recentPublic
      .filter((r) => r.match.status === "lobby")
      .map((r) => {
        const gs = r.match.gameState as WordBattleState | null;
        return {
          id: r.match.id,
          roomCode: r.match.roomCode,
          hostUsername: r.hostUsername,
          mode: r.match.mode,
          language: r.match.language,
          difficulty: r.match.difficulty,
          category: r.match.category,
          wordLength: r.match.wordLength,
          playerCount: gs?.players.length ?? (r.match.playerUserIds ?? []).length,
          maxPlayers: r.match.maxPlayers,
          status: r.match.status,
          createdAt: r.match.createdAt.toISOString(),
        };
      });

    const liveRooms = recentPublic
      .filter((r) => r.match.status === "playing" || r.match.status === "round_over")
      .map((r) => {
        const gs = r.match.gameState as WordBattleState | null;
        return {
          id: r.match.id,
          roomCode: r.match.roomCode,
          hostUsername: r.hostUsername,
          mode: r.match.mode,
          language: r.match.language,
          wordLength: r.match.wordLength,
          roundNumber: gs?.roundNumber ?? 1,
          playerCount: gs?.players.length ?? 0,
          spectatorCount: (r.match.spectatorUserIds ?? []).length,
          status: r.match.status,
        };
      });

    // 3. User's recent match history
    let matchHistory: {
      id: string;
      roomCode: string;
      mode: string;
      language: string;
      status: string;
      wordLength: number;
      playerCount: number;
      myScore: number;
      won: boolean;
      secretWords: string[];
      finishedAt: string | null;
      createdAt: string;
    }[] = [];

    if (user) {
      const recentMatches = await db
        .select()
        .from(wordBattleMatches)
        .orderBy(desc(wordBattleMatches.updatedAt))
        .limit(60);

      matchHistory = recentMatches
        .filter((m) => (m.playerUserIds ?? []).includes(user.id))
        .slice(0, 15)
        .map((m) => {
          const gs = m.gameState as WordBattleState | null;
          const me = gs?.players.find((p) => p.id === user.id);
          const won =
            m.status === "finished" &&
            (m.mode === "team"
              ? me?.team !== undefined && me.team === m.winnerTeam
              : m.winnerUserId === user.id);
          return {
            id: m.id,
            roomCode: m.roomCode,
            mode: m.mode,
            language: m.language,
            status: m.status,
            wordLength: m.wordLength,
            playerCount: gs?.players.length ?? (m.playerUserIds ?? []).length,
            myScore: me?.totalScore ?? 0,
            won,
            secretWords:
              m.status === "finished" ? (gs?.roundHistory ?? []).map((rh) => rh.secretWord) : [],
            finishedAt: m.finishedAt ? m.finishedAt.toISOString() : null,
            createdAt: m.createdAt.toISOString(),
          };
        });
    }

    // 4. Leaderboard (Global / Weekly / Friends)
    let friendIds: string[] | null = null;
    if (scope === "friends" && user) {
      const fRows = await db
        .select()
        .from(friendships)
        .where(
          and(
            eq(friendships.status, "accepted"),
            or(eq(friendships.requesterId, user.id), eq(friendships.addresseeId, user.id)),
          ),
        );
      friendIds = [
        user.id,
        ...fRows.map((f) => (f.requesterId === user.id ? f.addresseeId : f.requesterId)),
      ];
    }

    const lbQuery = db
      .select({
        userId: wordBattleStats.userId,
        username: users.username,
        elo: wordBattleStats.elo,
        xp: wordBattleStats.xp,
        wins: wordBattleStats.wins,
        losses: wordBattleStats.losses,
        wordsSolved: wordBattleStats.wordsSolved,
        totalScore: wordBattleStats.totalScore,
        weeklyScore: wordBattleStats.weeklyScore,
        weeklyResetKey: wordBattleStats.weeklyResetKey,
        bestStreak: wordBattleStats.bestStreak,
        fastestSolveMs: wordBattleStats.fastestSolveMs,
      })
      .from(wordBattleStats)
      .innerJoin(users, eq(wordBattleStats.userId, users.id));

    const rawLb =
      scope === "friends" && friendIds
        ? await lbQuery.where(inArray(wordBattleStats.userId, friendIds)).limit(30)
        : scope === "weekly"
          ? await lbQuery
              .where(eq(wordBattleStats.weeklyResetKey, weekKey))
              .orderBy(desc(wordBattleStats.weeklyScore), desc(wordBattleStats.elo))
              .limit(30)
          : await lbQuery
              .orderBy(
                desc(wordBattleStats.elo),
                desc(wordBattleStats.xp),
                desc(wordBattleStats.updatedAt),
              )
              .limit(30);

    const leaderboard = rawLb
      .map((row) => ({
        userId: row.userId,
        username: row.username,
        online: hub.isOnline(row.userId),
        elo: row.elo,
        xp: row.xp,
        rank: getRankForXp(row.xp),
        wins: row.wins,
        losses: row.losses,
        wordsSolved: row.wordsSolved,
        totalScore: row.totalScore,
        weeklyScore: row.weeklyResetKey === weekKey ? row.weeklyScore : 0,
        bestStreak: row.bestStreak,
        fastestSolveMs: row.fastestSolveMs,
      }))
      .sort((a, b) =>
        scope === "weekly"
          ? b.weeklyScore - a.weeklyScore || b.elo - a.elo
          : b.elo - a.elo || b.xp - a.xp,
      );

    return reply.send({
      todayDateKey: todayKey,
      weekKey,
      scope,
      profile,
      openRooms,
      liveRooms,
      matchHistory,
      leaderboard,
    });
  });

  // ── POST /api/word-battle/matches (Create Custom / Private / Bot Room) ──
  app.post("/api/word-battle/matches", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const parsed = createMatchSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid match settings" });
    }

    const d = parsed.data;
    const settings = resolveModeDefaults(d.mode, {
      language: d.language,
      difficulty: d.difficulty,
      category: d.category,
      wordLength: d.wordLength,
      maxAttempts: d.maxAttempts,
      roundDurationSec: d.roundDurationSec,
      hintsPerPlayer: d.hintsPerPlayer,
      maxPlayers: d.maxPlayers,
      totalRounds: d.totalRounds,
    });

    const maxBots = Math.max(0, settings.maxPlayers - 1);
    const botCount = Math.min(d.botCount, maxBots);
    const bots = Array.from({ length: botCount }, (_, idx) => ({
      id: `bot-${idx + 1}-${randomBytes(3).toString("hex")}`,
      username: BOT_NAMES[idx % BOT_NAMES.length]!,
      isBot: true as const,
      botDifficulty: d.botDifficulty as BotDifficulty,
    }));

    let state = createLobbyState(settings, { id: user.id, username: user.username }, bots);
    const shouldStart =
      d.autoStart ||
      d.mode === "daily" ||
      (d.mode === "survival" && botCount === 0 && !d.isPublic) ||
      (botCount > 0 && d.autoStart);

    if (shouldStart && (state.players.length >= 2 || d.mode === "survival" || d.mode === "daily")) {
      state = startRound(state, Date.now());
    }

    await db.insert(wordBattleStats).values({ userId: user.id }).onConflictDoNothing();

    const [created] = await db
      .insert(wordBattleMatches)
      .values({
        roomCode: generateRoomCode(),
        hostUserId: user.id,
        isPublic: d.isPublic,
        isBotMatch: botCount > 0,
        status: state.phase,
        mode: settings.mode,
        language: settings.language,
        difficulty: settings.difficulty,
        category: settings.category,
        wordLength: settings.wordLength,
        maxAttempts: settings.maxAttempts,
        roundDurationSec: settings.roundDurationSec,
        hintsPerPlayer: settings.hintsPerPlayer,
        maxPlayers: settings.maxPlayers,
        playerUserIds: [user.id],
        spectatorUserIds: [],
        gameState: state,
        dailyDateKey: state.dailyDateKey ?? null,
      })
      .returning();

    const serialized = serializeMatch(created!, state, user.username, user.id);
    return reply.code(201).send({ match: serialized });
  });

  // ── POST /api/word-battle/quick-match ────────────────────────────────────
  app.post("/api/word-battle/quick-match", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const parsed = quickMatchSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: "Invalid quick-match options" });
    const { mode, language } = parsed.data;

    // Search for an open public lobby with available seats
    const candidates = await db
      .select()
      .from(wordBattleMatches)
      .where(
        and(
          eq(wordBattleMatches.isPublic, true),
          eq(wordBattleMatches.status, "lobby"),
          eq(wordBattleMatches.mode, mode),
          eq(wordBattleMatches.language, language),
        ),
      )
      .orderBy(desc(wordBattleMatches.updatedAt))
      .limit(10);

    for (const row of candidates) {
      const gs = row.gameState as WordBattleState | null;
      if (!gs || gs.phase !== "lobby") continue;
      if (gs.players.some((p) => p.id === user.id)) {
        const hostName = await resolveHostUsername(db, row.hostUserId);
        return reply.send({
          match: serializeMatch(row, gs, hostName, user.id),
          joinedExisting: true,
        });
      }
      if (gs.players.length < gs.settings.maxPlayers) {
        const nextPlayers = [
          ...gs.players,
          {
            id: user.id,
            username: user.username,
            isBot: false,
            team:
              gs.settings.mode === "team"
                ? ((gs.players.filter((p) => p.team === "A").length <=
                  gs.players.filter((p) => p.team === "B").length
                    ? "A"
                    : "B") as TeamSide)
                : undefined,
            totalScore: 0,
            roundsWon: 0,
            survivalStreak: 0,
            survivalAlive: true,
            totalRemainingSec: 0,
            fastestSolveMs: null,
            round: {
              guesses: [],
              solved: false,
              eliminated: false,
              solveAttempt: null,
              solveTimeMs: null,
              remainingSecOnSolve: 0,
              hintsUsed: 0,
              freeHintsUsed: 0,
              coinHintsUsed: 0,
              hints: [],
              roundScore: 0,
              basePoints: 0,
              timeBonus: 0,
              hintPenalty: 0,
            },
          },
        ];
        const nextState: WordBattleState = { ...gs, players: nextPlayers, seq: gs.seq + 1 };
        const nextIds = Array.from(new Set([...(row.playerUserIds ?? []), user.id]));
        const [updated] = await db
          .update(wordBattleMatches)
          .set({
            playerUserIds: nextIds,
            gameState: nextState,
            updatedAt: new Date(),
          })
          .where(eq(wordBattleMatches.id, row.id))
          .returning();
        const hostName = await resolveHostUsername(db, row.hostUserId);
        await broadcastMatchUpdate(hub, updated!, nextState, hostName);
        return reply.send({
          match: serializeMatch(updated!, nextState, hostName, user.id),
          joinedExisting: true,
        });
      }
    }

    // No open room found — create a public lobby waiting for opponents!
    const settings = resolveModeDefaults(mode, { language });
    const state = createLobbyState(settings, { id: user.id, username: user.username });
    await db.insert(wordBattleStats).values({ userId: user.id }).onConflictDoNothing();
    const [created] = await db
      .insert(wordBattleMatches)
      .values({
        roomCode: generateRoomCode(),
        hostUserId: user.id,
        isPublic: true,
        isBotMatch: false,
        status: "lobby",
        mode: settings.mode,
        language: settings.language,
        difficulty: settings.difficulty,
        category: settings.category,
        wordLength: settings.wordLength,
        maxAttempts: settings.maxAttempts,
        roundDurationSec: settings.roundDurationSec,
        hintsPerPlayer: settings.hintsPerPlayer,
        maxPlayers: settings.maxPlayers,
        playerUserIds: [user.id],
        spectatorUserIds: [],
        gameState: state,
      })
      .returning();

    return reply.code(201).send({
      match: serializeMatch(created!, state, user.username, user.id),
      joinedExisting: false,
    });
  });

  // ── POST /api/word-battle/daily (Today's Shared Global Word!) ───────────
  app.post("/api/word-battle/daily", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const parsed = dailySchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: "Invalid language" });
    const { language } = parsed.data;
    const todayKey = getUtcDateKey();

    // Check if user already started today's daily in this language
    const existingRows = await db
      .select()
      .from(wordBattleMatches)
      .where(
        and(
          eq(wordBattleMatches.hostUserId, user.id),
          eq(wordBattleMatches.mode, "daily"),
          eq(wordBattleMatches.language, language),
          eq(wordBattleMatches.dailyDateKey, todayKey),
        ),
      )
      .orderBy(desc(wordBattleMatches.createdAt))
      .limit(1);

    if (existingRows[0]) {
      const ticked = await persistAndMaybeTickMatch(db, hub, existingRows[0]);
      return reply.send({
        match: serializeMatch(ticked.row, ticked.state, user.username, user.id),
        resumed: true,
      });
    }

    const settings = resolveModeDefaults("daily", { language });
    let state = createLobbyState(settings, { id: user.id, username: user.username });
    state = { ...state, dailyDateKey: todayKey };
    state = startRound(state, Date.now());

    await db.insert(wordBattleStats).values({ userId: user.id }).onConflictDoNothing();
    const [created] = await db
      .insert(wordBattleMatches)
      .values({
        roomCode: generateRoomCode(),
        hostUserId: user.id,
        isPublic: false,
        isBotMatch: false,
        status: "playing",
        mode: "daily",
        language,
        difficulty: settings.difficulty,
        category: "all",
        wordLength: 5,
        maxAttempts: 6,
        roundDurationSec: settings.roundDurationSec,
        hintsPerPlayer: settings.hintsPerPlayer,
        maxPlayers: 1,
        playerUserIds: [user.id],
        spectatorUserIds: [],
        gameState: state,
        dailyDateKey: todayKey,
      })
      .returning();

    return reply.code(201).send({
      match: serializeMatch(created!, state, user.username, user.id),
      resumed: false,
    });
  });

  // ── POST /api/word-battle/join-code (Private Room Invite Code) ──────────
  app.post("/api/word-battle/join-code", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const parsed = joinCodeSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: "Enter a valid room code" });
    const code = parsed.data.code.toUpperCase();

    const [row] = await db
      .select()
      .from(wordBattleMatches)
      .where(eq(wordBattleMatches.roomCode, code))
      .limit(1);

    if (!row) {
      return reply.code(404).send({ error: `Room "${code}" not found` });
    }

    const gs = row.gameState as WordBattleState;
    const hostName = await resolveHostUsername(db, row.hostUserId);

    // Already in room?
    if (gs.players.some((p) => p.id === user.id)) {
      return reply.send({ match: serializeMatch(row, gs, hostName, user.id) });
    }

    // If lobby has space, join as player; otherwise join as spectator!
    if (gs.phase === "lobby" && gs.players.length < gs.settings.maxPlayers) {
      const teamA = gs.players.filter((p) => p.team === "A").length;
      const teamB = gs.players.filter((p) => p.team === "B").length;
      const nextState: WordBattleState = {
        ...gs,
        players: [
          ...gs.players,
          {
            id: user.id,
            username: user.username,
            isBot: false,
            team: gs.settings.mode === "team" ? (teamA <= teamB ? "A" : "B") : undefined,
            totalScore: 0,
            roundsWon: 0,
            survivalStreak: 0,
            survivalAlive: true,
            totalRemainingSec: 0,
            fastestSolveMs: null,
            round: {
              guesses: [],
              solved: false,
              eliminated: false,
              solveAttempt: null,
              solveTimeMs: null,
              remainingSecOnSolve: 0,
              hintsUsed: 0,
              freeHintsUsed: 0,
              coinHintsUsed: 0,
              hints: [],
              roundScore: 0,
              basePoints: 0,
              timeBonus: 0,
              hintPenalty: 0,
            },
          },
        ],
        seq: gs.seq + 1,
      };
      const nextIds = Array.from(new Set([...(row.playerUserIds ?? []), user.id]));
      const [updated] = await db
        .update(wordBattleMatches)
        .set({ playerUserIds: nextIds, gameState: nextState, updatedAt: new Date() })
        .where(eq(wordBattleMatches.id, row.id))
        .returning();
      await broadcastMatchUpdate(hub, updated!, nextState, hostName);
      return reply.send({ match: serializeMatch(updated!, nextState, hostName, user.id) });
    }

    // Add as spectator
    const nextSpecs = Array.from(new Set([...(row.spectatorUserIds ?? []), user.id]));
    const [updated] = await db
      .update(wordBattleMatches)
      .set({ spectatorUserIds: nextSpecs, updatedAt: new Date() })
      .where(eq(wordBattleMatches.id, row.id))
      .returning();
    await broadcastMatchUpdate(hub, updated!, gs, hostName);
    return reply.send({ match: serializeMatch(updated!, gs, hostName, user.id) });
  });

  // ── GET /api/word-battle/matches/:id ────────────────────────────────────
  app.get("/api/word-battle/matches/:id", async (request, reply) => {
    const user = await resolveAuthenticatedUser(db, request);
    const { id } = request.params as { id: string };
    if (!z.string().uuid().safeParse(id).success) {
      return reply.code(400).send({ error: "Invalid match id" });
    }

    const [row] = await db
      .select()
      .from(wordBattleMatches)
      .where(eq(wordBattleMatches.id, id))
      .limit(1);
    if (!row) return reply.code(404).send({ error: "Match not found" });

    const ticked = await persistAndMaybeTickMatch(db, hub, row);
    const hostName = await resolveHostUsername(db, ticked.row.hostUserId);
    const myReward = user ? ticked.rewards?.get(user.id) : undefined;
    return reply.send({
      match: serializeMatch(ticked.row, ticked.state, hostName, user?.id ?? null, {
        newlyUnlockedAchievements: myReward?.unlocked,
        xpAwarded: myReward?.xpAwarded,
      }),
    });
  });

  // ── POST /api/word-battle/matches/:id/join ──────────────────────────────
  app.post("/api/word-battle/matches/:id/join", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const { id } = request.params as { id: string };
    if (!z.string().uuid().safeParse(id).success) {
      return reply.code(400).send({ error: "Invalid match id" });
    }

    const [row] = await db
      .select()
      .from(wordBattleMatches)
      .where(eq(wordBattleMatches.id, id))
      .limit(1);
    if (!row) return reply.code(404).send({ error: "Match not found" });

    const gs = row.gameState as WordBattleState;
    const hostName = await resolveHostUsername(db, row.hostUserId);

    if (gs.players.some((p) => p.id === user.id)) {
      return reply.send({ match: serializeMatch(row, gs, hostName, user.id) });
    }
    if (gs.phase !== "lobby") {
      return reply.code(400).send({ error: "Match already started — join as Spectator instead!" });
    }
    if (gs.players.length >= gs.settings.maxPlayers) {
      return reply.code(400).send({ error: "Room is full" });
    }

    const body = (request.body ?? {}) as { team?: TeamSide };
    const teamA = gs.players.filter((p) => p.team === "A").length;
    const teamB = gs.players.filter((p) => p.team === "B").length;
    const team: TeamSide | undefined =
      gs.settings.mode === "team"
        ? body.team === "A" || body.team === "B"
          ? body.team
          : teamA <= teamB
            ? "A"
            : "B"
        : undefined;

    const nextState: WordBattleState = {
      ...gs,
      players: [
        ...gs.players,
        {
          id: user.id,
          username: user.username,
          isBot: false,
          team,
          totalScore: 0,
          roundsWon: 0,
          survivalStreak: 0,
          survivalAlive: true,
          totalRemainingSec: 0,
          fastestSolveMs: null,
          round: {
            guesses: [],
            solved: false,
            eliminated: false,
            solveAttempt: null,
            solveTimeMs: null,
            remainingSecOnSolve: 0,
            hintsUsed: 0,
            freeHintsUsed: 0,
            coinHintsUsed: 0,
            hints: [],
            roundScore: 0,
            basePoints: 0,
            timeBonus: 0,
            hintPenalty: 0,
          },
        },
      ],
      seq: gs.seq + 1,
    };

    const nextIds = Array.from(new Set([...(row.playerUserIds ?? []), user.id]));
    const nextSpecs = (row.spectatorUserIds ?? []).filter((sid) => sid !== user.id);
    const [updated] = await db
      .update(wordBattleMatches)
      .set({
        playerUserIds: nextIds,
        spectatorUserIds: nextSpecs,
        gameState: nextState,
        updatedAt: new Date(),
      })
      .where(eq(wordBattleMatches.id, row.id))
      .returning();

    await broadcastMatchUpdate(hub, updated!, nextState, hostName);
    return reply.send({ match: serializeMatch(updated!, nextState, hostName, user.id) });
  });

  // ── POST /api/word-battle/matches/:id/spectate ──────────────────────────
  app.post("/api/word-battle/matches/:id/spectate", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const { id } = request.params as { id: string };
    if (!z.string().uuid().safeParse(id).success) {
      return reply.code(400).send({ error: "Invalid match id" });
    }

    const [row] = await db
      .select()
      .from(wordBattleMatches)
      .where(eq(wordBattleMatches.id, id))
      .limit(1);
    if (!row) return reply.code(404).send({ error: "Match not found" });

    const gs = row.gameState as WordBattleState;
    const hostName = await resolveHostUsername(db, row.hostUserId);
    if (gs.players.some((p) => p.id === user.id)) {
      return reply.send({ match: serializeMatch(row, gs, hostName, user.id) });
    }

    const nextSpecs = Array.from(new Set([...(row.spectatorUserIds ?? []), user.id]));
    const [updated] = await db
      .update(wordBattleMatches)
      .set({ spectatorUserIds: nextSpecs, updatedAt: new Date() })
      .where(eq(wordBattleMatches.id, row.id))
      .returning();

    await broadcastMatchUpdate(hub, updated!, gs, hostName);
    return reply.send({ match: serializeMatch(updated!, gs, hostName, user.id) });
  });

  // ── POST /api/word-battle/matches/:id/team (Team Battle switch) ─────────
  app.post("/api/word-battle/matches/:id/team", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const { id } = request.params as { id: string };
    const body = z.object({ team: z.enum(["A", "B"]) }).safeParse(request.body ?? {});
    if (!body.success) return reply.code(400).send({ error: "Invalid team" });

    const [row] = await db
      .select()
      .from(wordBattleMatches)
      .where(eq(wordBattleMatches.id, id))
      .limit(1);
    if (!row) return reply.code(404).send({ error: "Match not found" });

    const gs = row.gameState as WordBattleState;
    if (gs.phase !== "lobby" || gs.settings.mode !== "team") {
      return reply
        .code(400)
        .send({ error: "Team switching is only available in Team Battle lobby" });
    }

    const nextState: WordBattleState = {
      ...gs,
      players: gs.players.map((p) => (p.id === user.id ? { ...p, team: body.data.team } : p)),
      seq: gs.seq + 1,
    };

    const [updated] = await db
      .update(wordBattleMatches)
      .set({ gameState: nextState, updatedAt: new Date() })
      .where(eq(wordBattleMatches.id, row.id))
      .returning();

    const hostName = await resolveHostUsername(db, row.hostUserId);
    await broadcastMatchUpdate(hub, updated!, nextState, hostName);
    return reply.send({ match: serializeMatch(updated!, nextState, hostName, user.id) });
  });

  // ── POST /api/word-battle/matches/:id/bot (Add/Remove AI Bot in Lobby) ──
  app.post("/api/word-battle/matches/:id/bot", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const { id } = request.params as { id: string };
    const parsed = botManageSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: "Invalid bot request" });

    const [row] = await db
      .select()
      .from(wordBattleMatches)
      .where(eq(wordBattleMatches.id, id))
      .limit(1);
    if (!row) return reply.code(404).send({ error: "Match not found" });
    if (row.hostUserId !== user.id) {
      return reply.code(403).send({ error: "Only the room host can manage AI opponents" });
    }

    const gs = row.gameState as WordBattleState;
    if (gs.phase !== "lobby") {
      return reply.code(400).send({ error: "Cannot change bots after match starts" });
    }

    let nextPlayers = [...gs.players];
    if (parsed.data.action === "add") {
      if (nextPlayers.length >= gs.settings.maxPlayers) {
        return reply.code(400).send({ error: "Room is full" });
      }
      const botIdx = nextPlayers.filter((p) => p.isBot).length;
      const teamA = nextPlayers.filter((p) => p.team === "A").length;
      const teamB = nextPlayers.filter((p) => p.team === "B").length;
      nextPlayers.push({
        id: `bot-${botIdx + 1}-${randomBytes(3).toString("hex")}`,
        username: `${BOT_NAMES[botIdx % BOT_NAMES.length]!} (${parsed.data.difficulty.toUpperCase()})`,
        isBot: true,
        botDifficulty: parsed.data.difficulty,
        team: gs.settings.mode === "team" ? (teamA <= teamB ? "A" : "B") : undefined,
        totalScore: 0,
        roundsWon: 0,
        survivalStreak: 0,
        survivalAlive: true,
        totalRemainingSec: 0,
        fastestSolveMs: null,
        round: {
          guesses: [],
          solved: false,
          eliminated: false,
          solveAttempt: null,
          solveTimeMs: null,
          remainingSecOnSolve: 0,
          hintsUsed: 0,
          freeHintsUsed: 0,
          coinHintsUsed: 0,
          hints: [],
          roundScore: 0,
          basePoints: 0,
          timeBonus: 0,
          hintPenalty: 0,
        },
      });
    } else {
      const targetId = parsed.data.botId;
      if (targetId) {
        nextPlayers = nextPlayers.filter((p) => !(p.isBot && p.id === targetId));
      } else {
        const lastBotIdx = [...nextPlayers].reverse().findIndex((p) => p.isBot);
        if (lastBotIdx >= 0) {
          nextPlayers.splice(nextPlayers.length - 1 - lastBotIdx, 1);
        }
      }
    }

    const nextState: WordBattleState = { ...gs, players: nextPlayers, seq: gs.seq + 1 };
    const [updated] = await db
      .update(wordBattleMatches)
      .set({
        isBotMatch: nextPlayers.some((p) => p.isBot),
        gameState: nextState,
        updatedAt: new Date(),
      })
      .where(eq(wordBattleMatches.id, row.id))
      .returning();

    const hostName = await resolveHostUsername(db, row.hostUserId);
    await broadcastMatchUpdate(hub, updated!, nextState, hostName);
    return reply.send({ match: serializeMatch(updated!, nextState, hostName, user.id) });
  });

  // ── POST /api/word-battle/matches/:id/start ─────────────────────────────
  app.post("/api/word-battle/matches/:id/start", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const { id } = request.params as { id: string };

    const [row] = await db
      .select()
      .from(wordBattleMatches)
      .where(eq(wordBattleMatches.id, id))
      .limit(1);
    if (!row) return reply.code(404).send({ error: "Match not found" });
    if (row.hostUserId !== user.id) {
      return reply.code(403).send({ error: "Only the room host can start the match" });
    }

    const gs = row.gameState as WordBattleState;
    if (gs.phase !== "lobby") {
      return reply.code(400).send({ error: "Match already started" });
    }
    const minPlayers = gs.settings.mode === "survival" || gs.settings.mode === "daily" ? 1 : 2;
    if (gs.players.length < minPlayers) {
      return reply.code(400).send({ error: "Add a friend or AI Bot to start the match" });
    }

    const started = startRound(gs, Date.now());
    const [updated] = await db
      .update(wordBattleMatches)
      .set({ status: "playing", gameState: started, updatedAt: new Date() })
      .where(eq(wordBattleMatches.id, row.id))
      .returning();

    const hostName = await resolveHostUsername(db, row.hostUserId);
    await broadcastMatchUpdate(hub, updated!, started, hostName);
    return reply.send({ match: serializeMatch(updated!, started, hostName, user.id) });
  });

  // ── POST /api/word-battle/matches/:id/guess ─────────────────────────────
  app.post("/api/word-battle/matches/:id/guess", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const { id } = request.params as { id: string };
    const parsed = guessSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: "Invalid guess" });

    const [row] = await db
      .select()
      .from(wordBattleMatches)
      .where(eq(wordBattleMatches.id, id))
      .limit(1);
    if (!row) return reply.code(404).send({ error: "Match not found" });

    // Tick any due bots or timer first
    const pre = await persistAndMaybeTickMatch(db, hub, row);
    const res = submitGuess(pre.state, user.id, parsed.data.word, Date.now());
    if (!res.ok) {
      return reply.code(400).send({ error: res.error });
    }

    const justFinished = res.state.phase === "finished" && pre.row.status !== "finished";
    const now = new Date();
    const [updated] = await db
      .update(wordBattleMatches)
      .set({
        status: res.state.phase,
        gameState: res.state,
        winnerUserId: res.state.matchWinnerId,
        winnerTeam: res.state.matchWinnerTeam,
        updatedAt: now,
        finishedAt: justFinished ? now : pre.row.finishedAt,
      })
      .where(eq(wordBattleMatches.id, row.id))
      .returning();

    let rewards: Map<string, { unlocked: string[]; xpAwarded: number }> | undefined;
    if (justFinished) {
      rewards = await settleFinishedMatchStats(db, updated!, res.state);
    }

    const hostName = await resolveHostUsername(db, row.hostUserId);
    await broadcastMatchUpdate(hub, updated!, res.state, hostName);

    const myReward = rewards?.get(user.id);
    return reply.send({
      tiles: res.tiles,
      solved: res.solved,
      match: serializeMatch(updated!, res.state, hostName, user.id, {
        newlyUnlockedAchievements: myReward?.unlocked,
        xpAwarded: myReward?.xpAwarded,
      }),
    });
  });

  // ── POST /api/word-battle/matches/:id/hint (6 Hint Types + Virtual Coins)
  app.post("/api/word-battle/matches/:id/hint", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const { id } = request.params as { id: string };
    const parsed = hintSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: "Invalid hint type" });

    const [row] = await db
      .select()
      .from(wordBattleMatches)
      .where(eq(wordBattleMatches.id, id))
      .limit(1);
    if (!row) return reply.code(404).send({ error: "Match not found" });

    const gs = row.gameState as WordBattleState;
    const hintRes = useHint(gs, user.id, parsed.data.hintType as HintType, {
      allowCoinPurchase: parsed.data.useCoins,
    });
    if (!hintRes.ok) {
      return reply.code(400).send({
        error: hintRes.error,
        requiresCoins: hintRes.requiresCoins ?? false,
        coinCost: COIN_HINT_COST_MINOR,
      });
    }

    // If extra hint was unlocked with virtual coins, deduct from wallet safely!
    if (hintRes.usedCoins) {
      const [wallet] = await db.select().from(wallets).where(eq(wallets.userId, user.id)).limit(1);
      if (!wallet || wallet.balance < COIN_HINT_COST_MINOR) {
        return reply.code(400).send({
          error: "Not enough virtual coins to unlock an extra hint",
          requiresCoins: true,
          coinCost: COIN_HINT_COST_MINOR,
        });
      }
      const nextBalance = wallet.balance - COIN_HINT_COST_MINOR;
      await db
        .update(wallets)
        .set({ balance: nextBalance, updatedAt: new Date() })
        .where(eq(wallets.userId, user.id));
      await db.insert(ledgerEntries).values({
        walletId: wallet.id,
        userId: user.id,
        type: "wager",
        amount: -COIN_HINT_COST_MINOR,
        balanceAfter: nextBalance,
      });
      hub.sendToUser(user.id, { type: "wallet:update", balance: nextBalance });
    }

    const [updated] = await db
      .update(wordBattleMatches)
      .set({ gameState: hintRes.state, updatedAt: new Date() })
      .where(eq(wordBattleMatches.id, row.id))
      .returning();

    const hostName = await resolveHostUsername(db, row.hostUserId);
    await broadcastMatchUpdate(hub, updated!, hintRes.state, hostName);
    return reply.send({
      hint: hintRes.hint,
      usedCoins: hintRes.usedCoins,
      match: serializeMatch(updated!, hintRes.state, hostName, user.id),
    });
  });

  // ── POST /api/word-battle/matches/:id/next-round ────────────────────────
  app.post("/api/word-battle/matches/:id/next-round", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const { id } = request.params as { id: string };

    const [row] = await db
      .select()
      .from(wordBattleMatches)
      .where(eq(wordBattleMatches.id, id))
      .limit(1);
    if (!row) return reply.code(404).send({ error: "Match not found" });

    const gs = row.gameState as WordBattleState;
    if (!gs.players.some((p) => p.id === user.id)) {
      return reply.code(403).send({ error: "Only match players can advance rounds" });
    }
    if (gs.phase !== "round_over") {
      return reply.code(400).send({ error: "Match is not waiting for next round" });
    }

    const isTiebreaker = needsTiebreakerNext(gs);
    const nextState = startRound(gs, Date.now(), { isTiebreaker });

    const [updated] = await db
      .update(wordBattleMatches)
      .set({ status: "playing", gameState: nextState, updatedAt: new Date() })
      .where(eq(wordBattleMatches.id, row.id))
      .returning();

    const hostName = await resolveHostUsername(db, row.hostUserId);
    await broadcastMatchUpdate(hub, updated!, nextState, hostName);
    return reply.send({ match: serializeMatch(updated!, nextState, hostName, user.id) });
  });

  // ── POST /api/word-battle/matches/:id/rematch ───────────────────────────
  app.post("/api/word-battle/matches/:id/rematch", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const { id } = request.params as { id: string };

    const [row] = await db
      .select()
      .from(wordBattleMatches)
      .where(eq(wordBattleMatches.id, id))
      .limit(1);
    if (!row) return reply.code(404).send({ error: "Match not found" });

    const prev = row.gameState as WordBattleState;
    if (!prev.players.some((p) => p.id === user.id)) {
      return reply.code(403).send({ error: "Only players can trigger a rematch" });
    }
    if (prev.settings.mode === "daily") {
      return reply.code(400).send({ error: "Daily Challenge is once per day per language" });
    }

    const extras = prev.players
      .filter((p) => p.id !== user.id)
      .map((p) => ({
        id: p.id,
        username: p.username,
        isBot: p.isBot,
        botDifficulty: p.botDifficulty,
        team: p.team,
      }));

    let nextState = createLobbyState(
      prev.settings,
      { id: user.id, username: user.username },
      extras,
    );
    nextState = startRound(nextState, Date.now());

    const humanIds = nextState.players.filter((p) => !p.isBot).map((p) => p.id);
    const [created] = await db
      .insert(wordBattleMatches)
      .values({
        roomCode: generateRoomCode(),
        hostUserId: user.id,
        isPublic: row.isPublic,
        isBotMatch: nextState.players.some((p) => p.isBot),
        status: "playing",
        mode: prev.settings.mode,
        language: prev.settings.language,
        difficulty: prev.settings.difficulty,
        category: prev.settings.category,
        wordLength: prev.settings.wordLength,
        maxAttempts: prev.settings.maxAttempts,
        roundDurationSec: prev.settings.roundDurationSec,
        hintsPerPlayer: prev.settings.hintsPerPlayer,
        maxPlayers: prev.settings.maxPlayers,
        playerUserIds: humanIds,
        spectatorUserIds: row.spectatorUserIds ?? [],
        gameState: nextState,
      })
      .returning();

    await broadcastMatchUpdate(hub, created!, nextState, user.username);
    return reply.code(201).send({
      match: serializeMatch(created!, nextState, user.username, user.id),
    });
  });

  // ── POST /api/word-battle/matches/:id/tick (Bot & Timer Heartbeat) ──────
  app.post("/api/word-battle/matches/:id/tick", async (request, reply) => {
    const user = await resolveAuthenticatedUser(db, request);
    const { id } = request.params as { id: string };
    if (!z.string().uuid().safeParse(id).success) {
      return reply.code(400).send({ error: "Invalid match id" });
    }

    const [row] = await db
      .select()
      .from(wordBattleMatches)
      .where(eq(wordBattleMatches.id, id))
      .limit(1);
    if (!row) return reply.code(404).send({ error: "Match not found" });

    const ticked = await persistAndMaybeTickMatch(db, hub, row);
    const hostName = await resolveHostUsername(db, ticked.row.hostUserId);
    const myReward = user ? ticked.rewards?.get(user.id) : undefined;
    return reply.send({
      match: serializeMatch(ticked.row, ticked.state, hostName, user?.id ?? null, {
        newlyUnlockedAchievements: myReward?.unlocked,
        xpAwarded: myReward?.xpAwarded,
      }),
    });
  });

  // ── POST /api/word-battle/matches/:id/react (Live Emoji Reactions!) ─────
  app.post("/api/word-battle/matches/:id/react", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const { id } = request.params as { id: string };
    const parsed = reactSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: "Invalid emoji" });

    const [row] = await db
      .select()
      .from(wordBattleMatches)
      .where(eq(wordBattleMatches.id, id))
      .limit(1);
    if (!row) return reply.code(404).send({ error: "Match not found" });

    const recipients = Array.from(
      new Set([row.hostUserId, ...(row.playerUserIds ?? []), ...(row.spectatorUserIds ?? [])]),
    );
    const payload = {
      type: "wb:react",
      matchId: row.id,
      userId: user.id,
      username: user.username,
      emoji: parsed.data.emoji,
      createdAt: Date.now(),
    };
    hub.sendToUsers(recipients, payload);
    return reply.send({ ok: true });
  });
}
