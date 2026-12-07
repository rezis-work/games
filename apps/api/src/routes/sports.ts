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
  sportsBetLegs,
  sportsBets,
  sportsEvents,
  sportsSyncState,
  sql,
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
  readonly homeScore: number | null;
  readonly awayScore: number | null;
  readonly market: string;
  readonly selection: string;
  readonly line: number | null;
  readonly odds: number;
  readonly status: string;
}

export interface SportsBetView {
  readonly id: string;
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
      homeScore: r.event.homeScore,
      awayScore: r.event.awayScore,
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

    const pricedLegs: Array<{
      eventId: string;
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
      pricedLegs.push({
        eventId: leg.eventId,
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

  // List authenticated user's Football Bets (Open & History)
  app.get("/api/sports/football/bets", async (request, reply) => {
    const me = await resolveAuthenticatedUser(db, request);
    if (!me) return reply.code(401).send({ error: "Authentication required" });

    const bets = await hydrateUserBets(db, me.id, 60);
    const pendingCount = bets.filter((b) => b.status === "pending").length;
    const wonCount = bets.filter((b) => b.status === "won").length;
    const totalWagered = bets.reduce((s, b) => s + b.stake, 0);
    const totalReturned = bets.reduce((s, b) => s + b.payout, 0);

    return reply.send({
      bets,
      stats: { pendingCount, wonCount, totalWagered, totalReturned },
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
