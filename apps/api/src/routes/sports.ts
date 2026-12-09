import {
  type CasinoDatabase,
  type SportsEventRow,
  and,
  asc,
  desc,
  eq,
  gte,
  inArray,
  ledgerEntries,
  lte,
  sportsAiPredictions,
  sportsBetLegs,
  sportsBets,
  sportsEvents,
  sportsSyncState,
  sql,
  users,
  wallets,
} from "@casino/db";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { resolveAuthenticatedUser } from "../security.js";
import {
  FOOTBALL_LEAGUES,
  type FootballEventOdds,
  type FootballMarket,
  type FootballSelection,
  LEAGUE_BY_CODE,
  buildCalibratedFallbackOdds,
  computeOddsRefreshIntervalHours,
  enrichEventOdds,
  resolveSelectionOdds,
} from "../sports/engine.js";
import { fetchSportsMatchDetails, syncEspnSoccerScoreboard } from "../sports/espn.js";
import {
  type SportsSyncConfig,
  runSportsSyncCycle,
  settlePendingSportsBets,
  syncFootballDataFixtures,
} from "../sports/sync.js";
import { getFootballStreamsHub, getOfficialMatchVideos } from "../sports/youtube.js";
import type { LiveBetHub } from "../ws.js";

const placeBetSchema = z.object({
  stake: z.number().int().min(100).max(1_000_000), // $1.00 to $10,000.00
  legs: z
    .array(
      z.object({
        eventId: z.string().uuid(),
        market: z.enum(["h2h", "double_chance", "totals", "btts", "dnb"]),
        selection: z.enum([
          "home",
          "draw",
          "away",
          "1x",
          "x2",
          "12",
          "over_1.5",
          "under_1.5",
          "over_2.5",
          "under_2.5",
          "over_3.5",
          "under_3.5",
          "yes",
          "no",
          "dnb_home",
          "dnb_away",
        ]),
        aiPredictionId: z.string().uuid().optional(),
      }),
    )
    .min(1)
    .max(12),
});

export interface SportsEventView {
  readonly id: string;
  readonly espnEventId: string | null;
  readonly leagueCode: string;
  readonly leagueName: string;
  readonly leagueFlag: string;
  readonly leagueEmblem: string | null;
  readonly homeTeam: string;
  readonly awayTeam: string;
  readonly homeShortName: string;
  readonly awayShortName: string;
  readonly homeCrest: string | null;
  readonly awayCrest: string | null;
  readonly commenceTime: string;
  readonly status: string;
  readonly liveClock: string | null;
  readonly homeScore: number | null;
  readonly awayScore: number | null;
  readonly halfTimeHome: number | null;
  readonly halfTimeAway: number | null;
  readonly odds: FootballEventOdds;
  readonly canBet: boolean;
}

export interface SportsBetLegView {
  readonly id: string;
  readonly eventId: string;
  readonly leagueCode: string;
  readonly leagueName: string;
  readonly leagueFlag: string;
  readonly homeTeam: string;
  readonly awayTeam: string;
  readonly homeCrest: string | null;
  readonly awayCrest: string | null;
  readonly commenceTime: string;
  readonly eventStatus: string;
  readonly liveClock: string | null;
  readonly homeScore: number | null;
  readonly awayScore: number | null;
  readonly halfTimeHome: number | null;
  readonly halfTimeAway: number | null;
  readonly market: string;
  readonly selection: string;
  readonly line: number | null;
  readonly odds: number;
  readonly status: string;
}

export interface SportsBetView {
  readonly id: string;
  readonly userId?: string;
  readonly username?: string;
  readonly ticketType: "single" | "parlay";
  readonly stake: number;
  readonly totalOdds: number;
  readonly potentialPayout: number;
  readonly payout: number;
  readonly status: "pending" | "won" | "lost" | "void";
  readonly legsCount: number;
  readonly createdAt: string;
  readonly settledAt: string | null;
  readonly legs: SportsBetLegView[];
}

export interface PublicSportsBetView extends SportsBetView {
  readonly userId: string;
  readonly username: string;
  readonly online: boolean;
}

export interface SportsLeaderboardEntry {
  readonly rank: number;
  readonly userId: string;
  readonly username: string;
  readonly online: boolean;
  readonly totalBets: number;
  readonly pendingBets: number;
  readonly wonBets: number;
  readonly lostBets: number;
  readonly voidBets: number;
  readonly winRate: number;
  readonly totalWagered: number;
  readonly totalPayout: number;
  readonly netProfit: number;
  readonly roi: number;
  readonly biggestWin: number;
  readonly bestOddsHit: number;
  readonly currentStreak: number;
}

function toEventView(row: SportsEventRow, nowMs: number): SportsEventView {
  const league = LEAGUE_BY_CODE.get(row.leagueCode);
  const rawOdds =
    (row.oddsJson as FootballEventOdds | null) ??
    buildCalibratedFallbackOdds(`${row.leagueCode}:${row.homeTeam}:${row.awayTeam}:${row.id}`);
  const odds = enrichEventOdds(rawOdds);
  const isUpcomingOpen = row.status === "upcoming" && row.commenceTime.getTime() > nowMs;

  return {
    id: row.id,
    espnEventId: row.espnEventId ?? null,
    leagueCode: row.leagueCode,
    leagueName: league?.name ?? row.leagueName,
    leagueFlag: league?.flag ?? "⚽",
    leagueEmblem: row.leagueEmblem,
    homeTeam: row.homeTeam,
    awayTeam: row.awayTeam,
    homeShortName: row.homeShortName ?? row.homeTeam,
    awayShortName: row.awayShortName ?? row.awayTeam,
    homeCrest: row.homeCrest,
    awayCrest: row.awayCrest,
    commenceTime: row.commenceTime.toISOString(),
    status: row.status,
    liveClock: row.liveClock ?? null,
    homeScore: row.homeScore,
    awayScore: row.awayScore,
    halfTimeHome: row.halfTimeHome,
    halfTimeAway: row.halfTimeAway,
    odds,
    canBet: isUpcomingOpen,
  };
}

async function hydrateUserBets(
  db: CasinoDatabase,
  userId: string,
  limit = 50,
): Promise<SportsBetView[]> {
  const bets = await db
    .select()
    .from(sportsBets)
    .where(eq(sportsBets.userId, userId))
    .orderBy(desc(sportsBets.createdAt))
    .limit(limit);

  if (bets.length === 0) return [];

  const betIds = bets.map((b) => b.id);
  const legRows = await db
    .select({
      leg: sportsBetLegs,
      event: sportsEvents,
    })
    .from(sportsBetLegs)
    .innerJoin(sportsEvents, eq(sportsBetLegs.eventId, sportsEvents.id))
    .where(inArray(sportsBetLegs.betId, betIds));

  const legsByBet = new Map<string, SportsBetLegView[]>();
  for (const r of legRows) {
    const league = LEAGUE_BY_CODE.get(r.event.leagueCode);
    const view: SportsBetLegView = {
      id: r.leg.id,
      eventId: r.leg.eventId,
      leagueCode: r.event.leagueCode,
      leagueName: league?.name ?? r.event.leagueName,
      leagueFlag: league?.flag ?? "⚽",
      homeTeam: r.event.homeShortName ?? r.event.homeTeam,
      awayTeam: r.event.awayShortName ?? r.event.awayTeam,
      homeCrest: r.event.homeCrest,
      awayCrest: r.event.awayCrest,
      commenceTime: r.event.commenceTime.toISOString(),
      eventStatus: r.event.status,
      liveClock: r.event.liveClock ?? null,
      homeScore: r.event.homeScore,
      awayScore: r.event.awayScore,
      halfTimeHome: r.event.halfTimeHome ?? null,
      halfTimeAway: r.event.halfTimeAway ?? null,
      market: r.leg.market,
      selection: r.leg.selection,
      line: r.leg.line,
      odds: r.leg.odds,
      status: r.leg.status,
    };
    const arr = legsByBet.get(r.leg.betId) ?? [];
    arr.push(view);
    legsByBet.set(r.leg.betId, arr);
  }

  return bets.map((b) => ({
    id: b.id,
    userId: b.userId,
    ticketType: b.ticketType === "parlay" ? "parlay" : "single",
    stake: b.stake,
    totalOdds: b.totalOdds,
    potentialPayout: b.potentialPayout,
    payout: b.payout,
    status: (b.status as SportsBetView["status"]) ?? "pending",
    legsCount: b.legsCount,
    createdAt: b.createdAt.toISOString(),
    settledAt: b.settledAt ? b.settledAt.toISOString() : null,
    legs: legsByBet.get(b.id) ?? [],
  }));
}

async function hydrateBetsByRows(
  db: CasinoDatabase,
  hub: LiveBetHub,
  rows: ReadonlyArray<{
    bet: typeof sportsBets.$inferSelect;
    username: string;
  }>,
): Promise<PublicSportsBetView[]> {
  if (rows.length === 0) return [];

  const betIds = rows.map((r) => r.bet.id);
  const legRows = await db
    .select({
      leg: sportsBetLegs,
      event: sportsEvents,
    })
    .from(sportsBetLegs)
    .innerJoin(sportsEvents, eq(sportsBetLegs.eventId, sportsEvents.id))
    .where(inArray(sportsBetLegs.betId, betIds));

  const legsByBet = new Map<string, SportsBetLegView[]>();
  for (const r of legRows) {
    const league = LEAGUE_BY_CODE.get(r.event.leagueCode);
    const view: SportsBetLegView = {
      id: r.leg.id,
      eventId: r.leg.eventId,
      leagueCode: r.event.leagueCode,
      leagueName: league?.name ?? r.event.leagueName,
      leagueFlag: league?.flag ?? "⚽",
      homeTeam: r.event.homeShortName ?? r.event.homeTeam,
      awayTeam: r.event.awayShortName ?? r.event.awayTeam,
      homeCrest: r.event.homeCrest,
      awayCrest: r.event.awayCrest,
      commenceTime: r.event.commenceTime.toISOString(),
      eventStatus: r.event.status,
      liveClock: r.event.liveClock ?? null,
      homeScore: r.event.homeScore,
      awayScore: r.event.awayScore,
      halfTimeHome: r.event.halfTimeHome ?? null,
      halfTimeAway: r.event.halfTimeAway ?? null,
      market: r.leg.market,
      selection: r.leg.selection,
      line: r.leg.line,
      odds: r.leg.odds,
      status: r.leg.status,
    };
    const arr = legsByBet.get(r.leg.betId) ?? [];
    arr.push(view);
    legsByBet.set(r.leg.betId, arr);
  }

  return rows.map(({ bet: b, username }) => ({
    id: b.id,
    userId: b.userId,
    username,
    online: hub.isOnline(b.userId),
    ticketType: b.ticketType === "parlay" ? "parlay" : "single",
    stake: b.stake,
    totalOdds: b.totalOdds,
    potentialPayout: b.potentialPayout,
    payout: b.payout,
    status: (b.status as SportsBetView["status"]) ?? "pending",
    legsCount: b.legsCount,
    createdAt: b.createdAt.toISOString(),
    settledAt: b.settledAt ? b.settledAt.toISOString() : null,
    legs: legsByBet.get(b.id) ?? [],
  }));
}

async function computeSportsLeaderboard(
  db: CasinoDatabase,
  hub: LiveBetHub,
  sort: "profit" | "won" | "winRate" | "biggestHit" | "volume",
): Promise<SportsLeaderboardEntry[]> {
  const allRows = await db
    .select({
      userId: sportsBets.userId,
      username: users.username,
      stake: sportsBets.stake,
      payout: sportsBets.payout,
      totalOdds: sportsBets.totalOdds,
      status: sportsBets.status,
      createdAt: sportsBets.createdAt,
    })
    .from(sportsBets)
    .innerJoin(users, eq(sportsBets.userId, users.id))
    .orderBy(desc(sportsBets.createdAt));

  interface Acc {
    userId: string;
    username: string;
    totalBets: number;
    pendingBets: number;
    wonBets: number;
    lostBets: number;
    voidBets: number;
    totalWagered: number;
    settledStake: number;
    totalPayout: number;
    biggestWin: number;
    bestOddsHit: number;
    settledStatusesNewestFirst: string[];
  }

  const map = new Map<string, Acc>();
  for (const r of allRows) {
    let acc = map.get(r.userId);
    if (!acc) {
      acc = {
        userId: r.userId,
        username: r.username,
        totalBets: 0,
        pendingBets: 0,
        wonBets: 0,
        lostBets: 0,
        voidBets: 0,
        totalWagered: 0,
        settledStake: 0,
        totalPayout: 0,
        biggestWin: 0,
        bestOddsHit: 0,
        settledStatusesNewestFirst: [],
      };
      map.set(r.userId, acc);
    }
    acc.totalBets++;
    acc.totalWagered += r.stake;
    if (r.status === "pending") {
      acc.pendingBets++;
    } else if (r.status === "won") {
      acc.wonBets++;
      acc.settledStake += r.stake;
      acc.totalPayout += r.payout;
      if (r.payout > acc.biggestWin) acc.biggestWin = r.payout;
      if (r.totalOdds > acc.bestOddsHit) acc.bestOddsHit = r.totalOdds;
      acc.settledStatusesNewestFirst.push("won");
    } else if (r.status === "lost") {
      acc.lostBets++;
      acc.settledStake += r.stake;
      acc.settledStatusesNewestFirst.push("lost");
    } else if (r.status === "void") {
      acc.voidBets++;
    }
  }

  const list = Array.from(map.values()).map((a) => {
    const decided = a.wonBets + a.lostBets;
    const winRate = decided > 0 ? Math.round((a.wonBets / decided) * 100) : 0;
    const netProfit = a.totalPayout - a.settledStake;
    const roi = a.settledStake > 0 ? Math.round((netProfit / a.settledStake) * 100) : 0;
    let currentStreak = 0;
    for (const st of a.settledStatusesNewestFirst) {
      if (st === "won") currentStreak++;
      else break;
    }
    return {
      rank: 0,
      userId: a.userId,
      username: a.username,
      online: hub.isOnline(a.userId),
      totalBets: a.totalBets,
      pendingBets: a.pendingBets,
      wonBets: a.wonBets,
      lostBets: a.lostBets,
      voidBets: a.voidBets,
      winRate,
      totalWagered: a.totalWagered,
      totalPayout: a.totalPayout,
      netProfit,
      roi,
      biggestWin: a.biggestWin,
      bestOddsHit: Math.round(a.bestOddsHit * 100) / 100,
      currentStreak,
    };
  });

  list.sort((a, b) => {
    if (sort === "won") return b.wonBets - a.wonBets || b.netProfit - a.netProfit;
    if (sort === "winRate") {
      // Favor bettors with at least 1 decided bet
      const aDec = a.wonBets + a.lostBets > 0 ? 1 : 0;
      const bDec = b.wonBets + b.lostBets > 0 ? 1 : 0;
      if (aDec !== bDec) return bDec - aDec;
      return b.winRate - a.winRate || b.wonBets - a.wonBets || b.netProfit - a.netProfit;
    }
    if (sort === "biggestHit") return b.biggestWin - a.biggestWin || b.bestOddsHit - a.bestOddsHit;
    if (sort === "volume") return b.totalWagered - a.totalWagered || b.totalBets - a.totalBets;
    // Default: netProfit
    return b.netProfit - a.netProfit || b.totalPayout - a.totalPayout || b.wonBets - a.wonBets;
  });

  return list.map((entry, idx) => ({ ...entry, rank: idx + 1 }));
}

export function registerSportsRoutes(
  app: FastifyInstance,
  db: CasinoDatabase,
  hub: LiveBetHub,
  syncConfig: SportsSyncConfig,
): void {
  // List cached football fixtures & odds + fast on-demand free ESPN live refresh!
  app.get("/api/sports/football/events", async (request, reply) => {
    const q = request.query as { league?: string; status?: string; search?: string };

    // Keep live scores & clocks fresh even right after cold wakeups (authenticated Football-Data + ESPN)
    if (syncConfig.enabled) {
      const wantLive = (q.status ?? "").toLowerCase() === "live";
      const liveSyncPromise = Promise.all([
        syncConfig.footballDataApiKey
          ? syncFootballDataFixtures(db, syncConfig.footballDataApiKey, {
              minIntervalMs: wantLive ? 60_000 : 120_000,
              logger: syncConfig.logger,
            }).catch(() => 0)
          : Promise.resolve(0),
        syncEspnSoccerScoreboard(db, {
          minIntervalMs: 45_000,
          logger: syncConfig.logger,
        })
          .then((r) => r.synced)
          .catch(() => 0),
      ])
        .then(async ([fdCount, espnCount]) => {
          if (fdCount + espnCount > 0) {
            await settlePendingSportsBets(db, hub);
          }
        })
        .catch(() => {});

      await Promise.race([liveSyncPromise, new Promise((resolve) => setTimeout(resolve, 2_400))]);
    }

    const now = new Date();
    const nowMs = now.getTime();
    const fromWindow = new Date(nowMs - 3 * 86_400_000);
    const toWindow = new Date(nowMs + 10 * 86_400_000);

    const rows = await db
      .select()
      .from(sportsEvents)
      .where(
        and(gte(sportsEvents.commenceTime, fromWindow), lte(sportsEvents.commenceTime, toWindow)),
      )
      .orderBy(asc(sportsEvents.commenceTime))
      .limit(280);

    // Count status buckets & leagues across full window before applying UI filters
    const counts = { upcoming: 0, live: 0, finished: 0 };
    const leagueCounts = new Map<string, number>();

    for (const r of rows) {
      if (r.status === "live") {
        counts.live += 1;
      } else if (r.status === "upcoming" && r.commenceTime.getTime() > nowMs) {
        counts.upcoming += 1;
      } else if (r.status === "finished") {
        counts.finished += 1;
      }
      if (r.status === "live" || (r.status === "upcoming" && r.commenceTime.getTime() > nowMs)) {
        leagueCounts.set(r.leagueCode, (leagueCounts.get(r.leagueCode) ?? 0) + 1);
      }
    }

    const allViews = rows.map((r) => toEventView(r, nowMs));
    const nextKickoffs = allViews
      .filter((e) => e.canBet)
      .sort((a, b) => new Date(a.commenceTime).getTime() - new Date(b.commenceTime).getTime())
      .slice(0, 6);

    const wantedStatus = (q.status ?? "upcoming").toLowerCase();
    const wantedLeague = q.league && q.league !== "ALL" ? q.league.toUpperCase() : null;
    const searchNeedle = (q.search ?? "").trim().toLowerCase();

    let filtered = allViews;

    if (wantedStatus === "upcoming") {
      filtered = filtered.filter((e) => e.canBet || e.status === "live");
    } else if (wantedStatus === "live") {
      filtered = filtered.filter((e) => e.status === "live");
    } else if (wantedStatus === "finished") {
      filtered = filtered
        .filter((e) => e.status === "finished")
        .sort((a, b) => new Date(b.commenceTime).getTime() - new Date(a.commenceTime).getTime());
    }

    if (wantedLeague) {
      filtered = filtered.filter((e) => e.leagueCode === wantedLeague);
    }

    if (searchNeedle) {
      filtered = filtered.filter(
        (e) =>
          e.homeTeam.toLowerCase().includes(searchNeedle) ||
          e.awayTeam.toLowerCase().includes(searchNeedle) ||
          e.leagueName.toLowerCase().includes(searchNeedle),
      );
    }

    // Put live matches first in upcoming/all views
    if (wantedStatus !== "finished") {
      filtered.sort((a, b) => {
        if (a.status === "live" && b.status !== "live") return -1;
        if (b.status === "live" && a.status !== "live") return 1;
        return new Date(a.commenceTime).getTime() - new Date(b.commenceTime).getTime();
      });
    }

    const syncRows = await db.select().from(sportsSyncState);
    const fdSync = syncRows.find((s) => s.key === "football-data:matches");
    const espnSync = syncRows.find((s) => s.key === "espn:live");
    const quotaSync = syncRows.find((s) => s.key === "odds:quota");
    const creditsRemaining = quotaSync?.creditsRemaining ?? null;

    const latestFixturesAt =
      espnSync && fdSync
        ? espnSync.lastSyncedAt > fdSync.lastSyncedAt
          ? espnSync.lastSyncedAt
          : fdSync.lastSyncedAt
        : (espnSync?.lastSyncedAt ?? fdSync?.lastSyncedAt ?? null);

    const leagues = FOOTBALL_LEAGUES.filter(
      (l) => (leagueCounts.get(l.code) ?? 0) > 0 || l.priority <= 6,
    ).map((l) => ({
      code: l.code,
      name: l.name,
      flag: l.flag,
      country: l.country,
      count: leagueCounts.get(l.code) ?? 0,
    }));

    if ((leagueCounts.get("INTL") ?? 0) > 0) {
      leagues.push({
        code: "INTL",
        name: "World Live",
        flag: "🌐",
        country: "World",
        count: leagueCounts.get("INTL") ?? 0,
      });
    }

    return reply.send({
      events: filtered,
      nextKickoffs,
      leagues,
      counts,
      sync: {
        lastFixturesSyncAt: latestFixturesAt?.toISOString() ?? null,
        lastOddsSyncAt: quotaSync?.lastSyncedAt.toISOString() ?? null,
        creditsRemaining,
        refreshIntervalHours: computeOddsRefreshIntervalHours(creditsRemaining),
        hasLiveFeed: true,
      },
    });
  });

  // Pro Match Center Details: Lineups/Formations, Club Squads, Live Stats, Timeline, Form & Standings
  app.get("/api/sports/football/events/:id/details", async (request, reply) => {
    const { id } = request.params as { id: string };
    const idCheck = z.string().uuid().safeParse(id);
    if (!idCheck.success) {
      return reply.code(400).send({ error: "Invalid event id" });
    }
    const [row] = await db.select().from(sportsEvents).where(eq(sportsEvents.id, id)).limit(1);
    if (!row) {
      return reply.code(404).send({ error: "Match not found" });
    }

    const details = await fetchSportsMatchDetails(db, row, {
      footballDataApiKey: syncConfig.footballDataApiKey,
    });
    return reply.send({ details });
  });

  // Official Legal YouTube Football Live Streams & League Highlights Hub (YouTube Data API v3 + Official RSS)
  app.get("/api/sports/football/streams", async (request, reply) => {
    const q = request.query as { refresh?: string };
    const hubData = await getFootballStreamsHub({
      youtubeApiKey: syncConfig.youtubeApiKey,
      forceRefresh: q.refresh === "1",
      logger: syncConfig.logger,
    });
    return reply.send(hubData);
  });

  // Per-Match Official YouTube Live Broadcast & Highlights for Match Center Modal
  app.get("/api/sports/football/events/:id/videos", async (request, reply) => {
    const { id } = request.params as { id: string };
    const idCheck = z.string().uuid().safeParse(id);
    if (!idCheck.success) {
      return reply.code(400).send({ error: "Invalid event id" });
    }
    const [row] = await db.select().from(sportsEvents).where(eq(sportsEvents.id, id)).limit(1);
    if (!row) {
      return reply.code(404).send({ error: "Match not found" });
    }

    const result = await getOfficialMatchVideos(row, {
      youtubeApiKey: syncConfig.youtubeApiKey,
      logger: syncConfig.logger,
    });
    return reply.send(result);
  });

  // Place a Single or Express (Parlay) Football Bet
  app.post("/api/sports/football/bets", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const parsed = placeBetSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({
        error: parsed.error.issues[0]?.message ?? "Invalid bet slip payload",
      });
    }

    const { stake, legs } = parsed.data;
    const uniqueEventIds = new Set(legs.map((l) => l.eventId));
    if (uniqueEventIds.size !== legs.length) {
      return reply
        .code(400)
        .send({ error: "Only one selection per match is allowed on the same ticket" });
    }

    const eventRows = await db
      .select()
      .from(sportsEvents)
      .where(inArray(sportsEvents.id, Array.from(uniqueEventIds)));

    if (eventRows.length !== uniqueEventIds.size) {
      return reply.code(404).send({ error: "One or more selected matches were not found" });
    }

    const eventById = new Map(eventRows.map((e) => [e.id, e]));
    const nowMs = Date.now();

    // Resolve any AI predictions for these events so user-followed AI picks are tracked cleanly
    const aiPredRows = await db
      .select({
        id: sportsAiPredictions.id,
        eventId: sportsAiPredictions.eventId,
        recommendedMarket: sportsAiPredictions.recommendedMarket,
        recommendedSelection: sportsAiPredictions.recommendedSelection,
        status: sportsAiPredictions.status,
      })
      .from(sportsAiPredictions)
      .where(inArray(sportsAiPredictions.eventId, Array.from(uniqueEventIds)));
    const aiPredByEvent = new Map(aiPredRows.map((p) => [p.eventId, p]));

    const pricedLegs: Array<{
      eventId: string;
      aiPredictionId: string | null;
      market: FootballMarket;
      selection: FootballSelection;
      line: number | null;
      odds: number;
    }> = [];

    for (const leg of legs) {
      const ev = eventById.get(leg.eventId)!;
      if (ev.status !== "upcoming" || ev.commenceTime.getTime() <= nowMs) {
        return reply.code(409).send({
          error: `${ev.homeShortName ?? ev.homeTeam} vs ${ev.awayShortName ?? ev.awayTeam} has already kicked off or closed`,
        });
      }
      const oddsObj =
        (ev.oddsJson as FootballEventOdds | null) ??
        buildCalibratedFallbackOdds(`${ev.leagueCode}:${ev.homeTeam}:${ev.awayTeam}:${ev.id}`);
      const resolved = resolveSelectionOdds(oddsObj, leg.market, leg.selection);
      if (!resolved || !Number.isFinite(resolved.odds) || resolved.odds < 1.01) {
        return reply.code(400).send({ error: "Selected market is not available for this match" });
      }
      const matchingPred = aiPredByEvent.get(leg.eventId);
      let linkedAiPredictionId: string | null = null;
      if (matchingPred && matchingPred.status === "completed") {
        if (leg.aiPredictionId && leg.aiPredictionId === matchingPred.id) {
          linkedAiPredictionId = matchingPred.id;
        } else if (
          matchingPred.recommendedMarket === leg.market &&
          matchingPred.recommendedSelection === leg.selection
        ) {
          linkedAiPredictionId = matchingPred.id;
        }
      }
      pricedLegs.push({
        eventId: leg.eventId,
        aiPredictionId: linkedAiPredictionId,
        market: leg.market,
        selection: leg.selection,
        line: resolved.line,
        odds: resolved.odds,
      });
    }

    const rawProduct = pricedLegs.reduce((acc, l) => acc * l.odds, 1);
    const totalOdds = Math.min(5000, Math.round(rawProduct * 100) / 100);
    const potentialPayout = Math.round(stake * totalOdds);
    const ticketType = pricedLegs.length === 1 ? "single" : "parlay";

    try {
      const outcome = await db.transaction(async (tx) => {
        const wRes = await tx.execute(
          sql`SELECT id, balance FROM wallets WHERE user_id = ${me.id} FOR UPDATE`,
        );
        const wallet = wRes.rows[0] as { id: string; balance: string | number } | undefined;
        if (!wallet) {
          throw Object.assign(new Error("Wallet not found"), { statusCode: 404 });
        }
        const curBal = Number(wallet.balance);
        if (curBal < stake) {
          throw Object.assign(new Error("Insufficient balance for this bet"), { statusCode: 400 });
        }

        const nextBal = curBal - stake;
        const [createdBet] = await tx
          .insert(sportsBets)
          .values({
            userId: me.id,
            ticketType,
            stake,
            totalOdds,
            potentialPayout,
            payout: 0,
            status: "pending",
            legsCount: pricedLegs.length,
          })
          .returning();

        await tx.insert(sportsBetLegs).values(
          pricedLegs.map((l) => ({
            betId: createdBet!.id,
            eventId: l.eventId,
            aiPredictionId: l.aiPredictionId,
            market: l.market,
            selection: l.selection,
            line: l.line,
            odds: l.odds,
            status: "pending",
          })),
        );

        await tx
          .update(wallets)
          .set({ balance: nextBal, updatedAt: new Date() })
          .where(eq(wallets.id, wallet.id));

        await tx.insert(ledgerEntries).values({
          walletId: wallet.id,
          userId: me.id,
          type: "SPORTS_BET",
          amount: -stake,
          balanceAfter: nextBal,
          roundId: createdBet!.id,
        });

        return { betId: createdBet!.id, balance: nextBal };
      });

      hub.sendToUser(me.id, { type: "wallet:update", balance: outcome.balance });

      const hydrated = await hydrateUserBets(db, me.id, 10);
      const bet = hydrated.find((b) => b.id === outcome.betId) ?? hydrated[0]!;
      return reply.code(201).send({ bet, balance: outcome.balance });
    } catch (err) {
      const code = (err as { statusCode?: number }).statusCode ?? 400;
      return reply
        .code(code)
        .send({ error: err instanceof Error ? err.message : "Could not place bet" });
    }
  });

  // List authenticated user's Football Bets (Open & History, with optional pagination)
  app.get("/api/sports/football/bets", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const q = request.query as { page?: string; pageSize?: string };
    const allBets = await hydrateUserBets(db, me.id, 200);
    const pendingCount = allBets.filter((b) => b.status === "pending").length;
    const wonCount = allBets.filter((b) => b.status === "won").length;
    const totalWagered = allBets.reduce((s, b) => s + b.stake, 0);
    const totalReturned = allBets.reduce((s, b) => s + b.payout, 0);

    const hasPaging = q.page !== undefined || q.pageSize !== undefined;
    const pageSize = Math.max(1, Math.min(50, Number(q.pageSize) || 12));
    const totalItems = allBets.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const page = Math.max(1, Math.min(totalPages, Number(q.page) || 1));
    const bets = hasPaging
      ? allBets.slice((page - 1) * pageSize, page * pageSize)
      : allBets.slice(0, 60);

    return reply.send({
      bets: bets.map((b) => ({ ...b, username: me.username })),
      stats: { pendingCount, wonCount, totalWagered, totalReturned },
      pagination: { page, pageSize, totalItems, totalPages },
    });
  });

  // PUBLIC (No login required): Paginated All-Users Football Bets Feed!
  app.get("/api/sports/football/bets/public", async (request, reply) => {
    const q = request.query as {
      page?: string;
      pageSize?: string;
      status?: string;
      username?: string;
      search?: string;
      sort?: string;
    };

    const pageSize = Math.max(1, Math.min(50, Number(q.pageSize) || 12));
    const statusFilter = (q.status ?? "all").toLowerCase();
    const usernameFilter = (q.username ?? "").trim().toLowerCase();
    const searchFilter = (q.search ?? "").trim().toLowerCase();
    const sortBy = (q.sort ?? "newest").toLowerCase();

    const orderByClause =
      sortBy === "stake"
        ? [desc(sportsBets.stake), desc(sportsBets.createdAt)]
        : sortBy === "odds"
          ? [desc(sportsBets.totalOdds), desc(sportsBets.createdAt)]
          : sortBy === "payout"
            ? [
                desc(sportsBets.payout),
                desc(sportsBets.potentialPayout),
                desc(sportsBets.createdAt),
              ]
            : [desc(sportsBets.createdAt)];

    const rawRows = await db
      .select({ bet: sportsBets, username: users.username })
      .from(sportsBets)
      .innerJoin(users, eq(sportsBets.userId, users.id))
      .orderBy(...orderByClause)
      .limit(500);

    // Compute global community summary across fetched bets
    let pendingBets = 0;
    let wonBets = 0;
    let totalWagered = 0;
    let totalPaidOut = 0;
    for (const r of rawRows) {
      totalWagered += r.bet.stake;
      totalPaidOut += r.bet.payout;
      if (r.bet.status === "pending") pendingBets++;
      else if (r.bet.status === "won") wonBets++;
    }

    // Filter by status & username first
    let filteredRows = rawRows;
    if (
      statusFilter === "pending" ||
      statusFilter === "won" ||
      statusFilter === "lost" ||
      statusFilter === "void"
    ) {
      filteredRows = filteredRows.filter((r) => r.bet.status === statusFilter);
    }
    if (usernameFilter) {
      filteredRows = filteredRows.filter((r) => r.username.toLowerCase() === usernameFilter);
    }

    // If free-text search is active (username OR match team/league), hydrate first so team search works cleanly
    if (searchFilter) {
      const hydratedAll = await hydrateBetsByRows(db, hub, filteredRows);
      const matched = hydratedAll.filter((b) => {
        if (b.username.toLowerCase().includes(searchFilter)) return true;
        if (b.id.toLowerCase().includes(searchFilter)) return true;
        return b.legs.some(
          (l) =>
            l.homeTeam.toLowerCase().includes(searchFilter) ||
            l.awayTeam.toLowerCase().includes(searchFilter) ||
            l.leagueName.toLowerCase().includes(searchFilter),
        );
      });
      const totalItems = matched.length;
      const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
      const page = Math.max(1, Math.min(totalPages, Number(q.page) || 1));
      const paged = matched.slice((page - 1) * pageSize, page * pageSize);

      return reply.send({
        bets: paged,
        pagination: { page, pageSize, totalItems, totalPages },
        summary: {
          totalBets: rawRows.length,
          pendingBets,
          wonBets,
          totalWagered,
          totalPaidOut,
        },
      });
    }

    const totalItems = filteredRows.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const page = Math.max(1, Math.min(totalPages, Number(q.page) || 1));
    const slice = filteredRows.slice((page - 1) * pageSize, page * pageSize);
    const bets = await hydrateBetsByRows(db, hub, slice);

    return reply.send({
      bets,
      pagination: { page, pageSize, totalItems, totalPages },
      summary: {
        totalBets: rawRows.length,
        pendingBets,
        wonBets,
        totalWagered,
        totalPaidOut,
      },
    });
  });

  // PUBLIC (No login required): Full details of any Football Bet Slip (for Modal & deep links)
  app.get("/api/sports/football/bets/:betId", async (request, reply) => {
    const { betId } = request.params as { betId: string };
    if (!z.string().uuid().safeParse(betId).success) {
      return reply.code(400).send({ error: "Invalid bet ID" });
    }

    const rows = await db
      .select({ bet: sportsBets, username: users.username })
      .from(sportsBets)
      .innerJoin(users, eq(sportsBets.userId, users.id))
      .where(eq(sportsBets.id, betId))
      .limit(1);

    if (rows.length === 0) {
      return reply.code(404).send({ error: "Bet ticket not found" });
    }

    const [bet] = await hydrateBetsByRows(db, hub, rows);
    const lb = await computeSportsLeaderboard(db, hub, "profit");
    const bettorRank = lb.find((e) => e.userId === bet!.userId) ?? null;

    return reply.send({ bet: bet!, bettorStats: bettorRank });
  });

  // PUBLIC (No login required): Paginated Top Football Bettors Leaderboard!
  app.get("/api/sports/football/leaderboard", async (request, reply) => {
    const q = request.query as { page?: string; pageSize?: string; sort?: string };
    const sortParam = (q.sort ?? "profit").toLowerCase();
    const sort: "profit" | "won" | "winRate" | "biggestHit" | "volume" =
      sortParam === "won" ||
      sortParam === "winrate" ||
      sortParam === "biggesthit" ||
      sortParam === "volume"
        ? sortParam === "winrate"
          ? "winRate"
          : sortParam === "biggesthit"
            ? "biggestHit"
            : (sortParam as "won" | "volume")
        : "profit";

    const pageSize = Math.max(1, Math.min(50, Number(q.pageSize) || 10));
    const all = await computeSportsLeaderboard(db, hub, sort);
    const totalItems = all.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const page = Math.max(1, Math.min(totalPages, Number(q.page) || 1));
    const leaderboard = all.slice((page - 1) * pageSize, page * pageSize);

    return reply.send({
      sort,
      leaderboard,
      pagination: { page, pageSize, totalItems, totalPages },
    });
  });

  // Budget-guarded manual refresh (respects Football-Data 2-min cooldown & Odds API 16h+ cooldown)
  app.post("/api/sports/football/sync", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const summary = await runSportsSyncCycle(db, syncConfig, hub, { forceFixtures: false });
    return reply.send({ ok: true, summary });
  });
}
