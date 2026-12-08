import crypto from "node:crypto";
import {
  type CasinoDatabase,
  type JokerMatchRow,
  and,
  desc,
  eq,
  friendships,
  inArray,
  jokerMatches,
  jokerStats,
  ledgerEntries,
  or,
  sql,
  users,
  wallets,
} from "@casino/db";
import {
  DEFAULT_JOKER_WAGER,
  type JokerBotProfile,
  type JokerDoublePassBonus,
  type JokerGameState,
  type JokerPlayerView,
  type JokerSeat,
  type JokerSuit,
  type JokerTeamMode,
  type JokerVariant,
  type KhishtiMode,
  applyBid,
  applyCallTrump,
  applyPlayCard,
  buildJokerPlayerView,
  calculateJokerEloUpdates,
  chooseBotBid,
  chooseBotPlay,
  chooseBotTrump,
  createInitialJokerState,
  getPartnerSeat,
  pickRandomJokerBotProfile,
} from "@casino/game-joker/logic";
import { JOKER_MANIFEST } from "@casino/game-joker/manifest";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import { z } from "zod";
import { resolveAuthenticatedUser } from "../security.js";
import type { LiveBetHub } from "../ws.js";

const BOT_NAMES = ["Giorgi Bot", "Nino Bot", "Luka Bot", "Tamar Bot"] as const;

type SeatType = "human" | "bot" | "invited" | "open";

async function requireAuth(request: FastifyRequest, reply: FastifyReply, db: CasinoDatabase) {
  const user = await resolveAuthenticatedUser(db, request);
  if (!user) {
    reply.code(401).send({ error: "Authentication required" });
    return null;
  }
  return user;
}

const botProfileInputSchema = z.enum([
  "random",
  "beginner",
  "intermediate",
  "master",
  "guru",
  "hammer",
  "selfish",
  "gambler",
]);

function resolveBotProfile(input?: z.infer<typeof botProfileInputSchema>): JokerBotProfile {
  if (!input || input === "random") {
    return pickRandomJokerBotProfile(secureRandomFloat);
  }
  return input;
}

const createMatchSchema = z.object({
  friendUserIds: z.array(z.string().uuid()).max(3).optional(),
  fillBots: z.boolean().optional(),
  botProfile: botProfileInputSchema.optional(),
  botProfiles: z.array(botProfileInputSchema).max(3).optional(),
  wager: z.number().int().min(JOKER_MANIFEST.minBet).max(JOKER_MANIFEST.maxBet).optional(),
  variant: z.enum(["standard", "nines"]).optional(),
  teamMode: z.enum(["solo", "pairs"]).optional(),
  doublePassBonus: z.union([z.literal(50), z.literal(100)]).optional(),
  khishtiMode: z.enum(["fixed", "per_trick"]).optional(),
});

const inviteSchema = z.object({
  friendUserId: z.string().uuid(),
  seatIndex: z.number().int().min(1).max(3).optional(),
});

const botSchema = z.object({
  action: z.enum(["add", "remove", "fill", "set_profile"]),
  seatIndex: z.number().int().min(1).max(3).optional(),
  profile: botProfileInputSchema.optional(),
});

const configSchema = z.object({
  wager: z.number().int().min(JOKER_MANIFEST.minBet).max(JOKER_MANIFEST.maxBet).optional(),
  variant: z.enum(["standard", "nines"]).optional(),
  teamMode: z.enum(["solo", "pairs"]).optional(),
  doublePassBonus: z.union([z.literal(50), z.literal(100)]).optional(),
  khishtiMode: z.enum(["fixed", "per_trick"]).optional(),
});

const trumpSchema = z.object({
  trumpSuit: z.enum(["spades", "hearts", "diamonds", "clubs"]).nullable(),
});

const bidSchema = z.object({
  bid: z.number().int().min(0).max(9),
});

const playSchema = z.object({
  cardId: z.string().min(2).max(32),
  jokerMode: z.enum(["high", "low"]).optional(),
  declaredSuit: z.enum(["spades", "hearts", "diamonds", "clubs"]).optional(),
});

function secureRandomFloat(): number {
  return crypto.randomInt(0, 1_000_000) / 1_000_000;
}

interface RawSeatInfo {
  seat: JokerSeat;
  userId: string | null;
  type: SeatType;
  botProfile: JokerBotProfile;
  ready: boolean;
  rematch: boolean;
  seriesWins: number;
}

function getRawSeats(row: JokerMatchRow): [RawSeatInfo, RawSeatInfo, RawSeatInfo, RawSeatInfo] {
  return [
    {
      seat: 0,
      userId: row.seat0UserId,
      type: row.seat0Type as SeatType,
      botProfile: "intermediate",
      ready: row.seat0Ready,
      rematch: row.seat0Rematch,
      seriesWins: row.seat0SeriesWins,
    },
    {
      seat: 1,
      userId: row.seat1UserId,
      type: row.seat1Type as SeatType,
      botProfile: (row.seat1BotProfile as JokerBotProfile) ?? "intermediate",
      ready: row.seat1Ready,
      rematch: row.seat1Rematch,
      seriesWins: row.seat1SeriesWins,
    },
    {
      seat: 2,
      userId: row.seat2UserId,
      type: row.seat2Type as SeatType,
      botProfile: (row.seat2BotProfile as JokerBotProfile) ?? "intermediate",
      ready: row.seat2Ready,
      rematch: row.seat2Rematch,
      seriesWins: row.seat2SeriesWins,
    },
    {
      seat: 3,
      userId: row.seat3UserId,
      type: row.seat3Type as SeatType,
      botProfile: (row.seat3BotProfile as JokerBotProfile) ?? "intermediate",
      ready: row.seat3Ready,
      rematch: row.seat3Rematch,
      seriesWins: row.seat3SeriesWins,
    },
  ];
}

function findUserSeat(row: JokerMatchRow, userId: string): RawSeatInfo | null {
  const seats = getRawSeats(row);
  return seats.find((s) => s.userId === userId) ?? null;
}

function getAllParticipantUserIds(row: JokerMatchRow): string[] {
  return getRawSeats(row)
    .map((s) => s.userId)
    .filter((id): id is string => Boolean(id));
}

function getSeatedHumanSeats(row: JokerMatchRow): RawSeatInfo[] {
  return getRawSeats(row).filter((s) => s.type === "human" && Boolean(s.userId));
}

function seatUpdateFields(
  seat: JokerSeat,
  patch: Partial<{
    userId: string | null;
    type: SeatType;
    botProfile: JokerBotProfile;
    ready: boolean;
    rematch: boolean;
    seriesWins: number;
  }>,
): Partial<typeof jokerMatches.$inferInsert> {
  if (seat === 0) {
    return {
      ...(patch.type !== undefined ? { seat0Type: patch.type } : {}),
      ...(patch.ready !== undefined ? { seat0Ready: patch.ready } : {}),
      ...(patch.rematch !== undefined ? { seat0Rematch: patch.rematch } : {}),
      ...(patch.seriesWins !== undefined ? { seat0SeriesWins: patch.seriesWins } : {}),
    };
  }
  if (seat === 1) {
    return {
      ...(patch.userId !== undefined ? { seat1UserId: patch.userId } : {}),
      ...(patch.type !== undefined ? { seat1Type: patch.type } : {}),
      ...(patch.botProfile !== undefined ? { seat1BotProfile: patch.botProfile } : {}),
      ...(patch.ready !== undefined ? { seat1Ready: patch.ready } : {}),
      ...(patch.rematch !== undefined ? { seat1Rematch: patch.rematch } : {}),
      ...(patch.seriesWins !== undefined ? { seat1SeriesWins: patch.seriesWins } : {}),
    };
  }
  if (seat === 2) {
    return {
      ...(patch.userId !== undefined ? { seat2UserId: patch.userId } : {}),
      ...(patch.type !== undefined ? { seat2Type: patch.type } : {}),
      ...(patch.botProfile !== undefined ? { seat2BotProfile: patch.botProfile } : {}),
      ...(patch.ready !== undefined ? { seat2Ready: patch.ready } : {}),
      ...(patch.rematch !== undefined ? { seat2Rematch: patch.rematch } : {}),
      ...(patch.seriesWins !== undefined ? { seat2SeriesWins: patch.seriesWins } : {}),
    };
  }
  return {
    ...(patch.userId !== undefined ? { seat3UserId: patch.userId } : {}),
    ...(patch.type !== undefined ? { seat3Type: patch.type } : {}),
    ...(patch.botProfile !== undefined ? { seat3BotProfile: patch.botProfile } : {}),
    ...(patch.ready !== undefined ? { seat3Ready: patch.ready } : {}),
    ...(patch.rematch !== undefined ? { seat3Rematch: patch.rematch } : {}),
    ...(patch.seriesWins !== undefined ? { seat3SeriesWins: patch.seriesWins } : {}),
  };
}

export interface SerializedJokerSeat {
  seat: JokerSeat;
  type: SeatType;
  botProfile: JokerBotProfile | null;
  userId: string | null;
  username: string;
  elo: number;
  online: boolean;
  ready: boolean;
  rematch: boolean;
  seriesWins: number;
}

export interface SerializedJokerMatch {
  id: string;
  hostUserId: string;
  status: string;
  variant: JokerVariant;
  teamMode: JokerTeamMode;
  doublePassBonus: JokerDoublePassBonus;
  khishtiMode: KhishtiMode;
  wager: number;
  escrowPot: number;
  isPracticeMode: boolean;
  proposedByUserId: string;
  seats: [SerializedJokerSeat, SerializedJokerSeat, SerializedJokerSeat, SerializedJokerSeat];
  mySeat: JokerSeat | null;
  gamesPlayed: number;
  view: JokerPlayerView | null;
  winnerSeat: number | null;
  winnerUserId: string | null;
  winReason: string | null;
  createdAt: string;
  updatedAt: string;
  finishedAt: string | null;
}

async function ensureJokerStatsRow(db: CasinoDatabase, userId: string): Promise<void> {
  await db.insert(jokerStats).values({ userId }).onConflictDoNothing();
}

async function serializeJokerMatchForViewer(
  db: CasinoDatabase,
  hub: LiveBetHub,
  row: JokerMatchRow,
  viewerUserId: string,
): Promise<SerializedJokerMatch> {
  const rawSeats = getRawSeats(row);
  const userIds = rawSeats.map((s) => s.userId).filter((id): id is string => Boolean(id));

  const userMap = new Map<string, string>();
  const eloMap = new Map<string, number>();

  if (userIds.length > 0) {
    const [uRows, sRows] = await Promise.all([
      db
        .select({ id: users.id, username: users.username })
        .from(users)
        .where(inArray(users.id, userIds)),
      db
        .select({ userId: jokerStats.userId, elo: jokerStats.elo })
        .from(jokerStats)
        .where(inArray(jokerStats.userId, userIds)),
    ]);
    for (const u of uRows) userMap.set(u.id, u.username);
    for (const s of sRows) eloMap.set(s.userId, s.elo);
  }

  const seats = rawSeats.map((s): SerializedJokerSeat => {
    if (s.type === "bot") {
      return {
        seat: s.seat,
        type: "bot",
        botProfile: s.botProfile,
        userId: null,
        username: BOT_NAMES[s.seat],
        elo: 1200,
        online: true,
        ready: true,
        rematch: true,
        seriesWins: s.seriesWins,
      };
    }
    if (s.type === "open" || !s.userId) {
      return {
        seat: s.seat,
        type: "open",
        botProfile: null,
        userId: null,
        username: "Open Seat",
        elo: 1200,
        online: false,
        ready: false,
        rematch: false,
        seriesWins: s.seriesWins,
      };
    }
    return {
      seat: s.seat,
      type: s.type,
      botProfile: null,
      userId: s.userId,
      username: userMap.get(s.userId) ?? "Player",
      elo: eloMap.get(s.userId) ?? 1200,
      online: hub.isOnline(s.userId),
      ready: s.ready,
      rematch: s.rematch,
      seriesWins: s.seriesWins,
    };
  }) as [SerializedJokerSeat, SerializedJokerSeat, SerializedJokerSeat, SerializedJokerSeat];

  const viewerSeatObj = rawSeats.find((s) => s.userId === viewerUserId) ?? null;
  const mySeat: JokerSeat | null = viewerSeatObj ? viewerSeatObj.seat : null;
  const rawState = (row.gameState as JokerGameState | null) ?? null;
  const view = rawState && mySeat !== null ? buildJokerPlayerView(rawState, mySeat) : null;

  const humanCount = rawSeats.filter((s) => s.type === "human").length;

  return {
    id: row.id,
    hostUserId: row.hostUserId,
    status: row.status,
    variant: row.variant as JokerVariant,
    teamMode: (row.teamMode as JokerTeamMode) ?? "solo",
    doublePassBonus: (row.doublePassBonus === 50 ? 50 : 100) as JokerDoublePassBonus,
    khishtiMode: row.khishtiMode as KhishtiMode,
    wager: row.wager,
    escrowPot: row.escrowPot,
    isPracticeMode: humanCount < 2,
    proposedByUserId: row.proposedByUserId,
    seats,
    mySeat,
    gamesPlayed: row.gamesPlayed,
    view,
    winnerSeat: row.winnerSeat ?? null,
    winnerUserId: row.winnerUserId ?? null,
    winReason: row.winReason ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    finishedAt: row.finishedAt ? row.finishedAt.toISOString() : null,
  };
}

async function broadcastJokerMatch(
  db: CasinoDatabase,
  hub: LiveBetHub,
  row: JokerMatchRow,
  eventType: "joker:update" | "joker:invite" = "joker:update",
  targetUserIds?: string[],
): Promise<void> {
  const recipients = targetUserIds ?? getAllParticipantUserIds(row);
  await Promise.all(
    recipients.map(async (uid) => {
      const serialized = await serializeJokerMatchForViewer(db, hub, row, uid);
      hub.sendToUser(uid, { type: eventType, match: serialized });
    }),
  );
}

/** Automatically plays any consecutive Smart Bot turns until a human seat is active or game finishes. */
function runPendingBotTurns(row: JokerMatchRow, initialState: JokerGameState): JokerGameState {
  const seats = getRawSeats(row);
  let state = initialState;
  let guard = 0;

  while (state.phase !== "finished" && guard < 400) {
    const activeSeat = state.activeSeat;
    const seatMeta = seats[activeSeat];
    if (!seatMeta || seatMeta.type !== "bot") {
      break;
    }
    guard += 1;
    const profile = seatMeta.botProfile;
    if (state.phase === "calling_trump") {
      const chosen = chooseBotTrump(state.hands[activeSeat]!, profile, secureRandomFloat);
      state = applyCallTrump(state, activeSeat, chosen);
    } else if (state.phase === "bidding") {
      const bid = chooseBotBid(state, activeSeat, profile, secureRandomFloat);
      state = applyBid(state, activeSeat, bid);
    } else if (state.phase === "playing") {
      const play = chooseBotPlay(state, activeSeat, profile, secureRandomFloat);
      state = applyPlayCard(state, activeSeat, play, secureRandomFloat);
    }
  }
  return state;
}

/** Atomically escrow stakes from >=2 human players (or free $0 practice when 1 human + 3 bots) and start a new game. */
async function startOrRestartJokerGame(
  db: CasinoDatabase,
  hub: LiveBetHub,
  matchRow: JokerMatchRow,
  initialDealer: JokerSeat,
): Promise<JokerMatchRow> {
  const rawSeats = getRawSeats(matchRow);
  const humanSeats = rawSeats.filter((s) => s.type === "human" && Boolean(s.userId));
  const humanIds = humanSeats.map((s) => s.userId as string);
  const shouldEscrow = humanIds.length >= 2 && matchRow.wager > 0;

  let nextState = createInitialJokerState(
    matchRow.variant as JokerVariant,
    matchRow.khishtiMode as KhishtiMode,
    secureRandomFloat,
    initialDealer,
    (matchRow.teamMode as JokerTeamMode) ?? "solo",
    (matchRow.doublePassBonus === 50 ? 50 : 100) as JokerDoublePassBonus,
  );
  nextState = runPendingBotTurns(matchRow, nextState);

  const updatedBalances: Array<{ userId: string; balance: number }> = [];

  const updated = await db.transaction(async (tx) => {
    let escrowPot = 0;
    let escrowedIds: string[] = [];

    if (shouldEscrow) {
      const sortedIds = [...humanIds].sort();
      const lockedWallets = await tx
        .select()
        .from(wallets)
        .where(inArray(wallets.userId, sortedIds))
        .for("update");

      const walletByUser = new Map(lockedWallets.map((w) => [w.userId, w]));
      for (const uid of sortedIds) {
        const w = walletByUser.get(uid);
        if (!w || w.balance < matchRow.wager) {
          throw new Error("One or more players have insufficient balance for this stake.");
        }
      }

      for (const uid of sortedIds) {
        const w = walletByUser.get(uid)!;
        const newBal = w.balance - matchRow.wager;
        await tx
          .update(wallets)
          .set({ balance: newBal, updatedAt: new Date() })
          .where(eq(wallets.id, w.id));
        await tx.insert(ledgerEntries).values({
          walletId: w.id,
          userId: uid,
          type: "bet",
          amount: -matchRow.wager,
          balanceAfter: newBal,
        });
        updatedBalances.push({ userId: uid, balance: newBal });
      }

      escrowPot = matchRow.wager * sortedIds.length;
      escrowedIds = sortedIds;
    }

    const [saved] = await tx
      .update(jokerMatches)
      .set({
        status: "playing",
        escrowPot,
        escrowedUserIds: escrowedIds,
        gameState: nextState,
        seat0Ready: true,
        seat1Ready: rawSeats[1].type !== "open",
        seat2Ready: rawSeats[2].type !== "open",
        seat3Ready: rawSeats[3].type !== "open",
        seat0Rematch: false,
        seat1Rematch: rawSeats[1].type === "bot",
        seat2Rematch: rawSeats[2].type === "bot",
        seat3Rematch: rawSeats[3].type === "bot",
        winnerSeat: null,
        winnerUserId: null,
        winReason: null,
        updatedAt: new Date(),
      })
      .where(eq(jokerMatches.id, matchRow.id))
      .returning();

    return saved!;
  });

  for (const item of updatedBalances) {
    hub.sendToUser(item.userId, { type: "wallet:update", balance: item.balance });
  }

  return updated;
}

/** Atomically settles a completed Joker match: distributes escrow pot, updates ELO & stats, emits live win feed. */
async function settleCompletedJokerMatch(
  db: CasinoDatabase,
  hub: LiveBetHub,
  matchRow: JokerMatchRow,
  finalState: JokerGameState,
  forfeitBySeat: JokerSeat | null = null,
): Promise<JokerMatchRow> {
  const rawSeats = getRawSeats(matchRow);
  const humanSeats = getSeatedHumanSeats(matchRow);
  const escrowedIds = Array.isArray(matchRow.escrowedUserIds)
    ? (matchRow.escrowedUserIds as string[])
    : [];
  const escrowPot = matchRow.escrowPot;

  // Determine overall table winner seat(s)
  const isPairs = matchRow.teamMode === "pairs";
  let topSeats: JokerSeat[] = finalState.winnerSeats;
  let winReason: string = isPairs
    ? topSeats.length > 2
      ? "tie"
      : "score"
    : topSeats.length > 1
      ? "tie"
      : "score";

  if (forfeitBySeat !== null) {
    winReason = "forfeit";
    if (isPairs) {
      const forfeitPartner = getPartnerSeat(forfeitBySeat);
      topSeats = rawSeats
        .filter((s) => s.seat !== forfeitBySeat && s.seat !== forfeitPartner)
        .map((s) => s.seat);
    } else {
      const others = rawSeats
        .filter((s) => s.seat !== forfeitBySeat)
        .sort((a, b) => (finalState.totals[b.seat] ?? 0) - (finalState.totals[a.seat] ?? 0));
      topSeats = others.length > 0 ? [others[0]!.seat] : [0];
    }
  }

  const primaryWinnerSeat = topSeats[0] ?? 0;
  const primaryWinnerUserId = rawSeats[primaryWinnerSeat]?.userId ?? null;

  // Determine pot recipients among escrowed human players
  const forfeitedTeamSeats =
    forfeitBySeat !== null
      ? isPairs
        ? new Set<JokerSeat>([forfeitBySeat, getPartnerSeat(forfeitBySeat)])
        : new Set<JokerSeat>([forfeitBySeat])
      : new Set<JokerSeat>();
  const eligibleHumanSeats = humanSeats.filter(
    (s) => s.userId && escrowedIds.includes(s.userId) && !forfeitedTeamSeats.has(s.seat),
  );
  let potWinnerSeats: RawSeatInfo[] = [];
  if (escrowPot > 0 && eligibleHumanSeats.length > 0) {
    let bestScore = Number.NEGATIVE_INFINITY;
    for (const s of eligibleHumanSeats) {
      const sc = finalState.totals[s.seat] ?? 0;
      if (sc > bestScore) bestScore = sc;
    }
    potWinnerSeats = eligibleHumanSeats.filter(
      (s) => (finalState.totals[s.seat] ?? 0) === bestScore,
    );
  }

  // Ensure stats rows exist for all humans
  for (const s of humanSeats) {
    if (s.userId) await ensureJokerStatsRow(db, s.userId);
  }

  const settledBalances: Array<{ userId: string; balance: number }> = [];

  const updatedRow = await db.transaction(async (tx) => {
    const payoutByUser = new Map<string, number>();

    // 1. Distribute escrow pot (0% rake, exact cent conservation)
    if (escrowPot > 0 && potWinnerSeats.length > 0) {
      const share = Math.floor(escrowPot / potWinnerSeats.length);
      let remainder = escrowPot - share * potWinnerSeats.length;
      const winnerIds = potWinnerSeats.map((s) => s.userId as string).sort();
      const lockedWallets = await tx
        .select()
        .from(wallets)
        .where(inArray(wallets.userId, winnerIds))
        .for("update");
      const wMap = new Map(lockedWallets.map((w) => [w.userId, w]));

      for (const s of potWinnerSeats) {
        const uid = s.userId as string;
        const amt = share + (remainder > 0 ? 1 : 0);
        if (remainder > 0) remainder -= 1;
        payoutByUser.set(uid, amt);

        const w = wMap.get(uid);
        if (w && amt > 0) {
          const newBal = w.balance + amt;
          await tx
            .update(wallets)
            .set({ balance: newBal, updatedAt: new Date() })
            .where(eq(wallets.id, w.id));
          await tx.insert(ledgerEntries).values({
            walletId: w.id,
            userId: uid,
            type: "win",
            amount: amt,
            balanceAfter: newBal,
          });
          settledBalances.push({ userId: uid, balance: newBal });
        }
      }
    }

    // 2. Compute pairwise 4-seat ELO (applied to humans when >=2 humans played)
    const humanIds = humanSeats.map((s) => s.userId as string);
    const statRows =
      humanIds.length > 0
        ? await tx.select().from(jokerStats).where(inArray(jokerStats.userId, humanIds))
        : [];
    const statMap = new Map(statRows.map((r) => [r.userId, r]));

    const currentElos: [number, number, number, number] = [1200, 1200, 1200, 1200];
    for (const s of rawSeats) {
      if (s.userId && statMap.has(s.userId)) {
        currentElos[s.seat] = statMap.get(s.userId)!.elo;
      }
    }

    const rankingTotals: [number, number, number, number] = [...finalState.totals];
    if (forfeitBySeat !== null) {
      rankingTotals[forfeitBySeat] = -999_999;
      if (isPairs) {
        rankingTotals[getPartnerSeat(forfeitBySeat)] = -999_999;
      }
    }
    const nextElos = calculateJokerEloUpdates(currentElos, rankingTotals);
    const applyElo = humanSeats.length >= 2;

    for (const s of humanSeats) {
      const uid = s.userId as string;
      const cur = statMap.get(uid);
      if (!cur) continue;

      const didWin = topSeats.includes(s.seat) && forfeitBySeat !== s.seat;
      const premiumsThisMatch = finalState.pulkaSummaries.filter(
        (p) => p.hasPremium[s.seat],
      ).length;
      const finalScore = finalState.totals[s.seat] ?? 0;
      const staked = escrowedIds.includes(uid) ? matchRow.wager : 0;
      const wonAmt = payoutByUser.get(uid) ?? 0;
      const nextStreak = didWin ? cur.winStreak + 1 : 0;

      await tx
        .update(jokerStats)
        .set({
          elo: applyElo ? nextElos[s.seat]! : cur.elo,
          wins: cur.wins + (didWin ? 1 : 0),
          losses: cur.losses + (didWin ? 0 : 1),
          gamesPlayed: cur.gamesPlayed + 1,
          premiumsEarned: cur.premiumsEarned + premiumsThisMatch,
          highestScore: Math.max(cur.highestScore, finalScore),
          winStreak: nextStreak,
          bestStreak: Math.max(cur.bestStreak, nextStreak),
          netProfit: cur.netProfit + (wonAmt - staked),
          totalWagered: cur.totalWagered + staked,
          updatedAt: new Date(),
        })
        .where(eq(jokerStats.userId, uid));
    }

    // 3. Increment winner series score & mark match game_over
    const seriesUpdates: Partial<typeof jokerMatches.$inferInsert> = {};
    for (const ws of topSeats) {
      const curWins = rawSeats[ws]!.seriesWins;
      Object.assign(seriesUpdates, seatUpdateFields(ws, { seriesWins: curWins + 1 }));
    }

    const [saved] = await tx
      .update(jokerMatches)
      .set({
        ...seriesUpdates,
        status: "game_over",
        gamesPlayed: matchRow.gamesPlayed + 1,
        escrowPot: 0,
        escrowedUserIds: [],
        gameState: finalState,
        winnerSeat: isPairs
          ? topSeats.length === 2
            ? primaryWinnerSeat
            : null
          : topSeats.length === 1
            ? primaryWinnerSeat
            : null,
        winnerUserId: topSeats.length === 1 ? primaryWinnerUserId : null,
        winReason,
        seat0Rematch: false,
        seat1Rematch: rawSeats[1].type === "bot",
        seat2Rematch: rawSeats[2].type === "bot",
        seat3Rematch: rawSeats[3].type === "bot",
        updatedAt: new Date(),
      })
      .where(eq(jokerMatches.id, matchRow.id))
      .returning();

    return saved!;
  });

  for (const item of settledBalances) {
    hub.sendToUser(item.userId, { type: "wallet:update", balance: item.balance });
  }

  // Publish live win ticker event for paid multi-human matches
  if (escrowPot > 0 && potWinnerSeats.length === 1 && potWinnerSeats[0]?.userId) {
    const [winnerUser] = await db
      .select({ username: users.username })
      .from(users)
      .where(eq(users.id, potWinnerSeats[0].userId))
      .limit(1);
    if (winnerUser) {
      hub.publishBet({
        roundId: updatedRow.id,
        username: winnerUser.username,
        gameSlug: "joker",
        wager: matchRow.wager,
        payout: escrowPot,
        multiplier: Number((escrowPot / Math.max(1, matchRow.wager)).toFixed(2)),
        status: "won",
        createdAt: new Date().toISOString(),
      });
    }
  }

  return updatedRow;
}

export function registerJokerRoutes(
  app: FastifyInstance,
  db: CasinoDatabase,
  hub: LiveBetHub,
): void {
  /** GET /api/joker/leaderboard — public 4P Georgian Joker ELO leaderboard */
  app.get("/api/joker/leaderboard", async (_request, reply) => {
    const rows = await db
      .select({
        userId: jokerStats.userId,
        username: users.username,
        elo: jokerStats.elo,
        wins: jokerStats.wins,
        losses: jokerStats.losses,
        gamesPlayed: jokerStats.gamesPlayed,
        premiumsEarned: jokerStats.premiumsEarned,
        highestScore: jokerStats.highestScore,
        winStreak: jokerStats.winStreak,
        bestStreak: jokerStats.bestStreak,
        netProfit: jokerStats.netProfit,
        totalWagered: jokerStats.totalWagered,
      })
      .from(jokerStats)
      .innerJoin(users, eq(jokerStats.userId, users.id))
      .orderBy(
        desc(jokerStats.elo),
        desc(jokerStats.wins),
        desc(jokerStats.premiumsEarned),
        desc(jokerStats.updatedAt),
      )
      .limit(50);

    return reply.send({
      leaderboard: rows.map((r, idx) => ({
        rank: idx + 1,
        ...r,
        winRate: r.gamesPlayed > 0 ? Math.round((r.wins / r.gamesPlayed) * 100) : 0,
        online: hub.isOnline(r.userId),
      })),
    });
  });

  /** GET /api/joker/matches — list viewer's active & recent Joker tables */
  app.get("/api/joker/matches", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const rows = await db
      .select()
      .from(jokerMatches)
      .where(
        or(
          eq(jokerMatches.seat0UserId, user.id),
          eq(jokerMatches.seat1UserId, user.id),
          eq(jokerMatches.seat2UserId, user.id),
          eq(jokerMatches.seat3UserId, user.id),
        ),
      )
      .orderBy(desc(jokerMatches.updatedAt))
      .limit(20);

    const serialized = await Promise.all(
      rows.map((r) => serializeJokerMatchForViewer(db, hub, r, user.id)),
    );
    return reply.send({ matches: serialized });
  });

  /** GET /api/joker/matches/:id — fetch a single Joker table */
  app.get("/api/joker/matches/:id", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const { id } = request.params as { id: string };
    if (!z.string().uuid().safeParse(id).success) {
      return reply.code(400).send({ error: "Invalid match ID" });
    }

    const [row] = await db.select().from(jokerMatches).where(eq(jokerMatches.id, id)).limit(1);
    if (!row) return reply.code(404).send({ error: "Table not found" });
    if (!findUserSeat(row, user.id)) {
      return reply.code(403).send({ error: "You are not seated at this table" });
    }

    const match = await serializeJokerMatchForViewer(db, hub, row, user.id);
    return reply.send({ match });
  });

  /** POST /api/joker/matches — create a new 4-player Georgian Joker table */
  app.post("/api/joker/matches", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;

    const parsed = createMatchSchema.safeParse(request.body ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message ?? "Invalid payload" });
    }

    const wager = parsed.data.wager ?? DEFAULT_JOKER_WAGER;
    const variant: JokerVariant = parsed.data.variant ?? "standard";
    const teamMode: JokerTeamMode = parsed.data.teamMode ?? "solo";
    const doublePassBonus: JokerDoublePassBonus = parsed.data.doublePassBonus ?? 100;
    const khishtiMode: KhishtiMode = parsed.data.khishtiMode ?? "fixed";
    const friendIds = [...new Set(parsed.data.friendUserIds ?? [])].filter((id) => id !== user.id);

    // Verify all invited friends are accepted friends
    if (friendIds.length > 0) {
      const fRows = await db
        .select()
        .from(friendships)
        .where(
          and(
            eq(friendships.status, "accepted"),
            or(
              and(
                eq(friendships.requesterId, user.id),
                inArray(friendships.addresseeId, friendIds),
              ),
              and(
                eq(friendships.addresseeId, user.id),
                inArray(friendships.requesterId, friendIds),
              ),
            ),
          ),
        );
      const validSet = new Set(
        fRows.map((f) => (f.requesterId === user.id ? f.addresseeId : f.requesterId)),
      );
      for (const fid of friendIds) {
        if (!validSet.has(fid)) {
          return reply.code(403).send({ error: "You can only invite accepted friends." });
        }
      }
    }

    await ensureJokerStatsRow(db, user.id);
    for (const fid of friendIds) {
      await ensureJokerStatsRow(db, fid);
    }

    const fillBots = parsed.data.fillBots ?? false;
    const seatSpec = (
      idx: 1 | 2 | 3,
    ): {
      userId: string | null;
      type: SeatType;
      botProfile: JokerBotProfile;
      ready: boolean;
    } => {
      const fid = friendIds[idx - 1];
      if (fid) return { userId: fid, type: "invited", botProfile: "intermediate", ready: false };
      if (fillBots) {
        const chosenInput =
          parsed.data.botProfiles?.[idx - 1] ?? parsed.data.botProfile ?? "random";
        return {
          userId: null,
          type: "bot",
          botProfile: resolveBotProfile(chosenInput),
          ready: true,
        };
      }
      return { userId: null, type: "open", botProfile: "intermediate", ready: false };
    };

    const s1 = seatSpec(1);
    const s2 = seatSpec(2);
    const s3 = seatSpec(3);

    const [created] = await db
      .insert(jokerMatches)
      .values({
        hostUserId: user.id,
        status: "lobby",
        variant,
        teamMode,
        doublePassBonus,
        khishtiMode,
        wager,
        proposedByUserId: user.id,
        seat0UserId: user.id,
        seat0Type: "human",
        seat0Ready: false,
        seat1UserId: s1.userId,
        seat1Type: s1.type,
        seat1BotProfile: s1.botProfile,
        seat1Ready: s1.ready,
        seat1Rematch: s1.type === "bot",
        seat2UserId: s2.userId,
        seat2Type: s2.type,
        seat2BotProfile: s2.botProfile,
        seat2Ready: s2.ready,
        seat2Rematch: s2.type === "bot",
        seat3UserId: s3.userId,
        seat3Type: s3.type,
        seat3BotProfile: s3.botProfile,
        seat3Ready: s3.ready,
        seat3Rematch: s3.type === "bot",
      })
      .returning();

    if (friendIds.length > 0) {
      await broadcastJokerMatch(db, hub, created!, "joker:invite", friendIds);
    }
    const match = await serializeJokerMatchForViewer(db, hub, created!, user.id);
    return reply.code(201).send({ match });
  });

  /** POST /api/joker/matches/:id/invite — invite a friend to an open seat */
  app.post("/api/joker/matches/:id/invite", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const { id } = request.params as { id: string };
    const parsed = inviteSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: "Invalid invite request" });
    }

    const [row] = await db.select().from(jokerMatches).where(eq(jokerMatches.id, id)).limit(1);
    if (!row) return reply.code(404).send({ error: "Table not found" });
    if (row.hostUserId !== user.id) {
      return reply.code(403).send({ error: "Only the table host can invite players" });
    }
    if (row.status !== "lobby") {
      return reply.code(400).send({ error: "Can only invite players while in the lobby" });
    }

    const friendId = parsed.data.friendUserId;
    if (findUserSeat(row, friendId)) {
      return reply.code(400).send({ error: "That player is already at this table" });
    }

    // Verify accepted friendship
    const [friendship] = await db
      .select()
      .from(friendships)
      .where(
        and(
          eq(friendships.status, "accepted"),
          or(
            and(eq(friendships.requesterId, user.id), eq(friendships.addresseeId, friendId)),
            and(eq(friendships.requesterId, friendId), eq(friendships.addresseeId, user.id)),
          ),
        ),
      )
      .limit(1);
    if (!friendship) {
      return reply.code(403).send({ error: "You can only invite accepted friends" });
    }

    const seats = getRawSeats(row);
    const targetSeat =
      parsed.data.seatIndex !== undefined
        ? seats[parsed.data.seatIndex]
        : seats.find((s) => s.seat > 0 && (s.type === "open" || s.type === "bot"));

    if (!targetSeat || targetSeat.seat === 0 || targetSeat.type === "human") {
      return reply.code(400).send({ error: "No open seat available to invite a friend" });
    }

    await ensureJokerStatsRow(db, friendId);
    const [updated] = await db
      .update(jokerMatches)
      .set({
        ...seatUpdateFields(targetSeat.seat, {
          userId: friendId,
          type: "invited",
          ready: false,
          rematch: false,
        }),
        seat0Ready: false,
        updatedAt: new Date(),
      })
      .where(eq(jokerMatches.id, row.id))
      .returning();

    await broadcastJokerMatch(db, hub, updated!, "joker:invite", [friendId]);
    await broadcastJokerMatch(
      db,
      hub,
      updated!,
      "joker:update",
      getAllParticipantUserIds(updated!).filter((u) => u !== friendId),
    );
    const match = await serializeJokerMatchForViewer(db, hub, updated!, user.id);
    return reply.send({ match });
  });

  /** POST /api/joker/matches/:id/join — accept seat invitation */
  app.post("/api/joker/matches/:id/join", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const { id } = request.params as { id: string };

    const [row] = await db.select().from(jokerMatches).where(eq(jokerMatches.id, id)).limit(1);
    if (!row) return reply.code(404).send({ error: "Table not found" });
    if (row.status !== "lobby") {
      return reply.code(400).send({ error: "This table is no longer accepting players" });
    }

    const mySeat = findUserSeat(row, user.id);
    if (!mySeat) return reply.code(403).send({ error: "You are not invited to this table" });
    if (mySeat.type === "human") {
      const match = await serializeJokerMatchForViewer(db, hub, row, user.id);
      return reply.send({ match });
    }

    const [updated] = await db
      .update(jokerMatches)
      .set({
        ...seatUpdateFields(mySeat.seat, { type: "human", ready: false }),
        updatedAt: new Date(),
      })
      .where(eq(jokerMatches.id, row.id))
      .returning();

    await broadcastJokerMatch(db, hub, updated!, "joker:update");
    const match = await serializeJokerMatchForViewer(db, hub, updated!, user.id);
    return reply.send({ match });
  });

  /** POST /api/joker/matches/:id/decline — decline invite or leave lobby seat */
  app.post("/api/joker/matches/:id/decline", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const { id } = request.params as { id: string };

    const [row] = await db.select().from(jokerMatches).where(eq(jokerMatches.id, id)).limit(1);
    if (!row) return reply.code(404).send({ error: "Table not found" });
    if (row.status !== "lobby") {
      return reply.code(400).send({ error: "Cannot decline once the match has started" });
    }

    const mySeat = findUserSeat(row, user.id);
    if (!mySeat) return reply.code(403).send({ error: "You are not at this table" });
    if (mySeat.seat === 0) {
      // Host cancels table
      const [cancelled] = await db
        .update(jokerMatches)
        .set({ status: "cancelled", finishedAt: new Date(), updatedAt: new Date() })
        .where(eq(jokerMatches.id, row.id))
        .returning();
      await broadcastJokerMatch(db, hub, cancelled!, "joker:update");
      const match = await serializeJokerMatchForViewer(db, hub, cancelled!, user.id);
      return reply.send({ match });
    }

    const prevParticipants = getAllParticipantUserIds(row);
    const [updated] = await db
      .update(jokerMatches)
      .set({
        ...seatUpdateFields(mySeat.seat, {
          userId: null,
          type: "open",
          ready: false,
          rematch: false,
        }),
        updatedAt: new Date(),
      })
      .where(eq(jokerMatches.id, row.id))
      .returning();

    await broadcastJokerMatch(db, hub, updated!, "joker:update", prevParticipants);
    const match = await serializeJokerMatchForViewer(db, hub, updated!, user.id);
    return reply.send({ match });
  });

  /** POST /api/joker/matches/:id/bot — host adds/removes Smart Bots or fills open seats */
  app.post("/api/joker/matches/:id/bot", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const { id } = request.params as { id: string };
    const parsed = botSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Invalid bot request" });

    const [row] = await db.select().from(jokerMatches).where(eq(jokerMatches.id, id)).limit(1);
    if (!row) return reply.code(404).send({ error: "Table not found" });
    if (row.hostUserId !== user.id) {
      return reply.code(403).send({ error: "Only the host can manage AI bots" });
    }
    if (row.status !== "lobby") {
      return reply.code(400).send({ error: "Bots can only be changed in the lobby" });
    }

    const seats = getRawSeats(row);
    const updates: Partial<typeof jokerMatches.$inferInsert> = { updatedAt: new Date() };

    if (parsed.data.action === "fill") {
      for (const s of seats) {
        if (s.seat > 0 && s.type === "open") {
          Object.assign(
            updates,
            seatUpdateFields(s.seat, {
              userId: null,
              type: "bot",
              botProfile: resolveBotProfile(parsed.data.profile ?? "random"),
              ready: true,
              rematch: true,
            }),
          );
        }
      }
    } else if (parsed.data.action === "add") {
      const target =
        parsed.data.seatIndex !== undefined
          ? seats[parsed.data.seatIndex]
          : seats.find((s) => s.seat > 0 && s.type === "open");
      if (!target || target.seat === 0 || target.type === "human") {
        return reply.code(400).send({ error: "Cannot place a bot in a human seat" });
      }
      Object.assign(
        updates,
        seatUpdateFields(target.seat, {
          userId: null,
          type: "bot",
          botProfile: resolveBotProfile(parsed.data.profile ?? "random"),
          ready: true,
          rematch: true,
        }),
      );
    } else if (parsed.data.action === "set_profile") {
      const target = parsed.data.seatIndex !== undefined ? seats[parsed.data.seatIndex] : null;
      if (!target || target.seat === 0 || target.type !== "bot") {
        return reply.code(400).send({ error: "Select a bot seat to change its NPC personality" });
      }
      Object.assign(
        updates,
        seatUpdateFields(target.seat, {
          botProfile: resolveBotProfile(parsed.data.profile ?? "random"),
        }),
      );
    } else if (parsed.data.action === "remove") {
      const target =
        parsed.data.seatIndex !== undefined
          ? seats[parsed.data.seatIndex]
          : [...seats].reverse().find((s) => s.seat > 0 && s.type === "bot");
      if (!target || target.seat === 0 || target.type !== "bot") {
        return reply.code(400).send({ error: "No bot found in that seat" });
      }
      Object.assign(
        updates,
        seatUpdateFields(target.seat, { userId: null, type: "open", ready: false, rematch: false }),
      );
    }

    const [updated] = await db
      .update(jokerMatches)
      .set(updates)
      .where(eq(jokerMatches.id, row.id))
      .returning();

    await broadcastJokerMatch(db, hub, updated!, "joker:update");
    const match = await serializeJokerMatchForViewer(db, hub, updated!, user.id);
    return reply.send({ match });
  });

  /** POST /api/joker/matches/:id/config — agree on stake, Standard/9s mode, & Khishti rule */
  app.post("/api/joker/matches/:id/config", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const { id } = request.params as { id: string };
    const parsed = configSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: parsed.error.issues[0]?.message ?? "Invalid config" });
    }

    const [row] = await db.select().from(jokerMatches).where(eq(jokerMatches.id, id)).limit(1);
    if (!row) return reply.code(404).send({ error: "Table not found" });
    const mySeat = findUserSeat(row, user.id);
    if (!mySeat || mySeat.type !== "human") {
      return reply.code(403).send({ error: "Only seated players can update table rules" });
    }
    if (row.status !== "lobby") {
      return reply.code(400).send({ error: "Rules can only be changed in the lobby" });
    }

    const seats = getRawSeats(row);
    const [updated] = await db
      .update(jokerMatches)
      .set({
        wager: parsed.data.wager ?? row.wager,
        variant: parsed.data.variant ?? row.variant,
        teamMode: parsed.data.teamMode ?? row.teamMode,
        doublePassBonus: parsed.data.doublePassBonus ?? row.doublePassBonus,
        khishtiMode: parsed.data.khishtiMode ?? row.khishtiMode,
        proposedByUserId: user.id,
        // Reset human ready flags so everyone confirms the updated stake/rules
        seat0Ready: seats[0].type === "bot",
        seat1Ready: seats[1].type === "bot",
        seat2Ready: seats[2].type === "bot",
        seat3Ready: seats[3].type === "bot",
        updatedAt: new Date(),
      })
      .where(eq(jokerMatches.id, row.id))
      .returning();

    await broadcastJokerMatch(db, hub, updated!, "joker:update");
    const match = await serializeJokerMatchForViewer(db, hub, updated!, user.id);
    return reply.send({ match });
  });

  /** POST /api/joker/matches/:id/ready — lock in ready; starts match when all 4 seats filled & humans ready */
  app.post("/api/joker/matches/:id/ready", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const { id } = request.params as { id: string };

    const [row] = await db.select().from(jokerMatches).where(eq(jokerMatches.id, id)).limit(1);
    if (!row) return reply.code(404).send({ error: "Table not found" });
    const mySeat = findUserSeat(row, user.id);
    if (!mySeat || mySeat.type !== "human") {
      return reply.code(403).send({ error: "You must join the table first" });
    }
    if (row.status !== "lobby") {
      return reply.code(400).send({ error: "Match is not in the lobby phase" });
    }

    const [withReady] = await db
      .update(jokerMatches)
      .set({
        ...seatUpdateFields(mySeat.seat, { ready: true }),
        updatedAt: new Date(),
      })
      .where(eq(jokerMatches.id, row.id))
      .returning();

    const seatsAfter = getRawSeats(withReady!);
    const allFilled = seatsAfter.every((s) => s.type === "human" || s.type === "bot");
    const allHumansReady = seatsAfter.every((s) => s.type !== "human" || s.ready);

    let finalRow = withReady!;
    if (allFilled && allHumansReady) {
      try {
        finalRow = await startOrRestartJokerGame(db, hub, withReady!, 0);
      } catch (err) {
        return reply
          .code(400)
          .send({ error: err instanceof Error ? err.message : "Could not start match" });
      }
    }

    await broadcastJokerMatch(db, hub, finalRow, "joker:update");
    const match = await serializeJokerMatchForViewer(db, hub, finalRow, user.id);
    return reply.send({ match });
  });

  /** POST /api/joker/matches/:id/trump — call Trump suit (or No Trump) on 9-card hands */
  app.post("/api/joker/matches/:id/trump", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const { id } = request.params as { id: string };
    const parsed = trumpSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Invalid trump suit" });

    const [row] = await db.select().from(jokerMatches).where(eq(jokerMatches.id, id)).limit(1);
    if (!row || row.status !== "playing" || !row.gameState) {
      return reply.code(400).send({ error: "Match is not actively playing" });
    }
    const mySeat = findUserSeat(row, user.id);
    if (!mySeat || mySeat.type !== "human") {
      return reply.code(403).send({ error: "Not seated at this table" });
    }

    let nextState: JokerGameState;
    try {
      nextState = applyCallTrump(
        row.gameState as JokerGameState,
        mySeat.seat,
        parsed.data.trumpSuit as JokerSuit | null,
      );
      nextState = runPendingBotTurns(row, nextState);
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : "Invalid action" });
    }

    const [updated] = await db
      .update(jokerMatches)
      .set({ gameState: nextState, updatedAt: new Date() })
      .where(eq(jokerMatches.id, row.id))
      .returning();

    await broadcastJokerMatch(db, hub, updated!, "joker:update");
    const match = await serializeJokerMatchForViewer(db, hub, updated!, user.id);
    return reply.send({ match });
  });

  /** POST /api/joker/matches/:id/bid — declare tricks ("წერა") obeying Dealer Restriction */
  app.post("/api/joker/matches/:id/bid", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const { id } = request.params as { id: string };
    const parsed = bidSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Invalid bid value" });

    const [row] = await db.select().from(jokerMatches).where(eq(jokerMatches.id, id)).limit(1);
    if (!row || row.status !== "playing" || !row.gameState) {
      return reply.code(400).send({ error: "Match is not actively playing" });
    }
    const mySeat = findUserSeat(row, user.id);
    if (!mySeat || mySeat.type !== "human") {
      return reply.code(403).send({ error: "Not seated at this table" });
    }

    let nextState: JokerGameState;
    try {
      nextState = applyBid(row.gameState as JokerGameState, mySeat.seat, parsed.data.bid);
      nextState = runPendingBotTurns(row, nextState);
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : "Invalid bid" });
    }

    const finalRow =
      nextState.phase === "finished"
        ? await settleCompletedJokerMatch(db, hub, row, nextState)
        : (
            await db
              .update(jokerMatches)
              .set({ gameState: nextState, updatedAt: new Date() })
              .where(eq(jokerMatches.id, row.id))
              .returning()
          )[0]!;

    await broadcastJokerMatch(db, hub, finalRow, "joker:update");
    const match = await serializeJokerMatchForViewer(db, hub, finalRow, user.id);
    return reply.send({ match });
  });

  /** POST /api/joker/matches/:id/play — play a card (or Joker High/Low + declared suit) */
  app.post("/api/joker/matches/:id/play", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const { id } = request.params as { id: string };
    const parsed = playSchema.safeParse(request.body);
    if (!parsed.success) return reply.code(400).send({ error: "Invalid card play" });

    const [row] = await db.select().from(jokerMatches).where(eq(jokerMatches.id, id)).limit(1);
    if (!row || row.status !== "playing" || !row.gameState) {
      return reply.code(400).send({ error: "Match is not actively playing" });
    }
    const mySeat = findUserSeat(row, user.id);
    if (!mySeat || mySeat.type !== "human") {
      return reply.code(403).send({ error: "Not seated at this table" });
    }

    let nextState: JokerGameState;
    try {
      nextState = applyPlayCard(
        row.gameState as JokerGameState,
        mySeat.seat,
        parsed.data,
        secureRandomFloat,
      );
      nextState = runPendingBotTurns(row, nextState);
    } catch (err) {
      return reply.code(400).send({ error: err instanceof Error ? err.message : "Illegal play" });
    }

    const finalRow =
      nextState.phase === "finished"
        ? await settleCompletedJokerMatch(db, hub, row, nextState)
        : (
            await db
              .update(jokerMatches)
              .set({ gameState: nextState, updatedAt: new Date() })
              .where(eq(jokerMatches.id, row.id))
              .returning()
          )[0]!;

    await broadcastJokerMatch(db, hub, finalRow, "joker:update");
    const match = await serializeJokerMatchForViewer(db, hub, finalRow, user.id);
    return reply.send({ match });
  });

  /** POST /api/joker/matches/:id/forfeit — resign active match cleanly */
  app.post("/api/joker/matches/:id/forfeit", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const { id } = request.params as { id: string };

    const [row] = await db.select().from(jokerMatches).where(eq(jokerMatches.id, id)).limit(1);
    if (!row || row.status !== "playing" || !row.gameState) {
      return reply.code(400).send({ error: "No active game to forfeit" });
    }
    const mySeat = findUserSeat(row, user.id);
    if (!mySeat || mySeat.type !== "human") {
      return reply.code(403).send({ error: "Not seated at this table" });
    }

    const state = { ...(row.gameState as JokerGameState), phase: "finished" as const };
    const settled = await settleCompletedJokerMatch(db, hub, row, state, mySeat.seat);

    await broadcastJokerMatch(db, hub, settled, "joker:update");
    const match = await serializeJokerMatchForViewer(db, hub, settled, user.id);
    return reply.send({ match });
  });

  /** POST /api/joker/matches/:id/rematch — vote Retry after game_over */
  app.post("/api/joker/matches/:id/rematch", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const { id } = request.params as { id: string };

    const [row] = await db.select().from(jokerMatches).where(eq(jokerMatches.id, id)).limit(1);
    if (!row || row.status !== "game_over") {
      return reply.code(400).send({ error: "Match is not awaiting rematch" });
    }
    const mySeat = findUserSeat(row, user.id);
    if (!mySeat || mySeat.type !== "human") {
      return reply.code(403).send({ error: "Not seated at this table" });
    }

    const [withVote] = await db
      .update(jokerMatches)
      .set({
        ...seatUpdateFields(mySeat.seat, { rematch: true }),
        updatedAt: new Date(),
      })
      .where(eq(jokerMatches.id, row.id))
      .returning();

    const seatsAfter = getRawSeats(withVote!);
    const allHumansRematch = seatsAfter.every((s) => s.type !== "human" || s.rematch);

    let finalRow = withVote!;
    if (allHumansRematch) {
      const nextDealer = (withVote!.gamesPlayed % 4) as JokerSeat;
      try {
        finalRow = await startOrRestartJokerGame(db, hub, withVote!, nextDealer);
      } catch (err) {
        return reply
          .code(400)
          .send({ error: err instanceof Error ? err.message : "Rematch failed" });
      }
    }

    await broadcastJokerMatch(db, hub, finalRow, "joker:update");
    const match = await serializeJokerMatchForViewer(db, hub, finalRow, user.id);
    return reply.send({ match });
  });

  /** POST /api/joker/matches/:id/finish — close table after game_over or from lobby */
  app.post("/api/joker/matches/:id/finish", async (request, reply) => {
    const user = await requireAuth(request, reply, db);
    if (!user) return;
    const { id } = request.params as { id: string };

    const [row] = await db.select().from(jokerMatches).where(eq(jokerMatches.id, id)).limit(1);
    if (!row) return reply.code(404).send({ error: "Table not found" });
    const mySeat = findUserSeat(row, user.id);
    if (!mySeat || mySeat.type !== "human") {
      return reply.code(403).send({ error: "Not seated at this table" });
    }
    if (row.status === "playing") {
      return reply.code(400).send({ error: "Finish or forfeit the active game first" });
    }

    const nextStatus = row.status === "lobby" ? "cancelled" : "finished";
    const [updated] = await db
      .update(jokerMatches)
      .set({ status: nextStatus, finishedAt: new Date(), updatedAt: new Date() })
      .where(eq(jokerMatches.id, row.id))
      .returning();

    await broadcastJokerMatch(db, hub, updated!, "joker:update");
    const match = await serializeJokerMatchForViewer(db, hub, updated!, user.id);
    return reply.send({ match });
  });
}
