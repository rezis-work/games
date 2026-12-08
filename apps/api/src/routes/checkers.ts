import { randomBytes } from "node:crypto";
import {
  type CasinoDatabase,
  type CheckersMatchRow,
  and,
  checkersMatches,
  checkersStats,
  desc,
  eq,
  friendships,
  inArray,
  or,
  users,
} from "@casino/db";
import {
  type CheckersBotDifficulty,
  type CheckersColor,
  type CheckersGameState,
  type CheckersMode,
  type CheckersRankTier,
  type CheckersRuleSet,
  type CheckersStepMove,
  type CheckersTimeControl,
  TIME_CONTROL_MS,
  applyCheckersMove,
  applyUndoMove,
  calculateCheckersEloDelta,
  checkClockTimeout,
  chooseCheckersBotMove,
  countPieces,
  createInitialCheckersState,
  evaluateCheckersAchievements,
  getCheckersRank,
  getLegalStepMoves,
  oppositeColor,
} from "@casino/game-checkers/logic";
import { CHECKERS_PUZZLES, getDailyCheckersPuzzle } from "@casino/game-checkers/puzzles";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { resolveAuthenticatedUser } from "../security.js";
import type { LiveBetHub } from "../ws.js";

const ruleSetSchema = z.enum(["american", "international"]);
const modeSchema = z.enum(["classic", "international", "ranked", "casual", "blitz", "tournament"]);
const timeControlSchema = z.enum(["bullet", "blitz", "rapid", "classic", "unlimited"]);
const botDifficultySchema = z.enum(["easy", "medium", "hard"]);

const createMatchSchema = z.object({
  ruleSet: ruleSetSchema.default("american"),
  mode: modeSchema.default("classic"),
  boardSize: z.union([z.literal(8), z.literal(10)]).optional(),
  isRanked: z.boolean().default(false),
  timeControl: timeControlSchema.default("rapid"),
  isPublic: z.boolean().default(true),
  vsBot: z.boolean().default(false),
  botDifficulty: botDifficultySchema.default("medium"),
});

const quickMatchSchema = z.object({
  ruleSet: ruleSetSchema.default("american"),
  isRanked: z.boolean().default(true),
  timeControl: timeControlSchema.default("rapid"),
});

const joinCodeSchema = z.object({
  code: z.string().trim().min(4).max(12),
});

const moveSchema = z.object({
  from: z.object({ r: z.number().int().min(0).max(9), c: z.number().int().min(0).max(9) }),
  to: z.object({ r: z.number().int().min(0).max(9), c: z.number().int().min(0).max(9) }),
});

const offerActionSchema = z.object({
  action: z.enum(["offer", "accept", "decline"]),
});

const undoActionSchema = z.object({
  action: z.enum(["request", "accept", "decline"]),
});

const reactSchema = z.object({
  emoji: z.enum(["🔥", "👑", "👏", "😮", "😂", "⚡", "🤝", "💀"]),
});

const solvePuzzleSchema = z.object({
  puzzleId: z.string().min(1).max(64),
  isDaily: z.boolean().default(false),
});

export interface TournamentBracket {
  readonly round: "semifinal" | "final" | "champion";
  readonly opponentName: string;
  readonly opponentDifficulty: CheckersBotDifficulty;
  readonly otherSemiWinner: string;
  readonly otherSemiDifficulty: CheckersBotDifficulty;
}

function generateRoomCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = randomBytes(6);
  let out = "";
  for (let i = 0; i < 6; i++) {
    out += alphabet[bytes[i]! % alphabet.length];
  }
  return out;
}

function getUtcDateKey(nowMs = Date.now()): string {
  return new Date(nowMs).toISOString().slice(0, 10);
}

function getIsoWeekKey(nowMs = Date.now()): string {
  const d = new Date(nowMs);
  const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86_400_000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

async function requireAuth(request: FastifyRequest, reply: FastifyReply, db: CasinoDatabase) {
  const user = await resolveAuthenticatedUser(db, request);
  if (!user) {
    reply.code(401).send({ error: "Authentication required" });
    return null;
  }
  return user;
}

export interface SerializedCheckersSeat {
  readonly userId: string | null;
  readonly username: string;
  readonly elo: number;
  readonly rank: CheckersRankTier;
  readonly online: boolean;
  readonly isBot: boolean;
}

export interface SerializedCheckersMatch {
  readonly id: string;
  readonly roomCode: string;
  readonly status: string;
  readonly ruleSet: CheckersRuleSet;
  readonly mode: CheckersMode;
  readonly boardSize: 8 | 10;
  readonly isRanked: boolean;
  readonly isPublic: boolean;
  readonly isBotMatch: boolean;
  readonly botDifficulty: CheckersBotDifficulty | null;
  readonly timeControl: CheckersTimeControl;
  readonly initialTimeMs: number;
  readonly red: SerializedCheckersSeat;
  readonly white: SerializedCheckersSeat | null;
  readonly myColor: CheckersColor | null;
  readonly isSpectator: boolean;
  readonly spectatorCount: number;
  readonly serverNowMs: number;
  readonly legalMoves: readonly CheckersStepMove[];
  readonly state: CheckersGameState;
  readonly tournament: TournamentBracket | null;
  readonly winnerUserId: string | null;
  readonly winnerColor: CheckersColor | "draw" | null;
  readonly winReason: string | null;
  readonly eloDelta?: number;
  readonly newlyUnlockedAchievements?: readonly string[];
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly finishedAt: string | null;
}

async function loadSeatInfo(
  db: CasinoDatabase,
  hub: LiveBetHub,
  userId: string | null,
  botLabel?: string,
  botDiff?: CheckersBotDifficulty | null,
): Promise<SerializedCheckersSeat | null> {
  if (!userId) {
    if (!botLabel) return null;
    const botElo = botDiff === "hard" ? 1650 : botDiff === "easy" ? 950 : 1250;
    return {
      userId: null,
      username: botLabel,
      elo: botElo,
      rank: getCheckersRank(botElo),
      online: true,
      isBot: true,
    };
  }
  const [u] = await db
    .select({ username: users.username })
    .from(users)
    .where(eq(users.id, userId))
    .limit(1);
  const [s] = await db
    .select({ elo: checkersStats.elo })
    .from(checkersStats)
    .where(eq(checkersStats.userId, userId))
    .limit(1);
  const elo = s?.elo ?? 1200;
  return {
    userId,
    username: u?.username ?? "Player",
    elo,
    rank: getCheckersRank(elo),
    online: hub.isOnline(userId),
    isBot: false,
  };
}

async function serializeMatch(
  db: CasinoDatabase,
  hub: LiveBetHub,
  row: CheckersMatchRow,
  viewerId: string | null,
  extras?: { eloDelta?: number; newlyUnlockedAchievements?: readonly string[] },
): Promise<SerializedCheckersMatch> {
  const state = row.gameState as CheckersGameState;
  const tournament = (row.tournamentState as TournamentBracket | null) ?? null;
  const botName = row.isBotMatch
    ? tournament
      ? tournament.opponentName
      : `Draughts AI (${(row.botDifficulty ?? "medium").toUpperCase()})`
    : undefined;

  const red = (await loadSeatInfo(db, hub, row.redUserId))!;
  const white = await loadSeatInfo(
    db,
    hub,
    row.whiteUserId,
    row.isBotMatch ? botName : undefined,
    row.botDifficulty as CheckersBotDifficulty | null,
  );

  const myColor: CheckersColor | null =
    viewerId === row.redUserId ? "red" : viewerId && viewerId === row.whiteUserId ? "white" : null;
  const isSpectator = Boolean(
    viewerId && !myColor && (row.spectatorUserIds ?? []).includes(viewerId),
  );
  const legalMoves =
    row.status === "playing" && state.phase === "playing" ? getLegalStepMoves(state) : [];

  return {
    id: row.id,
    roomCode: row.roomCode,
    status: row.status,
    ruleSet: row.ruleSet as CheckersRuleSet,
    mode: row.mode as CheckersMode,
    boardSize: (row.boardSize === 10 ? 10 : 8) as 8 | 10,
    isRanked: row.isRanked,
    isPublic: row.isPublic,
    isBotMatch: row.isBotMatch,
    botDifficulty: (row.botDifficulty as CheckersBotDifficulty | null) ?? null,
    timeControl: row.timeControl as CheckersTimeControl,
    initialTimeMs: row.initialTimeMs,
    red,
    white,
    myColor,
    isSpectator,
    spectatorCount: (row.spectatorUserIds ?? []).length,
    serverNowMs: Date.now(),
    legalMoves,
    state,
    tournament,
    winnerUserId: row.winnerUserId ?? null,
    winnerColor: (row.winnerColor as CheckersColor | "draw" | null) ?? null,
    winReason: row.winReason ?? null,
    eloDelta: extras?.eloDelta,
    newlyUnlockedAchievements: extras?.newlyUnlockedAchievements,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
  };
}

async function broadcastCheckersMatch(
  db: CasinoDatabase,
  hub: LiveBetHub,
  row: CheckersMatchRow,
): Promise<void> {
  const recipients = new Set<string>([row.redUserId, ...(row.spectatorUserIds ?? [])]);
  if (row.whiteUserId) recipients.add(row.whiteUserId);
  for (const uid of recipients) {
    const view = await serializeMatch(db, hub, row, uid);
    hub.sendToUser(uid, { type: "ck:update", match: view });
  }
}

async function settleFinishedCheckersStats(
  db: CasinoDatabase,
  row: CheckersMatchRow,
  state: CheckersGameState,
  wonTournamentFinal = false,
): Promise<Map<string, { eloDelta: number; unlocked: string[] }>> {
  const rewards = new Map<string, { eloDelta: number; unlocked: string[] }>();
  const weekKey = getIsoWeekKey();
  const counts = countPieces(state.board);

  await db.insert(checkersStats).values({ userId: row.redUserId }).onConflictDoNothing();
  if (row.whiteUserId) {
    await db.insert(checkersStats).values({ userId: row.whiteUserId }).onConflictDoNothing();
  }

  const [redStats] = await db
    .select()
    .from(checkersStats)
    .where(eq(checkersStats.userId, row.redUserId))
    .limit(1);
  const [whiteStats] = row.whiteUserId
    ? await db
        .select()
        .from(checkersStats)
        .where(eq(checkersStats.userId, row.whiteUserId))
        .limit(1)
    : [undefined];

  const botElo = row.botDifficulty === "hard" ? 1650 : row.botDifficulty === "easy" ? 950 : 1250;
  const redEloBefore = redStats?.elo ?? 1200;
  const whiteEloBefore = whiteStats?.elo ?? botElo;

  const updateOne = async (
    userId: string,
    existing: typeof redStats,
    color: CheckersColor,
    opponentElo: number,
  ) => {
    if (!existing) return;
    const isWin = state.winner === color;
    const isDraw = state.winner === "draw";
    const score: 1 | 0.5 | 0 = isWin ? 1 : isDraw ? 0.5 : 0;

    // ELO changes only in Ranked matches (or modest +/- in PvP ranked)
    const eloDelta = row.isRanked ? calculateCheckersEloDelta(existing.elo, opponentElo, score) : 0;
    const nextElo = Math.max(400, existing.elo + eloDelta);
    const nextStreak = isWin ? existing.winStreak + 1 : isDraw ? existing.winStreak : 0;
    const nextBest = Math.max(existing.bestStreak, nextStreak);
    const piecesRem = color === "red" ? counts.red : counts.white;
    const myCaptured = color === "red" ? state.redCaptured : state.whiteCaptured;
    const myKings = color === "red" ? state.redKingsCrowned : state.whiteKingsCrowned;
    const myMultis = color === "red" ? state.redMultiCaptures : state.whiteMultiCaptures;
    const wonTourn = color === "red" && wonTournamentFinal && isWin;

    const unlocked = evaluateCheckersAchievements({
      existing: existing.achievements ?? [],
      won: isWin,
      ruleSet: state.ruleSet,
      timeControl: state.timeControl,
      kingsCrowned: myKings,
      multiCaptures: myMultis,
      piecesRemaining: piecesRem,
      winStreak: nextStreak,
      elo: nextElo,
      wonTournament: wonTourn,
    });

    const weeklyGain = isWin ? (row.isRanked ? 30 : 15) : isDraw ? 8 : 3;
    const nextWeekly =
      existing.weeklyResetKey === weekKey ? existing.weeklyPoints + weeklyGain : weeklyGain;

    await db
      .update(checkersStats)
      .set({
        elo: nextElo,
        wins: existing.wins + (isWin ? 1 : 0),
        losses: existing.losses + (!isWin && !isDraw ? 1 : 0),
        draws: existing.draws + (isDraw ? 1 : 0),
        matchesPlayed: existing.matchesPlayed + 1,
        piecesCaptured: existing.piecesCaptured + myCaptured,
        kingsCrowned: existing.kingsCrowned + myKings,
        multiCaptures: existing.multiCaptures + myMultis,
        weeklyPoints: nextWeekly,
        weeklyResetKey: weekKey,
        winStreak: nextStreak,
        bestStreak: nextBest,
        tournamentsWon: existing.tournamentsWon + (wonTourn ? 1 : 0),
        achievements: [...(existing.achievements ?? []), ...unlocked],
        updatedAt: new Date(),
      })
      .where(eq(checkersStats.userId, userId));

    rewards.set(userId, { eloDelta, unlocked });
  };

  await updateOne(row.redUserId, redStats, "red", whiteEloBefore);
  if (row.whiteUserId && whiteStats) {
    await updateOne(row.whiteUserId, whiteStats, "white", redEloBefore);
  }

  return rewards;
}

function runBotTurnToCompletion(
  state: CheckersGameState,
  difficulty: CheckersBotDifficulty,
): CheckersGameState {
  let cur = state;
  let guard = 0;
  // Execute the AI's move (and any mandatory multi-capture chain steps!)
  while (cur.phase === "playing" && cur.turn === "white" && guard < 12) {
    guard++;
    const seed = Date.now() + cur.seq * 97 + guard * 31;
    const mv = chooseCheckersBotMove(cur, difficulty, seed);
    if (!mv) break;
    const res = applyCheckersMove(cur, mv.from, mv.to, Date.now());
    if (!res.ok) break;
    cur = res.state;
  }
  return cur;
}

export function registerCheckersRoutes(
  app: FastifyInstance,
  db: CasinoDatabase,
  hub: LiveBetHub,
): void {
  // ── GET /api/checkers/overview ──────────────────────────────────────────
  app.get("/api/checkers/overview", async (request, reply) => {
    const user = await resolveAuthenticatedUser(db, request);
    const query = request.query as { scope?: string };
    const scope = query.scope === "weekly" || query.scope === "friends" ? query.scope : "global";
    const weekKey = getIsoWeekKey();
    const todayKey = getUtcDateKey();
    const dailyPuzzle = getDailyCheckersPuzzle(todayKey);

    let profile: {
      userId: string;
      username: string;
      elo: number;
      rank: CheckersRankTier;
      wins: number;
      losses: number;
      draws: number;
      matchesPlayed: number;
      winRate: number;
      piecesCaptured: number;
      kingsCrowned: number;
      multiCaptures: number;
      weeklyPoints: number;
      winStreak: number;
      bestStreak: number;
      tournamentsWon: number;
      puzzlesSolved: string[];
      dailySolvedToday: boolean;
      achievements: string[];
    } | null = null;

    if (user) {
      await db.insert(checkersStats).values({ userId: user.id }).onConflictDoNothing();
      const [s] = await db
        .select()
        .from(checkersStats)
        .where(eq(checkersStats.userId, user.id))
        .limit(1);
      if (s) {
        const winRate = s.matchesPlayed > 0 ? Math.round((s.wins / s.matchesPlayed) * 100) : 0;
        profile = {
          userId: user.id,
          username: user.username,
          elo: s.elo,
          rank: getCheckersRank(s.elo),
          wins: s.wins,
          losses: s.losses,
          draws: s.draws,
          matchesPlayed: s.matchesPlayed,
          winRate,
          piecesCaptured: s.piecesCaptured,
          kingsCrowned: s.kingsCrowned,
          multiCaptures: s.multiCaptures,
          weeklyPoints: s.weeklyResetKey === weekKey ? s.weeklyPoints : 0,
          winStreak: s.winStreak,
          bestStreak: s.bestStreak,
          tournamentsWon: s.tournamentsWon,
          puzzlesSolved: s.puzzlesSolved ?? [],
          dailySolvedToday: (s.dailyPuzzlesSolved ?? []).includes(todayKey),
          achievements: s.achievements ?? [],
        };
      }
    }

    // Open public lobbies & live games to spectate
    const publicRows = await db
      .select({ match: checkersMatches, hostUsername: users.username })
      .from(checkersMatches)
      .innerJoin(users, eq(checkersMatches.redUserId, users.id))
      .where(
        and(
          eq(checkersMatches.isPublic, true),
          inArray(checkersMatches.status, ["lobby", "playing"]),
        ),
      )
      .orderBy(desc(checkersMatches.updatedAt))
      .limit(24);

    const openRooms = publicRows
      .filter((r) => r.match.status === "lobby" && !r.match.whiteUserId)
      .map((r) => ({
        id: r.match.id,
        roomCode: r.match.roomCode,
        hostUsername: r.hostUsername,
        ruleSet: r.match.ruleSet,
        boardSize: r.match.boardSize,
        isRanked: r.match.isRanked,
        timeControl: r.match.timeControl,
        createdAt: r.match.createdAt.toISOString(),
      }));

    const liveRooms = publicRows
      .filter((r) => r.match.status === "playing")
      .map((r) => {
        const gs = r.match.gameState as CheckersGameState | null;
        return {
          id: r.match.id,
          roomCode: r.match.roomCode,
          hostUsername: r.hostUsername,
          ruleSet: r.match.ruleSet,
          boardSize: r.match.boardSize,
          isRanked: r.match.isRanked,
          timeControl: r.match.timeControl,
          moveCount: gs?.moveLog.length ?? 0,
          spectatorCount: (r.match.spectatorUserIds ?? []).length,
        };
      });

    // User's match history
    let matchHistory: {
      id: string;
      roomCode: string;
      ruleSet: string;
      boardSize: number;
      isRanked: boolean;
      isBotMatch: boolean;
      timeControl: string;
      status: string;
      myColor: CheckersColor;
      result: "win" | "loss" | "draw" | "active";
      winReason: string | null;
      moveCount: number;
      createdAt: string;
    }[] = [];

    if (user) {
      const rows = await db
        .select()
        .from(checkersMatches)
        .where(or(eq(checkersMatches.redUserId, user.id), eq(checkersMatches.whiteUserId, user.id)))
        .orderBy(desc(checkersMatches.updatedAt))
        .limit(16);

      matchHistory = rows.map((m) => {
        const myColor: CheckersColor = m.redUserId === user.id ? "red" : "white";
        const gs = m.gameState as CheckersGameState | null;
        const result: "win" | "loss" | "draw" | "active" =
          m.status !== "finished"
            ? "active"
            : m.winnerColor === "draw"
              ? "draw"
              : m.winnerColor === myColor
                ? "win"
                : "loss";
        return {
          id: m.id,
          roomCode: m.roomCode,
          ruleSet: m.ruleSet,
          boardSize: m.boardSize,
          isRanked: m.isRanked,
          isBotMatch: m.isBotMatch,
          timeControl: m.timeControl,
          status: m.status,
          myColor,
          result,
          winReason: m.winReason ?? null,
          moveCount: gs?.moveLog.length ?? 0,
          createdAt: m.createdAt.toISOString(),
        };
      });
    }

    // Leaderboards (Global / Weekly / Friends)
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

    const lbBase = db
      .select({
        userId: checkersStats.userId,
        username: users.username,
        elo: checkersStats.elo,
        wins: checkersStats.wins,
        losses: checkersStats.losses,
        draws: checkersStats.draws,
        matchesPlayed: checkersStats.matchesPlayed,
        weeklyPoints: checkersStats.weeklyPoints,
        weeklyResetKey: checkersStats.weeklyResetKey,
        bestStreak: checkersStats.bestStreak,
      })
      .from(checkersStats)
      .innerJoin(users, eq(checkersStats.userId, users.id));

    const rawLb =
      scope === "friends" && friendIds
        ? await lbBase.where(inArray(checkersStats.userId, friendIds)).limit(30)
        : scope === "weekly"
          ? await lbBase
              .where(eq(checkersStats.weeklyResetKey, weekKey))
              .orderBy(desc(checkersStats.weeklyPoints), desc(checkersStats.elo))
              .limit(30)
          : await lbBase
              .orderBy(
                desc(checkersStats.elo),
                desc(checkersStats.wins),
                desc(checkersStats.updatedAt),
              )
              .limit(30);

    const leaderboard = rawLb
      .map((r) => ({
        userId: r.userId,
        username: r.username,
        online: hub.isOnline(r.userId),
        elo: r.elo,
        rank: getCheckersRank(r.elo),
        wins: r.wins,
        losses: r.losses,
        draws: r.draws,
        winRate: r.matchesPlayed > 0 ? Math.round((r.wins / r.matchesPlayed) * 100) : 0,
        weeklyPoints: r.weeklyResetKey === weekKey ? r.weeklyPoints : 0,
        bestStreak: r.bestStreak,
      }))
      .sort((a, b) =>
        scope === "weekly"
          ? b.weeklyPoints - a.weeklyPoints || b.elo - a.elo
          : b.elo - a.elo || b.wins - a.wins,
      );

    return reply.send({
      todayDateKey: todayKey,
      dailyPuzzleId: dailyPuzzle.id,
      weekKey,
      scope,
      profile,
      openRooms,
      liveRooms,
      matchHistory,
      leaderboard,
    });
  });

  // ── POST /api/checkers/matches (Create Room / Bot / Tournament) ─────────
  app.post("/api/checkers/matches", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const parsed = createMatchSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: "Invalid Checkers settings" });

    const d = parsed.data;
    const ruleSet: CheckersRuleSet = d.mode === "international" ? "international" : d.ruleSet;
    const boardSize: 8 | 10 = d.boardSize ?? (ruleSet === "international" ? 10 : 8);
    const timeControl: CheckersTimeControl = d.mode === "blitz" ? "blitz" : d.timeControl;
    const isTournament = d.mode === "tournament";
    const vsBot = d.vsBot || isTournament;
    const isRanked = isTournament
      ? true
      : d.mode === "ranked"
        ? true
        : d.mode === "casual"
          ? false
          : d.isRanked;

    const state = createInitialCheckersState({
      ruleSet,
      boardSize,
      timeControl,
      isRanked,
      nowMs: Date.now(),
    });

    const tournament: TournamentBracket | null = isTournament
      ? {
          round: "semifinal",
          opponentName: "Quartermaster AI (Medium)",
          opponentDifficulty: "medium",
          otherSemiWinner: "Grandmaster AI (Hard)",
          otherSemiDifficulty: "hard",
        }
      : null;

    await db.insert(checkersStats).values({ userId: user.id }).onConflictDoNothing();
    const [created] = await db
      .insert(checkersMatches)
      .values({
        roomCode: generateRoomCode(),
        redUserId: user.id,
        whiteUserId: null,
        isPublic: vsBot ? false : d.isPublic,
        isBotMatch: vsBot,
        botDifficulty: vsBot
          ? tournament
            ? tournament.opponentDifficulty
            : d.botDifficulty
          : null,
        status: vsBot ? "playing" : "lobby",
        ruleSet,
        mode: d.mode,
        boardSize,
        isRanked,
        timeControl,
        initialTimeMs: TIME_CONTROL_MS[timeControl],
        spectatorUserIds: [],
        gameState: state,
        tournamentState: tournament,
      })
      .returning();

    const view = await serializeMatch(db, hub, created!, user.id);
    return reply.code(201).send({ match: view });
  });

  // ── POST /api/checkers/quick-match ──────────────────────────────────────
  app.post("/api/checkers/quick-match", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const parsed = quickMatchSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: "Invalid quick-match options" });

    const { ruleSet, isRanked, timeControl } = parsed.data;
    const open = await db
      .select()
      .from(checkersMatches)
      .where(
        and(
          eq(checkersMatches.isPublic, true),
          eq(checkersMatches.status, "lobby"),
          eq(checkersMatches.ruleSet, ruleSet),
          eq(checkersMatches.isRanked, isRanked),
          eq(checkersMatches.timeControl, timeControl),
        ),
      )
      .orderBy(desc(checkersMatches.updatedAt))
      .limit(10);

    for (const row of open) {
      if (row.redUserId === user.id) {
        return reply.send({
          match: await serializeMatch(db, hub, row, user.id),
          joinedExisting: true,
        });
      }
      if (!row.whiteUserId) {
        const freshState = createInitialCheckersState({
          ruleSet,
          boardSize: (row.boardSize === 10 ? 10 : 8) as 8 | 10,
          timeControl,
          isRanked,
          nowMs: Date.now(),
        });
        await db.insert(checkersStats).values({ userId: user.id }).onConflictDoNothing();
        const [updated] = await db
          .update(checkersMatches)
          .set({
            whiteUserId: user.id,
            status: "playing",
            gameState: freshState,
            updatedAt: new Date(),
          })
          .where(eq(checkersMatches.id, row.id))
          .returning();
        await broadcastCheckersMatch(db, hub, updated!);
        return reply.send({
          match: await serializeMatch(db, hub, updated!, user.id),
          joinedExisting: true,
        });
      }
    }

    const boardSize: 8 | 10 = ruleSet === "international" ? 10 : 8;
    const state = createInitialCheckersState({ ruleSet, boardSize, timeControl, isRanked });
    await db.insert(checkersStats).values({ userId: user.id }).onConflictDoNothing();
    const [created] = await db
      .insert(checkersMatches)
      .values({
        roomCode: generateRoomCode(),
        redUserId: user.id,
        whiteUserId: null,
        isPublic: true,
        isBotMatch: false,
        status: "lobby",
        ruleSet,
        mode: isRanked ? "ranked" : "casual",
        boardSize,
        isRanked,
        timeControl,
        initialTimeMs: TIME_CONTROL_MS[timeControl],
        spectatorUserIds: [],
        gameState: state,
      })
      .returning();

    return reply.code(201).send({
      match: await serializeMatch(db, hub, created!, user.id),
      joinedExisting: false,
    });
  });

  // ── POST /api/checkers/join-code ────────────────────────────────────────
  app.post("/api/checkers/join-code", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const parsed = joinCodeSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: "Enter a valid room code" });

    const code = parsed.data.code.toUpperCase();
    const [row] = await db
      .select()
      .from(checkersMatches)
      .where(eq(checkersMatches.roomCode, code))
      .limit(1);
    if (!row) return reply.code(404).send({ error: `Room "${code}" not found` });

    if (row.redUserId === user.id || row.whiteUserId === user.id) {
      return reply.send({ match: await serializeMatch(db, hub, row, user.id) });
    }

    if (row.status === "lobby" && !row.whiteUserId && !row.isBotMatch) {
      const freshState = createInitialCheckersState({
        ruleSet: row.ruleSet as CheckersRuleSet,
        boardSize: (row.boardSize === 10 ? 10 : 8) as 8 | 10,
        timeControl: row.timeControl as CheckersTimeControl,
        isRanked: row.isRanked,
        nowMs: Date.now(),
      });
      await db.insert(checkersStats).values({ userId: user.id }).onConflictDoNothing();
      const [updated] = await db
        .update(checkersMatches)
        .set({
          whiteUserId: user.id,
          status: "playing",
          gameState: freshState,
          updatedAt: new Date(),
        })
        .where(eq(checkersMatches.id, row.id))
        .returning();
      await broadcastCheckersMatch(db, hub, updated!);
      return reply.send({ match: await serializeMatch(db, hub, updated!, user.id) });
    }

    // Room already started -> join as live Spectator!
    const nextSpecs = Array.from(new Set([...(row.spectatorUserIds ?? []), user.id]));
    const [updated] = await db
      .update(checkersMatches)
      .set({ spectatorUserIds: nextSpecs, updatedAt: new Date() })
      .where(eq(checkersMatches.id, row.id))
      .returning();
    await broadcastCheckersMatch(db, hub, updated!);
    return reply.send({ match: await serializeMatch(db, hub, updated!, user.id) });
  });

  // ── GET /api/checkers/matches/:id ───────────────────────────────────────
  app.get("/api/checkers/matches/:id", async (request, reply) => {
    const user = await resolveAuthenticatedUser(db, request);
    const { id } = request.params as { id: string };
    if (!z.string().uuid().safeParse(id).success) {
      return reply.code(400).send({ error: "Invalid match id" });
    }

    const [row] = await db
      .select()
      .from(checkersMatches)
      .where(eq(checkersMatches.id, id))
      .limit(1);
    if (!row) return reply.code(404).send({ error: "Match not found" });

    let currentRow = row;
    if (row.status === "playing") {
      const gs = row.gameState as CheckersGameState;
      const clockCheck = checkClockTimeout(gs, Date.now());
      if (clockCheck.timedOut) {
        const winnerColor = clockCheck.state.winner;
        const winnerUserId =
          winnerColor === "red" ? row.redUserId : winnerColor === "white" ? row.whiteUserId : null;
        const [updated] = await db
          .update(checkersMatches)
          .set({
            status: "finished",
            gameState: clockCheck.state,
            winnerColor,
            winnerUserId,
            winReason: clockCheck.state.winReason,
            updatedAt: new Date(),
            finishedAt: new Date(),
          })
          .where(eq(checkersMatches.id, row.id))
          .returning();
        currentRow = updated ?? row;
        await settleFinishedCheckersStats(db, currentRow, clockCheck.state);
        await broadcastCheckersMatch(db, hub, currentRow);
      }
    }

    return reply.send({ match: await serializeMatch(db, hub, currentRow, user?.id ?? null) });
  });

  // ── POST /api/checkers/matches/:id/join & spectate ──────────────────────
  app.post("/api/checkers/matches/:id/join", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const { id } = request.params as { id: string };
    const [row] = await db
      .select()
      .from(checkersMatches)
      .where(eq(checkersMatches.id, id))
      .limit(1);
    if (!row) return reply.code(404).send({ error: "Match not found" });

    if (row.redUserId === user.id || row.whiteUserId === user.id) {
      return reply.send({ match: await serializeMatch(db, hub, row, user.id) });
    }
    if (row.status !== "lobby" || row.whiteUserId || row.isBotMatch) {
      return reply.code(400).send({ error: "Match is already in progress — watch as Spectator!" });
    }

    const freshState = createInitialCheckersState({
      ruleSet: row.ruleSet as CheckersRuleSet,
      boardSize: (row.boardSize === 10 ? 10 : 8) as 8 | 10,
      timeControl: row.timeControl as CheckersTimeControl,
      isRanked: row.isRanked,
      nowMs: Date.now(),
    });
    await db.insert(checkersStats).values({ userId: user.id }).onConflictDoNothing();
    const [updated] = await db
      .update(checkersMatches)
      .set({
        whiteUserId: user.id,
        status: "playing",
        gameState: freshState,
        updatedAt: new Date(),
      })
      .where(eq(checkersMatches.id, row.id))
      .returning();
    await broadcastCheckersMatch(db, hub, updated!);
    return reply.send({ match: await serializeMatch(db, hub, updated!, user.id) });
  });

  app.post("/api/checkers/matches/:id/spectate", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const { id } = request.params as { id: string };
    const [row] = await db
      .select()
      .from(checkersMatches)
      .where(eq(checkersMatches.id, id))
      .limit(1);
    if (!row) return reply.code(404).send({ error: "Match not found" });

    if (row.redUserId === user.id || row.whiteUserId === user.id) {
      return reply.send({ match: await serializeMatch(db, hub, row, user.id) });
    }
    const nextSpecs = Array.from(new Set([...(row.spectatorUserIds ?? []), user.id]));
    const [updated] = await db
      .update(checkersMatches)
      .set({ spectatorUserIds: nextSpecs, updatedAt: new Date() })
      .where(eq(checkersMatches.id, row.id))
      .returning();
    await broadcastCheckersMatch(db, hub, updated!);
    return reply.send({ match: await serializeMatch(db, hub, updated!, user.id) });
  });

  // ── POST /api/checkers/matches/:id/move ─────────────────────────────────
  app.post("/api/checkers/matches/:id/move", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const { id } = request.params as { id: string };
    const parsed = moveSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: "Invalid coordinates" });

    const [row] = await db
      .select()
      .from(checkersMatches)
      .where(eq(checkersMatches.id, id))
      .limit(1);
    if (!row) return reply.code(404).send({ error: "Match not found" });
    if (row.status !== "playing") {
      return reply.code(400).send({ error: "Match is not currently active" });
    }

    const myColor: CheckersColor | null =
      row.redUserId === user.id ? "red" : row.whiteUserId === user.id ? "white" : null;
    if (!myColor) return reply.code(403).send({ error: "You are spectating this match" });

    const gs = row.gameState as CheckersGameState;
    if (gs.turn !== myColor) {
      return reply.code(400).send({ error: "Not your turn" });
    }

    const moveRes = applyCheckersMove(gs, parsed.data.from, parsed.data.to, Date.now());
    if (!moveRes.ok) {
      return reply.code(400).send({ error: moveRes.error });
    }

    let nextState = moveRes.state;
    // If vs AI bot and it's now White's turn, execute the AI response!
    if (row.isBotMatch && nextState.phase === "playing" && nextState.turn === "white") {
      nextState = runBotTurnToCompletion(
        nextState,
        (row.botDifficulty as CheckersBotDifficulty | null) ?? "medium",
      );
    }

    const justFinished = nextState.phase === "finished";
    const tournament = (row.tournamentState as TournamentBracket | null) ?? null;
    const wonTournFinal = Boolean(
      justFinished && tournament?.round === "final" && nextState.winner === "red",
    );
    const nextTournament: TournamentBracket | null =
      wonTournFinal && tournament ? { ...tournament, round: "champion" } : tournament;

    const winnerUserId =
      nextState.winner === "red"
        ? row.redUserId
        : nextState.winner === "white"
          ? row.whiteUserId
          : null;
    const now = new Date();

    const [updated] = await db
      .update(checkersMatches)
      .set({
        status: justFinished ? "finished" : "playing",
        gameState: nextState,
        tournamentState: nextTournament,
        winnerColor: justFinished ? nextState.winner : null,
        winnerUserId: justFinished ? winnerUserId : null,
        winReason: justFinished ? nextState.winReason : null,
        updatedAt: now,
        finishedAt: justFinished ? now : null,
      })
      .where(eq(checkersMatches.id, row.id))
      .returning();

    let rewards: Map<string, { eloDelta: number; unlocked: string[] }> | undefined;
    if (justFinished) {
      rewards = await settleFinishedCheckersStats(db, updated!, nextState, wonTournFinal);
    }

    await broadcastCheckersMatch(db, hub, updated!);
    const myReward = rewards?.get(user.id);
    return reply.send({
      captured: moveRes.captured,
      promoted: moveRes.promoted,
      chainContinues: moveRes.chainContinues,
      match: await serializeMatch(db, hub, updated!, user.id, {
        eloDelta: myReward?.eloDelta,
        newlyUnlockedAchievements: myReward?.unlocked,
      }),
    });
  });

  // ── POST /api/checkers/matches/:id/resign ───────────────────────────────
  app.post("/api/checkers/matches/:id/resign", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const { id } = request.params as { id: string };
    const [row] = await db
      .select()
      .from(checkersMatches)
      .where(eq(checkersMatches.id, id))
      .limit(1);
    if (!row || row.status !== "playing") {
      return reply.code(400).send({ error: "Active match not found" });
    }
    const myColor: CheckersColor | null =
      row.redUserId === user.id ? "red" : row.whiteUserId === user.id ? "white" : null;
    if (!myColor) return reply.code(403).send({ error: "Only players can resign" });

    const gs = row.gameState as CheckersGameState;
    const winner = oppositeColor(myColor);
    const nextState: CheckersGameState = {
      ...gs,
      phase: "finished",
      winner,
      winReason: `${myColor === "red" ? "Red" : "White"} resigned`,
      seq: gs.seq + 1,
    };
    const winnerUserId = winner === "red" ? row.redUserId : row.whiteUserId;
    const now = new Date();
    const [updated] = await db
      .update(checkersMatches)
      .set({
        status: "finished",
        gameState: nextState,
        winnerColor: winner,
        winnerUserId,
        winReason: nextState.winReason,
        updatedAt: now,
        finishedAt: now,
      })
      .where(eq(checkersMatches.id, row.id))
      .returning();

    const rewards = await settleFinishedCheckersStats(db, updated!, nextState);
    await broadcastCheckersMatch(db, hub, updated!);
    const myReward = rewards.get(user.id);
    return reply.send({
      match: await serializeMatch(db, hub, updated!, user.id, {
        eloDelta: myReward?.eloDelta,
        newlyUnlockedAchievements: myReward?.unlocked,
      }),
    });
  });

  // ── POST /api/checkers/matches/:id/draw (Mutual Draw Offer/Accept/Decline)
  app.post("/api/checkers/matches/:id/draw", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const { id } = request.params as { id: string };
    const parsed = offerActionSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: "Invalid draw action" });

    const [row] = await db
      .select()
      .from(checkersMatches)
      .where(eq(checkersMatches.id, id))
      .limit(1);
    if (!row || row.status !== "playing") {
      return reply.code(400).send({ error: "Active match not found" });
    }
    const myColor: CheckersColor | null =
      row.redUserId === user.id ? "red" : row.whiteUserId === user.id ? "white" : null;
    if (!myColor) return reply.code(403).send({ error: "Only players can offer draws" });

    const gs = row.gameState as CheckersGameState;
    let nextState = gs;
    let finished = false;

    if (parsed.data.action === "offer") {
      if (row.isBotMatch) {
        // AI accepts draw only if material is equal and >= 20 plies played
        const c = countPieces(gs.board);
        if (c.red === c.white && gs.moveLog.length >= 20) {
          finished = true;
          nextState = {
            ...gs,
            phase: "finished",
            winner: "draw",
            winReason: "Draw agreed with AI",
            drawOfferBy: null,
            seq: gs.seq + 1,
          };
        } else {
          return reply.code(400).send({ error: "AI declined the draw offer — play on!" });
        }
      } else {
        nextState = { ...gs, drawOfferBy: myColor, seq: gs.seq + 1 };
      }
    } else if (parsed.data.action === "accept") {
      if (!gs.drawOfferBy || gs.drawOfferBy === myColor) {
        return reply.code(400).send({ error: "No pending draw offer from opponent" });
      }
      finished = true;
      nextState = {
        ...gs,
        phase: "finished",
        winner: "draw",
        winReason: "Draw by mutual agreement",
        drawOfferBy: null,
        seq: gs.seq + 1,
      };
    } else {
      nextState = { ...gs, drawOfferBy: null, seq: gs.seq + 1 };
    }

    const now = new Date();
    const [updated] = await db
      .update(checkersMatches)
      .set({
        status: finished ? "finished" : "playing",
        gameState: nextState,
        winnerColor: finished ? "draw" : null,
        winReason: finished ? nextState.winReason : null,
        updatedAt: now,
        finishedAt: finished ? now : null,
      })
      .where(eq(checkersMatches.id, row.id))
      .returning();

    if (finished) {
      await settleFinishedCheckersStats(db, updated!, nextState);
    }
    await broadcastCheckersMatch(db, hub, updated!);
    return reply.send({ match: await serializeMatch(db, hub, updated!, user.id) });
  });

  // ── POST /api/checkers/matches/:id/undo (Casual Mutual Undo) ────────────
  app.post("/api/checkers/matches/:id/undo", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const { id } = request.params as { id: string };
    const parsed = undoActionSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: "Invalid undo action" });

    const [row] = await db
      .select()
      .from(checkersMatches)
      .where(eq(checkersMatches.id, id))
      .limit(1);
    if (!row || row.status !== "playing") {
      return reply.code(400).send({ error: "Active match not found" });
    }
    if (row.isRanked) {
      return reply.code(400).send({ error: "Undo is disabled in Ranked ELO matches" });
    }
    const myColor: CheckersColor | null =
      row.redUserId === user.id ? "red" : row.whiteUserId === user.id ? "white" : null;
    if (!myColor) return reply.code(403).send({ error: "Only players can request undo" });

    const gs = row.gameState as CheckersGameState;
    let nextState = gs;

    if (parsed.data.action === "request") {
      if (row.isBotMatch) {
        const res = applyUndoMove(gs, gs.undoStack.length >= 2 ? 2 : 1, Date.now());
        if (!res.ok) return reply.code(400).send({ error: res.error });
        nextState = res.state;
      } else {
        nextState = { ...gs, undoRequestBy: myColor, seq: gs.seq + 1 };
      }
    } else if (parsed.data.action === "accept") {
      if (!gs.undoRequestBy || gs.undoRequestBy === myColor) {
        return reply.code(400).send({ error: "No pending undo request from opponent" });
      }
      const res = applyUndoMove(gs, 1, Date.now());
      if (!res.ok) return reply.code(400).send({ error: res.error });
      nextState = res.state;
    } else {
      nextState = { ...gs, undoRequestBy: null, seq: gs.seq + 1 };
    }

    const [updated] = await db
      .update(checkersMatches)
      .set({ gameState: nextState, updatedAt: new Date() })
      .where(eq(checkersMatches.id, row.id))
      .returning();

    await broadcastCheckersMatch(db, hub, updated!);
    return reply.send({ match: await serializeMatch(db, hub, updated!, user.id) });
  });

  // ── POST /api/checkers/matches/:id/rematch (Or Tournament Final!) ───────
  app.post("/api/checkers/matches/:id/rematch", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const { id } = request.params as { id: string };
    const [row] = await db
      .select()
      .from(checkersMatches)
      .where(eq(checkersMatches.id, id))
      .limit(1);
    if (!row) return reply.code(404).send({ error: "Match not found" });

    const isPlayer = row.redUserId === user.id || row.whiteUserId === user.id;
    if (!isPlayer) return reply.code(403).send({ error: "Only players can trigger a rematch" });

    const prevTourn = (row.tournamentState as TournamentBracket | null) ?? null;
    const advancingToFinal =
      prevTourn?.round === "semifinal" && row.winnerColor === "red" && row.status === "finished";

    const nextTournament: TournamentBracket | null = advancingToFinal
      ? {
          round: "final",
          opponentName: prevTourn.otherSemiWinner,
          opponentDifficulty: prevTourn.otherSemiDifficulty,
          otherSemiWinner: prevTourn.otherSemiWinner,
          otherSemiDifficulty: prevTourn.otherSemiDifficulty,
        }
      : prevTourn
        ? {
            round: "semifinal",
            opponentName: "Quartermaster AI (Medium)",
            opponentDifficulty: "medium",
            otherSemiWinner: "Grandmaster AI (Hard)",
            otherSemiDifficulty: "hard",
          }
        : null;

    // Swap colors on PvP rematch for fairness!
    const nextRedId = row.isBotMatch ? row.redUserId : (row.whiteUserId ?? row.redUserId);
    const nextWhiteId = row.isBotMatch ? null : row.redUserId;

    const freshState = createInitialCheckersState({
      ruleSet: row.ruleSet as CheckersRuleSet,
      boardSize: (row.boardSize === 10 ? 10 : 8) as 8 | 10,
      timeControl: row.timeControl as CheckersTimeControl,
      isRanked: row.isRanked,
      nowMs: Date.now(),
    });

    const [created] = await db
      .insert(checkersMatches)
      .values({
        roomCode: generateRoomCode(),
        redUserId: nextRedId,
        whiteUserId: nextWhiteId,
        isPublic: row.isPublic,
        isBotMatch: row.isBotMatch,
        botDifficulty: nextTournament ? nextTournament.opponentDifficulty : row.botDifficulty,
        status: "playing",
        ruleSet: row.ruleSet,
        mode: row.mode,
        boardSize: row.boardSize,
        isRanked: row.isRanked,
        timeControl: row.timeControl,
        initialTimeMs: row.initialTimeMs,
        spectatorUserIds: row.spectatorUserIds ?? [],
        gameState: freshState,
        tournamentState: nextTournament,
      })
      .returning();

    await broadcastCheckersMatch(db, hub, created!);
    return reply.code(201).send({
      match: await serializeMatch(db, hub, created!, user.id),
    });
  });

  // ── POST /api/checkers/matches/:id/react ────────────────────────────────
  app.post("/api/checkers/matches/:id/react", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const { id } = request.params as { id: string };
    const parsed = reactSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: "Invalid emoji" });

    const [row] = await db
      .select()
      .from(checkersMatches)
      .where(eq(checkersMatches.id, id))
      .limit(1);
    if (!row) return reply.code(404).send({ error: "Match not found" });

    const recipients = Array.from(
      new Set([
        row.redUserId,
        ...(row.whiteUserId ? [row.whiteUserId] : []),
        ...(row.spectatorUserIds ?? []),
      ]),
    );
    hub.sendToUsers(recipients, {
      type: "ck:react",
      matchId: row.id,
      userId: user.id,
      username: user.username,
      emoji: parsed.data.emoji,
      createdAt: Date.now(),
    });
    return reply.send({ ok: true });
  });

  // ── POST /api/checkers/puzzles/solve (Puzzle Mode & Daily Challenge) ────
  app.post("/api/checkers/puzzles/solve", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const parsed = solvePuzzleSchema.safeParse(request.body ?? {});
    if (!parsed.success) return reply.code(400).send({ error: "Invalid puzzle submission" });

    const puzzle = CHECKERS_PUZZLES.find((p) => p.id === parsed.data.puzzleId);
    if (!puzzle) return reply.code(404).send({ error: "Puzzle not found" });

    await db.insert(checkersStats).values({ userId: user.id }).onConflictDoNothing();
    const [existing] = await db
      .select()
      .from(checkersStats)
      .where(eq(checkersStats.userId, user.id))
      .limit(1);
    if (!existing) return reply.send({ ok: true, unlocked: [] });

    const todayKey = getUtcDateKey();
    const weekKey = getIsoWeekKey();
    const solvedSet = new Set<string>(existing.puzzlesSolved ?? []);
    const isNewSolve = !solvedSet.has(puzzle.id);
    solvedSet.add(puzzle.id);

    const dailySet = new Set<string>(existing.dailyPuzzlesSolved ?? []);
    const isNewDaily = parsed.data.isDaily && !dailySet.has(todayKey);
    if (parsed.data.isDaily) dailySet.add(todayKey);

    const unlocked = evaluateCheckersAchievements({
      existing: existing.achievements ?? [],
      won: false,
      ruleSet: puzzle.ruleSet,
      timeControl: "unlimited",
      kingsCrowned: 0,
      multiCaptures: 0,
      piecesRemaining: 0,
      winStreak: existing.winStreak,
      elo: existing.elo,
      solvedPuzzle: true,
    });

    const bonusPts = (isNewSolve ? 12 : 0) + (isNewDaily ? 20 : 0);
    const nextWeekly =
      existing.weeklyResetKey === weekKey ? existing.weeklyPoints + bonusPts : bonusPts;

    await db
      .update(checkersStats)
      .set({
        puzzlesSolved: Array.from(solvedSet),
        dailyPuzzlesSolved: Array.from(dailySet).slice(-60),
        weeklyPoints: nextWeekly,
        weeklyResetKey: weekKey,
        achievements: [...(existing.achievements ?? []), ...unlocked],
        updatedAt: new Date(),
      })
      .where(eq(checkersStats.userId, user.id));

    return reply.send({ ok: true, unlocked, bonusPoints: bonusPts });
  });
}
