import {
  type CasinoDatabase,
  type SportsEventRow,
  and,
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
import type { FastifyBaseLogger } from "fastify";
import type { LiveBetHub } from "../ws.js";
import { evaluateFinishedPredictions } from "./ai/queue.js";
import {
  FOOTBALL_LEAGUES,
  type FootballEventOdds,
  LEAGUE_BY_CODE,
  LEAGUE_BY_ODDS_KEY,
  type RawOddsApiEvent,
  type SportsLegStatus,
  buildCalibratedFallbackOdds,
  computeOddsRefreshIntervalHours,
  evaluateLegOutcome,
  evaluateTicketOutcome,
  extractOddsApiMarkets,
  mapFootballDataStatus,
  teamsLikelyMatch,
} from "./engine.js";
import { syncEspnSoccerScoreboard } from "./espn.js";

export interface SportsSyncConfig {
  readonly oddsApiKey?: string;
  readonly footballDataApiKey?: string;
  readonly youtubeApiKey?: string;
  readonly enabled: boolean;
  readonly logger?: FastifyBaseLogger;
}

export interface SportsSyncSummary {
  readonly footballDataSynced: number;
  readonly oddsLeaguesSynced: number;
  readonly oddsEventsUpdated: number;
  readonly settledBets: number;
  readonly creditsRemaining: number | null;
}

interface FootballDataMatchPayload {
  readonly id: number;
  readonly utcDate: string;
  readonly status: string;
  readonly competition?: {
    readonly code?: string;
    readonly name?: string;
    readonly emblem?: string;
  };
  readonly homeTeam?: {
    readonly name?: string;
    readonly shortName?: string;
    readonly crest?: string;
  };
  readonly awayTeam?: {
    readonly name?: string;
    readonly shortName?: string;
    readonly crest?: string;
  };
  readonly score?: {
    readonly fullTime?: { readonly home: number | null; readonly away: number | null };
    readonly halfTime?: { readonly home: number | null; readonly away: number | null };
  };
}

function formatIsoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

async function getSyncRecord(db: CasinoDatabase, key: string) {
  const [row] = await db
    .select()
    .from(sportsSyncState)
    .where(eq(sportsSyncState.key, key))
    .limit(1);
  return row ?? null;
}

async function upsertSyncRecord(
  db: CasinoDatabase,
  key: string,
  patch: {
    creditsRemaining?: number | null;
    creditsUsed?: number | null;
    metaJson?: Record<string, unknown>;
  } = {},
): Promise<void> {
  const now = new Date();
  await db
    .insert(sportsSyncState)
    .values({
      key,
      lastSyncedAt: now,
      creditsRemaining: patch.creditsRemaining ?? null,
      creditsUsed: patch.creditsUsed ?? null,
      metaJson: patch.metaJson ?? null,
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: sportsSyncState.key,
      set: {
        lastSyncedAt: now,
        ...(patch.creditsRemaining !== undefined
          ? { creditsRemaining: patch.creditsRemaining }
          : {}),
        ...(patch.creditsUsed !== undefined ? { creditsUsed: patch.creditsUsed } : {}),
        ...(patch.metaJson !== undefined ? { metaJson: patch.metaJson } : {}),
        updatedAt: now,
      },
    });
}

/**
 * Syncs fixtures, club logos, and live/final scores across ALL free competitions
 * in a SINGLE Football-Data.org HTTP call (10 req/min free, unlimited monthly!).
 */
export async function syncFootballDataFixtures(
  db: CasinoDatabase,
  apiKey: string,
  options?: { force?: boolean; minIntervalMs?: number; logger?: FastifyBaseLogger },
): Promise<number> {
  const stateKey = "football-data:matches";
  const minIntervalMs = options?.minIntervalMs ?? 2 * 60_000;
  if (!options?.force) {
    const prev = await getSyncRecord(db, stateKey);
    if (prev && Date.now() - prev.lastSyncedAt.getTime() < minIntervalMs) {
      return 0;
    }
  }

  const now = new Date();
  const from = new Date(now.getTime() - 2 * 86_400_000);
  const to = new Date(now.getTime() + 7 * 86_400_000);
  const url = `https://api.football-data.org/v4/matches?dateFrom=${formatIsoDate(from)}&dateTo=${formatIsoDate(to)}`;

  const res = await fetch(url, {
    headers: { "X-Auth-Token": apiKey },
    signal: AbortSignal.timeout(12_000),
  });

  if (!res.ok) {
    options?.logger?.warn(
      { status: res.status },
      "Football-Data.org fixtures sync returned non-200 status",
    );
    return 0;
  }

  const payload = (await res.json()) as { matches?: FootballDataMatchPayload[] };
  const matches = payload.matches ?? [];

  // Load existing rows within the window for cross-matching (Football-Data <-> Odds API)
  const existingWindow = await db
    .select()
    .from(sportsEvents)
    .where(
      and(
        gte(sportsEvents.commenceTime, new Date(from.getTime() - 86_400_000)),
        lte(sportsEvents.commenceTime, new Date(to.getTime() + 86_400_000)),
      ),
    );

  const byFdId = new Map<number, SportsEventRow>();
  for (const row of existingWindow) {
    if (row.footballDataId !== null) {
      byFdId.set(row.footballDataId, row);
    }
  }

  let synced = 0;

  for (const m of matches) {
    const compCode = m.competition?.code;
    const homeName = m.homeTeam?.name;
    const awayName = m.awayTeam?.name;
    if (!compCode || !homeName || !awayName || !m.utcDate) continue;

    const league = LEAGUE_BY_CODE.get(compCode);
    const commenceTime = new Date(m.utcDate);
    if (Number.isNaN(commenceTime.getTime())) continue;

    const mappedStatus = mapFootballDataStatus(m.status);
    const homeScore = m.score?.fullTime?.home ?? null;
    const awayScore = m.score?.fullTime?.away ?? null;
    const halfTimeHome = m.score?.halfTime?.home ?? null;
    const halfTimeAway = m.score?.halfTime?.away ?? null;

    let matchedRow = byFdId.get(m.id);

    // If not found by footballDataId, check if an Odds API event already exists for this match!
    if (!matchedRow) {
      matchedRow = existingWindow.find(
        (row) =>
          row.footballDataId === null &&
          row.leagueCode === compCode &&
          Math.abs(row.commenceTime.getTime() - commenceTime.getTime()) <= 45 * 60_000 &&
          teamsLikelyMatch(row.homeTeam, homeName) &&
          teamsLikelyMatch(row.awayTeam, awayName),
      );
    }

    if (matchedRow) {
      const existingOdds = matchedRow.oddsJson as FootballEventOdds | null;
      const oddsJson =
        existingOdds ?? buildCalibratedFallbackOdds(`${compCode}:${homeName}:${awayName}:${m.id}`);

      await db
        .update(sportsEvents)
        .set({
          footballDataId: m.id,
          leagueCode: compCode,
          leagueName: league?.name ?? m.competition?.name ?? compCode,
          leagueEmblem: m.competition?.emblem ?? matchedRow.leagueEmblem,
          oddsSportKey: league?.oddsSportKey ?? matchedRow.oddsSportKey,
          homeTeam: homeName,
          awayTeam: awayName,
          homeShortName: m.homeTeam?.shortName ?? matchedRow.homeShortName,
          awayShortName: m.awayTeam?.shortName ?? matchedRow.awayShortName,
          homeCrest: m.homeTeam?.crest ?? matchedRow.homeCrest,
          awayCrest: m.awayTeam?.crest ?? matchedRow.awayCrest,
          commenceTime,
          status: mappedStatus,
          homeScore,
          awayScore,
          halfTimeHome,
          halfTimeAway,
          oddsJson,
          updatedAt: new Date(),
        })
        .where(eq(sportsEvents.id, matchedRow.id));
    } else {
      const oddsJson = buildCalibratedFallbackOdds(`${compCode}:${homeName}:${awayName}:${m.id}`);
      const [inserted] = await db
        .insert(sportsEvents)
        .values({
          footballDataId: m.id,
          leagueCode: compCode,
          leagueName: league?.name ?? m.competition?.name ?? compCode,
          leagueEmblem: m.competition?.emblem ?? null,
          oddsSportKey: league?.oddsSportKey ?? null,
          homeTeam: homeName,
          awayTeam: awayName,
          homeShortName: m.homeTeam?.shortName ?? null,
          awayShortName: m.awayTeam?.shortName ?? null,
          homeCrest: m.homeTeam?.crest ?? null,
          awayCrest: m.awayTeam?.crest ?? null,
          commenceTime,
          status: mappedStatus,
          homeScore,
          awayScore,
          halfTimeHome,
          halfTimeAway,
          oddsJson,
          oddsUpdatedAt: new Date(),
        })
        .onConflictDoNothing()
        .returning();

      if (inserted) {
        existingWindow.push(inserted);
        byFdId.set(m.id, inserted);
      }
    }
    synced += 1;
  }

  await upsertSyncRecord(db, stateKey, {
    metaJson: { matchesCount: synced, from: formatIsoDate(from), to: formatIsoDate(to) },
  });

  return synced;
}

/**
 * Syncs real bookmaker odds (1X2 + O/U 2.5 + derived Double Chance & BTTS) from The Odds API
 * ONLY for leagues that have upcoming matches AND whose persistent per-league cooldown has elapsed.
 * Automatically throttles based on `x-requests-remaining` so 500 free credits/month NEVER run dry!
 */
export async function syncOddsApiMarkets(
  db: CasinoDatabase,
  apiKey: string,
  options?: { maxLeaguesPerRun?: number; logger?: FastifyBaseLogger },
): Promise<{ leaguesSynced: number; eventsUpdated: number; creditsRemaining: number | null }> {
  const quotaRec = await getSyncRecord(db, "odds:quota");
  let creditsRemaining: number | null = quotaRec?.creditsRemaining ?? null;

  // On the 1st of a new UTC month, The Odds API resets free credits back to 500!
  if (quotaRec && creditsRemaining !== null && creditsRemaining <= 5) {
    const prevMonth = `${quotaRec.lastSyncedAt.getUTCFullYear()}-${quotaRec.lastSyncedAt.getUTCMonth()}`;
    const curNow = new Date();
    const curMonth = `${curNow.getUTCFullYear()}-${curNow.getUTCMonth()}`;
    if (prevMonth !== curMonth) {
      creditsRemaining = 500;
    }
  }

  const refreshHours = computeOddsRefreshIntervalHours(creditsRemaining);
  if (refreshHours === null) {
    return { leaguesSynced: 0, eventsUpdated: 0, creditsRemaining };
  }

  const now = new Date();
  const next7d = new Date(now.getTime() + 7 * 86_400_000);

  // Discover which leagues actually have upcoming matches right now (don't waste credits on idle leagues!)
  const upcomingRows = await db
    .select()
    .from(sportsEvents)
    .where(
      and(
        eq(sportsEvents.status, "upcoming"),
        gte(sportsEvents.commenceTime, now),
        lte(sportsEvents.commenceTime, next7d),
      ),
    );

  const activeKeysSet = new Set<string>();
  for (const row of upcomingRows) {
    if (row.oddsSportKey) activeKeysSet.add(row.oddsSportKey);
  }

  // Fallback if Football-Data wasn't synced yet: check top 4 European leagues
  if (activeKeysSet.size === 0) {
    for (const key of [
      "soccer_uefa_champs_league",
      "soccer_epl",
      "soccer_spain_la_liga",
      "soccer_italy_serie_a",
    ]) {
      activeKeysSet.add(key);
    }
  }

  // Sort by league priority (Champions League, EPL, La Liga, Serie A, Bundesliga, Ligue 1 first)
  const orderedKeys = Array.from(activeKeysSet).sort((a, b) => {
    const pa = LEAGUE_BY_ODDS_KEY.get(a)?.priority ?? 99;
    const pb = LEAGUE_BY_ODDS_KEY.get(b)?.priority ?? 99;
    return pa - pb;
  });

  const maxLeagues = options?.maxLeaguesPerRun ?? 6;
  const refreshMs = refreshHours * 3_600_000;
  let leaguesSynced = 0;
  let eventsUpdated = 0;

  for (const sportKey of orderedKeys) {
    if (leaguesSynced >= maxLeagues) break;
    if (creditsRemaining !== null && creditsRemaining <= 5) break;

    const leagueSyncKey = `odds:${sportKey}`;
    const prevLeagueSync = await getSyncRecord(db, leagueSyncKey);
    if (prevLeagueSync && Date.now() - prevLeagueSync.lastSyncedAt.getTime() < refreshMs) {
      continue;
    }

    const url = `https://api.the-odds-api.com/v4/sports/${encodeURIComponent(sportKey)}/odds?apiKey=${encodeURIComponent(apiKey)}&regions=eu&markets=h2h,totals&oddsFormat=decimal`;

    let res: Response;
    try {
      res = await fetch(url, { signal: AbortSignal.timeout(12_000) });
    } catch (err) {
      options?.logger?.warn({ sportKey, err }, "The Odds API network error");
      continue;
    }

    const remHeader = res.headers.get("x-requests-remaining");
    const usedHeader = res.headers.get("x-requests-used");
    const parsedRem = remHeader ? Number.parseInt(remHeader, 10) : Number.NaN;
    const parsedUsed = usedHeader ? Number.parseInt(usedHeader, 10) : Number.NaN;

    if (Number.isFinite(parsedRem)) {
      creditsRemaining = parsedRem;
      await upsertSyncRecord(db, "odds:quota", {
        creditsRemaining: parsedRem,
        creditsUsed: Number.isFinite(parsedUsed) ? parsedUsed : null,
        metaJson: { lastSportKey: sportKey, refreshHours },
      });
    }

    if (!res.ok) {
      options?.logger?.warn(
        { sportKey, status: res.status, creditsRemaining },
        "The Odds API returned non-200 status",
      );
      // Record attempt so we don't retry a temporarily unavailable/out-of-season league immediately
      await upsertSyncRecord(db, leagueSyncKey, { metaJson: { status: res.status } });
      continue;
    }

    const rawEvents = (await res.json()) as RawOddsApiEvent[];
    const leagueMeta = LEAGUE_BY_ODDS_KEY.get(sportKey);
    const leagueCode =
      leagueMeta?.code ??
      sportKey
        .replace(/^soccer_/, "")
        .toUpperCase()
        .slice(0, 16);
    const leagueName = leagueMeta?.name ?? rawEvents[0]?.sport_title ?? sportKey;

    const candidateRows = await db
      .select()
      .from(sportsEvents)
      .where(
        and(
          eq(sportsEvents.leagueCode, leagueCode),
          gte(sportsEvents.commenceTime, new Date(now.getTime() - 6 * 3_600_000)),
        ),
      );

    for (const raw of rawEvents) {
      const odds = extractOddsApiMarkets(raw);
      if (!odds) continue;

      const kickoff = new Date(raw.commence_time);
      if (Number.isNaN(kickoff.getTime())) continue;

      let target = candidateRows.find((r) => r.oddsApiId === raw.id);
      if (!target) {
        target = candidateRows.find(
          (r) =>
            Math.abs(r.commenceTime.getTime() - kickoff.getTime()) <= 45 * 60_000 &&
            teamsLikelyMatch(r.homeTeam, raw.home_team) &&
            teamsLikelyMatch(r.awayTeam, raw.away_team),
        );
      }

      if (target) {
        await db
          .update(sportsEvents)
          .set({
            oddsApiId: raw.id,
            oddsSportKey: sportKey,
            oddsJson: odds,
            oddsUpdatedAt: new Date(),
            updatedAt: new Date(),
          })
          .where(eq(sportsEvents.id, target.id));
        eventsUpdated += 1;
      } else if (kickoff.getTime() > now.getTime() && kickoff.getTime() <= next7d.getTime()) {
        const [inserted] = await db
          .insert(sportsEvents)
          .values({
            oddsApiId: raw.id,
            leagueCode,
            leagueName,
            oddsSportKey: sportKey,
            homeTeam: raw.home_team,
            awayTeam: raw.away_team,
            homeShortName: raw.home_team,
            awayShortName: raw.away_team,
            commenceTime: kickoff,
            status: "upcoming",
            oddsJson: odds,
            oddsUpdatedAt: new Date(),
          })
          .onConflictDoNothing()
          .returning();
        if (inserted) {
          candidateRows.push(inserted);
          eventsUpdated += 1;
        }
      }
    }

    await upsertSyncRecord(db, leagueSyncKey, {
      creditsRemaining,
      metaJson: { rawCount: rawEvents.length },
    });
    leaguesSynced += 1;
  }

  return { leaguesSynced, eventsUpdated, creditsRemaining };
}

/**
 * Automatically settles all pending football bet legs & tickets whose matches have finished
 * (or been postponed/cancelled). Uses row-level locks (`FOR UPDATE`) to guarantee atomic payouts.
 */
export async function settlePendingSportsBets(
  db: CasinoDatabase,
  hub?: LiveBetHub,
): Promise<number> {
  const pendingLegs = await db
    .select({
      legId: sportsBetLegs.id,
      betId: sportsBetLegs.betId,
      market: sportsBetLegs.market,
      selection: sportsBetLegs.selection,
      line: sportsBetLegs.line,
      eventStatus: sportsEvents.status,
      homeScore: sportsEvents.homeScore,
      awayScore: sportsEvents.awayScore,
    })
    .from(sportsBetLegs)
    .innerJoin(sportsEvents, eq(sportsBetLegs.eventId, sportsEvents.id))
    .where(eq(sportsBetLegs.status, "pending"));

  const touchedBetIds = new Set<string>();
  const now = new Date();

  for (const leg of pendingLegs) {
    const nextStatus = evaluateLegOutcome(
      { market: leg.market, selection: leg.selection, line: leg.line },
      { status: leg.eventStatus, homeScore: leg.homeScore, awayScore: leg.awayScore },
    );
    if (nextStatus !== "pending") {
      await db
        .update(sportsBetLegs)
        .set({ status: nextStatus, settledAt: now })
        .where(eq(sportsBetLegs.id, leg.legId));
      touchedBetIds.add(leg.betId);
    }
  }

  // Also check any pending ticket whose legs are already settled
  const openTickets = await db
    .select({ id: sportsBets.id })
    .from(sportsBets)
    .where(eq(sportsBets.status, "pending"));
  for (const t of openTickets) {
    touchedBetIds.add(t.id);
  }

  if (touchedBetIds.size === 0) return 0;

  let settledCount = 0;

  for (const betId of touchedBetIds) {
    const settlement = await db.transaction(async (tx) => {
      const lockedRes = await tx.execute(
        sql`SELECT id, user_id, stake, status FROM sports_bets WHERE id = ${betId} FOR UPDATE`,
      );
      const locked = lockedRes.rows[0] as
        | { id: string; user_id: string; stake: string | number; status: string }
        | undefined;
      if (!locked || locked.status !== "pending") {
        return null;
      }

      const legs = await tx
        .select({ status: sportsBetLegs.status, odds: sportsBetLegs.odds })
        .from(sportsBetLegs)
        .where(eq(sportsBetLegs.betId, betId));

      const outcome = evaluateTicketOutcome(
        legs.map((l) => ({ status: l.status as SportsLegStatus, odds: l.odds })),
        Number(locked.stake),
      );
      if (outcome.status === "pending") {
        return null;
      }

      await tx
        .update(sportsBets)
        .set({
          status: outcome.status,
          payout: outcome.payout,
          settledAt: now,
        })
        .where(eq(sportsBets.id, betId));

      let nextBalance: number | null = null;
      if (outcome.payout > 0) {
        const wRes = await tx.execute(
          sql`SELECT id, balance FROM wallets WHERE user_id = ${locked.user_id} FOR UPDATE`,
        );
        const wallet = wRes.rows[0] as { id: string; balance: string | number } | undefined;
        if (wallet) {
          nextBalance = Number(wallet.balance) + outcome.payout;
          await tx
            .update(wallets)
            .set({ balance: nextBalance, updatedAt: now })
            .where(eq(wallets.id, wallet.id));
          await tx.insert(ledgerEntries).values({
            walletId: wallet.id,
            userId: locked.user_id,
            type: outcome.status === "void" ? "SPORTS_VOID" : "SPORTS_WIN",
            amount: outcome.payout,
            balanceAfter: nextBalance,
            roundId: betId,
            idempotencyKey: `sports-settle:${betId}`,
          });
        }
      }

      return {
        userId: locked.user_id,
        betId,
        status: outcome.status,
        payout: outcome.payout,
        nextBalance,
      };
    });

    if (settlement) {
      settledCount += 1;
      if (hub) {
        if (settlement.nextBalance !== null) {
          hub.sendToUser(settlement.userId, {
            type: "wallet:update",
            balance: settlement.nextBalance,
          });
        }
        hub.sendToUser(settlement.userId, {
          type: "sports:settled",
          betId: settlement.betId,
          status: settlement.status,
          payout: settlement.payout,
        });
      }
    }
  }

  return settledCount;
}

/**
 * Runs a full free-tier-budgeted sync cycle:
 * 1) Football-Data.org fixtures + crests + live/final scores (FREE!)
 * 2) Auto-settle all completed bet slips
 * 3) The Odds API real bookmaker lines (only for active leagues whose 16h+ cooldown elapsed!)
 */
export async function runSportsSyncCycle(
  db: CasinoDatabase,
  config: SportsSyncConfig,
  hub?: LiveBetHub,
  options?: { forceFixtures?: boolean },
): Promise<SportsSyncSummary> {
  let footballDataSynced = 0;
  let oddsLeaguesSynced = 0;
  let oddsEventsUpdated = 0;
  let creditsRemaining: number | null = null;

  // 1. Free real-time ESPN Live & Worldwide Scoreboard sync (live clocks, live scores, 30+ leagues)
  try {
    const espnRes = await syncEspnSoccerScoreboard(db, {
      force: options?.forceFixtures,
      includeAdjacentDays: Boolean(options?.forceFixtures),
      minIntervalMs: 45_000,
      logger: config.logger,
    });
    footballDataSynced += espnRes.synced;
  } catch (err) {
    config.logger?.warn({ err }, "ESPN live scoreboard sync failed");
  }

  if (config.footballDataApiKey) {
    try {
      footballDataSynced += await syncFootballDataFixtures(db, config.footballDataApiKey, {
        force: options?.forceFixtures,
        logger: config.logger,
      });
    } catch (err) {
      config.logger?.warn({ err }, "Football-Data sync cycle failed");
    }
  }

  const settledBets = await settlePendingSportsBets(db, hub);
  await evaluateFinishedPredictions(db).catch(() => {});

  if (config.oddsApiKey) {
    try {
      const oddsRes = await syncOddsApiMarkets(db, config.oddsApiKey, {
        logger: config.logger,
      });
      oddsLeaguesSynced = oddsRes.leaguesSynced;
      oddsEventsUpdated = oddsRes.eventsUpdated;
      creditsRemaining = oddsRes.creditsRemaining;
    } catch (err) {
      config.logger?.warn({ err }, "Odds API sync cycle failed");
    }
  }

  // Also ensure any upcoming Odds-API-only events have league info synced
  if (creditsRemaining === null) {
    const q = await getSyncRecord(db, "odds:quota");
    creditsRemaining = q?.creditsRemaining ?? null;
  }

  return {
    footballDataSynced,
    oddsLeaguesSynced,
    oddsEventsUpdated,
    settledBets,
    creditsRemaining,
  };
}

/**
 * Starts the adaptive free-tier background scheduler.
 * - Polls Football-Data every 3 min ONLY when games are live or nearing finish, else every 20 min.
 * - Polls The Odds API only when a league's persistent 16h–48h cooldown expires.
 */
export function startSportsSyncWorker(
  db: CasinoDatabase,
  config: SportsSyncConfig,
  hub?: LiveBetHub,
): { stop: () => void } {
  if (!config.enabled) {
    return { stop: () => {} };
  }

  let stopped = false;
  let running = false;

  const tick = async (isStartup = false) => {
    if (stopped || running) return;
    running = true;
    try {
      const now = new Date();
      const activeWindowStart = new Date(now.getTime() - 180 * 60_000);
      const activeWindowEnd = new Date(now.getTime() + 15 * 60_000);

      const liveOrKickoff = await db
        .select({ id: sportsEvents.id })
        .from(sportsEvents)
        .where(
          and(
            inArray(sportsEvents.status, ["live", "upcoming"]),
            gte(sportsEvents.commenceTime, activeWindowStart),
            lte(sportsEvents.commenceTime, activeWindowEnd),
          ),
        )
        .limit(1);

      const hasActiveWindow = liveOrKickoff.length > 0;

      // Always keep ESPN live scores fresh (45s during live/kickoff windows, 5 min otherwise)
      try {
        await syncEspnSoccerScoreboard(db, {
          includeAdjacentDays: isStartup,
          minIntervalMs: hasActiveWindow ? 45_000 : 5 * 60_000,
          logger: config.logger,
        });
      } catch (err) {
        config.logger?.warn({ err }, "ESPN background sync tick failed");
      }

      const minFixturesIntervalMs = isStartup
        ? 3 * 60_000
        : hasActiveWindow
          ? 3 * 60_000
          : 20 * 60_000;

      if (config.footballDataApiKey) {
        await syncFootballDataFixtures(db, config.footballDataApiKey, {
          minIntervalMs: minFixturesIntervalMs,
          logger: config.logger,
        });
      }

      await settlePendingSportsBets(db, hub);

      if (config.oddsApiKey) {
        await syncOddsApiMarkets(db, config.oddsApiKey, {
          logger: config.logger,
        });
      }
    } catch (err) {
      config.logger?.warn({ err }, "Sports background sync tick failed");
    } finally {
      running = false;
    }
  };

  const startupTimer = setTimeout(() => {
    void tick(true);
  }, 2_000);
  startupTimer.unref();

  const intervalTimer = setInterval(() => {
    void tick(false);
  }, 60_000);
  intervalTimer.unref();

  return {
    stop() {
      stopped = true;
      clearTimeout(startupTimer);
      clearInterval(intervalTimer);
    },
  };
}

export function getSupportedLeagueOrder(): readonly string[] {
  return FOOTBALL_LEAGUES.map((l) => l.code);
}
