import {
  type CasinoDatabase,
  type SportsEventRow,
  and,
  eq,
  gte,
  lte,
  sportsEvents,
  sportsSyncState,
} from "@casino/db";
import type { FastifyBaseLogger } from "fastify";
import {
  type FootballEventStatus,
  LEAGUE_BY_CODE,
  LEAGUE_BY_ESPN_SLUG,
  buildCalibratedFallbackOdds,
  teamsLikelyMatch,
} from "./engine.js";

// ============================================================================
// TYPES FOR PRO MATCH CENTER MODAL (SQUADS, FORMATIONS, STATS, TIMELINE, FORM)
// ============================================================================

export interface MatchLineupPlayer {
  readonly id: string;
  readonly name: string;
  readonly shortName: string;
  readonly jersey: string;
  readonly position: string;
  readonly formationPlace: number | null;
  readonly starter: boolean;
  readonly goals: number;
  readonly yellowCard: boolean;
  readonly redCard: boolean;
  readonly subbedIn: boolean;
  readonly subbedOut: boolean;
}

export interface ClubSquadMember {
  readonly id: string;
  readonly name: string;
  readonly jersey: string;
  readonly position: string;
  readonly positionGroup: "GK" | "DEF" | "MID" | "FWD";
  readonly age: number | null;
  readonly nationality: string | null;
}

export interface MatchTeamDetail {
  readonly id: string | null;
  readonly name: string;
  readonly shortName: string;
  readonly logo: string | null;
  readonly color: string | null;
  readonly coach?: string | null;
  readonly record: string | null;
  readonly form: string | null;
  readonly formation: string | null;
  readonly lineupConfirmed: boolean;
  readonly starters: MatchLineupPlayer[];
  readonly substitutes: MatchLineupPlayer[];
  readonly squad: ClubSquadMember[];
}

export interface MatchStatComparison {
  readonly key: string;
  readonly label: string;
  readonly homeDisplay: string;
  readonly awayDisplay: string;
  readonly homeValue: number;
  readonly awayValue: number;
  readonly isPercent?: boolean;
}

export interface MatchTimelineEvent {
  readonly id: string;
  readonly minute: string;
  readonly teamSide: "home" | "away" | "neutral";
  readonly kind: "goal" | "penalty" | "own_goal" | "yellow" | "red" | "sub" | "info";
  readonly player: string;
  readonly detail: string;
}

export interface TeamRecentMatch {
  readonly id: string;
  readonly date: string;
  readonly opponentName: string;
  readonly opponentLogo: string | null;
  readonly score: string;
  readonly result: "W" | "D" | "L";
  readonly isHome: boolean;
  readonly competition: string;
}

export interface StandingRowView {
  readonly rank: number;
  readonly teamName: string;
  readonly teamLogo: string | null;
  readonly played: number;
  readonly won: number;
  readonly drawn: number;
  readonly lost: number;
  readonly gd: number;
  readonly points: number;
  readonly isHome: boolean;
  readonly isAway: boolean;
}

export interface SportsMatchDetails {
  readonly eventId: string;
  readonly espnEventId: string | null;
  readonly leagueName: string;
  readonly leagueSlug: string | null;
  readonly status: FootballEventStatus;
  readonly liveClock: string | null;
  readonly statusDetail: string | null;
  readonly venue: string | null;
  readonly city: string | null;
  readonly attendance: number | null;
  readonly referee: string | null;
  readonly homeScore: number | null;
  readonly awayScore: number | null;
  readonly home: MatchTeamDetail;
  readonly away: MatchTeamDetail;
  readonly stats: MatchStatComparison[];
  readonly timeline: MatchTimelineEvent[];
  readonly lastFive: {
    readonly home: TeamRecentMatch[];
    readonly away: TeamRecentMatch[];
  };
  readonly standings: StandingRowView[];
  readonly fetchedAt: string;
}

// ============================================================================
// ESPN LEAGUE SLUG / SEASON SLUG RESOLUTION
// ============================================================================

const SEASON_SLUG_RULES: ReadonlyArray<{ pattern: RegExp; code: string; espnSlug: string }> = [
  { pattern: /champions-league|uefa\.champions/i, code: "CL", espnSlug: "uefa.champions" },
  {
    pattern: /europa-conference|conference-league|uefa\.europa\.conf/i,
    code: "UECL",
    espnSlug: "uefa.europa.conf",
  },
  { pattern: /europa-league|uefa\.europa/i, code: "UEL", espnSlug: "uefa.europa" },
  { pattern: /english-premier-league|eng\.1/i, code: "PL", espnSlug: "eng.1" },
  {
    pattern: /english-league-championship|efl-championship|eng\.2/i,
    code: "ELC",
    espnSlug: "eng.2",
  },
  { pattern: /laliga|spanish-la-liga|esp\.1/i, code: "PD", espnSlug: "esp.1" },
  { pattern: /italian-serie-a|ita\.1/i, code: "SA", espnSlug: "ita.1" },
  { pattern: /german-bundesliga|ger\.1/i, code: "BL1", espnSlug: "ger.1" },
  { pattern: /ligue-1|french-ligue-1|fra\.1/i, code: "FL1", espnSlug: "fra.1" },
  { pattern: /eredivisie|ned\.1/i, code: "DED", espnSlug: "ned.1" },
  { pattern: /primeira-liga|portuguese|por\.1/i, code: "PPL", espnSlug: "por.1" },
  { pattern: /turkish-super-lig|tur\.1/i, code: "TSL", espnSlug: "tur.1" },
  { pattern: /scottish-premiership|sco\.1/i, code: "SPL", espnSlug: "sco.1" },
  { pattern: /\bmls\b|usa\.1|major-league-soccer/i, code: "MLS", espnSlug: "usa.1" },
  { pattern: /liga-mx|mex\.1|apertura|clausura/i, code: "LMX", espnSlug: "mex.1" },
  { pattern: /brasileir|brazilian-serie-a|bra\.1/i, code: "BSA", espnSlug: "bra.1" },
  { pattern: /argentin|arg\.1/i, code: "ARG", espnSlug: "arg.1" },
  { pattern: /saudi|ksa\.1/i, code: "KSA", espnSlug: "ksa.1" },
  { pattern: /world-cup|fifa\.world/i, code: "WC", espnSlug: "fifa.world" },
  { pattern: /uefa-euro|uefa\.euro/i, code: "EC", espnSlug: "uefa.euro" },
];

function inferLeagueFromEspnEvent(ev: Record<string, unknown>): {
  code: string;
  name: string;
  espnSlug: string | null;
  isMajor: boolean;
} {
  const season = ev.season as { slug?: string } | undefined;
  const league = ev.league as { slug?: string; name?: string; abbreviation?: string } | undefined;
  const slugHint = `${league?.slug ?? ""} ${season?.slug ?? ""}`.trim();

  if (league?.slug && LEAGUE_BY_ESPN_SLUG.has(league.slug)) {
    const meta = LEAGUE_BY_ESPN_SLUG.get(league.slug)!;
    return { code: meta.code, name: meta.name, espnSlug: league.slug, isMajor: true };
  }

  for (const rule of SEASON_SLUG_RULES) {
    if (rule.pattern.test(slugHint)) {
      const meta = LEAGUE_BY_CODE.get(rule.code);
      return {
        code: rule.code,
        name: meta?.name ?? league?.name ?? rule.code,
        espnSlug: rule.espnSlug,
        isMajor: true,
      };
    }
  }

  const fallbackName =
    league?.name ??
    (season?.slug
      ? season.slug
          .replace(/^\d{4}(-\d{2})?-/, "")
          .replace(/-/g, " ")
          .replace(/\b\w/g, (c) => c.toUpperCase())
      : "World Football");

  return {
    code: "INTL",
    name: fallbackName.slice(0, 88),
    espnSlug: league?.slug ?? null,
    isMajor: false,
  };
}

function mapEspnState(
  state: string | undefined,
  typeName: string | undefined,
): FootballEventStatus {
  const upperType = (typeName ?? "").toUpperCase();
  if (upperType.includes("POSTPONED") || upperType.includes("SUSPENDED")) return "postponed";
  if (upperType.includes("CANCELED") || upperType.includes("CANCELLED")) return "cancelled";
  switch ((state ?? "").toLowerCase()) {
    case "in":
      return "live";
    case "post":
      return "finished";
    default:
      return "upcoming";
  }
}

function extractLiveClock(statusObj: Record<string, unknown> | undefined): string | null {
  if (!statusObj) return null;
  const typeObj = statusObj.type as
    | { state?: string; shortDetail?: string; name?: string }
    | undefined;
  const state = (typeObj?.state ?? "").toLowerCase();
  const shortDetail = (typeObj?.shortDetail ?? "").trim();
  const displayClock = String(statusObj.displayClock ?? "").trim();

  if (state === "in") {
    if (/HT|Halftime/i.test(shortDetail)) return "HT";
    if (displayClock && displayClock !== "0'" && displayClock !== "0:00") {
      return displayClock.includes("'") ? displayClock : `${displayClock}'`;
    }
    if (shortDetail) return shortDetail.slice(0, 20);
    return "LIVE";
  }
  if (state === "post") {
    if (/FT|AET|PEN/i.test(shortDetail)) return shortDetail.slice(0, 12);
    return "FT";
  }
  return null;
}

function formatEspnDateParam(date: Date): string {
  const y = date.getUTCFullYear();
  const m = String(date.getUTCMonth() + 1).padStart(2, "0");
  const d = String(date.getUTCDate()).padStart(2, "0");
  return `${y}${m}${d}`;
}

function parseIntOrNull(val: unknown): number | null {
  if (val === null || val === undefined || val === "") return null;
  const n = Number.parseInt(String(val), 10);
  return Number.isFinite(n) ? n : null;
}

// ============================================================================
// REAL-TIME FREE ESPN SCOREBOARD SYNC (LIVE SCORES, CLOCKS, WORLD LEAGUES!)
// ============================================================================

/** Backoff timer if ESPN Akamai blocks datacenter IPs (403) so we fail-fast in 0ms */
let espnBlockedUntil = 0;

function isEspnTemporarilyBlocked(): boolean {
  return Date.now() < espnBlockedUntil;
}

async function fetchEspnScoreboardEvents(dateParam?: string): Promise<Record<string, unknown>[]> {
  if (isEspnTemporarilyBlocked()) return [];
  const url = dateParam
    ? `https://site.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard?dates=${dateParam}`
    : "https://site.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard";

  const res = await fetch(url, {
    headers: { Accept: "application/json", "User-Agent": "NeonVaultSports/1.0" },
    signal: AbortSignal.timeout(6_000),
  });
  if (res.status === 403) {
    espnBlockedUntil = Date.now() + 6 * 3_600_000;
    return [];
  }
  if (!res.ok) return [];
  const data = (await res.json()) as { events?: Record<string, unknown>[] };
  return data.events ?? [];
}

/**
 * Syncs real-time live football scores, exact match clocks (42', HT, 90'+3),
 * final scores, and ESPN event IDs across 30+ world leagues — 100% FREE!
 */
export async function syncEspnSoccerScoreboard(
  db: CasinoDatabase,
  options?: {
    force?: boolean;
    minIntervalMs?: number;
    includeAdjacentDays?: boolean;
    logger?: FastifyBaseLogger;
  },
): Promise<{ synced: number; liveCount: number }> {
  const stateKey = "espn:live";
  const minIntervalMs = options?.minIntervalMs ?? 45_000;

  if (!options?.force) {
    const [prev] = await db
      .select()
      .from(sportsSyncState)
      .where(eq(sportsSyncState.key, stateKey))
      .limit(1);
    if (prev && Date.now() - prev.lastSyncedAt.getTime() < minIntervalMs) {
      return { synced: 0, liveCount: 0 };
    }
  }

  const now = new Date();
  const dateParams: Array<string | undefined> = [undefined];
  if (options?.includeAdjacentDays) {
    dateParams.push(formatEspnDateParam(new Date(now.getTime() - 86_400_000)));
    dateParams.push(formatEspnDateParam(new Date(now.getTime() + 86_400_000)));
  }

  const batches = await Promise.all(
    dateParams.map((dp) => fetchEspnScoreboardEvents(dp).catch(() => [])),
  );
  const rawById = new Map<string, Record<string, unknown>>();
  for (const list of batches) {
    for (const ev of list) {
      const id = String(ev.id ?? "");
      if (id) rawById.set(id, ev);
    }
  }

  if (rawById.size === 0) {
    return { synced: 0, liveCount: 0 };
  }

  const fromWin = new Date(now.getTime() - 3 * 86_400_000);
  const toWin = new Date(now.getTime() + 5 * 86_400_000);
  const existingWindow = await db
    .select()
    .from(sportsEvents)
    .where(and(gte(sportsEvents.commenceTime, fromWin), lte(sportsEvents.commenceTime, toWin)));

  const byEspnId = new Map<string, SportsEventRow>();
  for (const row of existingWindow) {
    if (row.espnEventId) byEspnId.set(row.espnEventId, row);
  }

  let synced = 0;
  let liveCount = 0;

  for (const [espnId, raw] of rawById.entries()) {
    const comps = raw.competitions as Array<Record<string, unknown>> | undefined;
    const comp = comps?.[0];
    const competitors = comp?.competitors as Array<Record<string, unknown>> | undefined;
    if (!comp || !competitors || competitors.length < 2) continue;

    const homeComp = competitors.find((c) => c.homeAway === "home") ?? competitors[0]!;
    const awayComp = competitors.find((c) => c.homeAway === "away") ?? competitors[1]!;
    const homeTeamObj = homeComp.team as Record<string, unknown> | undefined;
    const awayTeamObj = awayComp.team as Record<string, unknown> | undefined;

    const homeName = String(homeTeamObj?.displayName ?? homeTeamObj?.name ?? "").trim();
    const awayName = String(awayTeamObj?.displayName ?? awayTeamObj?.name ?? "").trim();
    const homeShort = String(homeTeamObj?.shortDisplayName ?? homeName).trim();
    const awayShort = String(awayTeamObj?.shortDisplayName ?? awayName).trim();
    const homeLogo = typeof homeTeamObj?.logo === "string" ? homeTeamObj.logo : null;
    const awayLogo = typeof awayTeamObj?.logo === "string" ? awayTeamObj.logo : null;
    if (!homeName || !awayName) continue;

    const kickoff = new Date(String(raw.date ?? ""));
    if (Number.isNaN(kickoff.getTime())) continue;

    const statusObj = raw.status as Record<string, unknown> | undefined;
    const typeObj = statusObj?.type as { state?: string; name?: string } | undefined;
    const mappedStatus = mapEspnState(typeObj?.state, typeObj?.name);
    const liveClock = extractLiveClock(statusObj);
    if (mappedStatus === "live") liveCount += 1;

    const homeScore =
      mappedStatus === "live" || mappedStatus === "finished"
        ? parseIntOrNull(homeComp.score)
        : null;
    const awayScore =
      mappedStatus === "live" || mappedStatus === "finished"
        ? parseIntOrNull(awayComp.score)
        : null;

    const leagueInfo = inferLeagueFromEspnEvent(raw);

    let matched = byEspnId.get(espnId);
    if (!matched) {
      matched = existingWindow.find(
        (row) =>
          Math.abs(row.commenceTime.getTime() - kickoff.getTime()) <= 3 * 3_600_000 &&
          teamsLikelyMatch(row.homeTeam, homeName) &&
          teamsLikelyMatch(row.awayTeam, awayName),
      );
    }

    if (matched) {
      await db
        .update(sportsEvents)
        .set({
          espnEventId: espnId,
          espnLeagueSlug: leagueInfo.espnSlug ?? matched.espnLeagueSlug,
          homeCrest: matched.homeCrest ?? homeLogo,
          awayCrest: matched.awayCrest ?? awayLogo,
          status: mappedStatus,
          liveClock,
          homeScore: homeScore ?? matched.homeScore,
          awayScore: awayScore ?? matched.awayScore,
          updatedAt: new Date(),
        })
        .where(eq(sportsEvents.id, matched.id));
      byEspnId.set(espnId, { ...matched, espnEventId: espnId, status: mappedStatus, liveClock });
      synced += 1;
    } else if (mappedStatus === "live" || leagueInfo.isMajor) {
      // Insert LIVE matches (worldwide!) + major league fixtures not already in Football-Data
      const leagueMeta = LEAGUE_BY_CODE.get(leagueInfo.code);
      const oddsJson = buildCalibratedFallbackOdds(
        `${leagueInfo.code}:${homeName}:${awayName}:${espnId}`,
      );
      const [inserted] = await db
        .insert(sportsEvents)
        .values({
          espnEventId: espnId,
          espnLeagueSlug: leagueInfo.espnSlug,
          leagueCode: leagueInfo.code,
          leagueName: leagueMeta?.name ?? leagueInfo.name,
          oddsSportKey: leagueMeta?.oddsSportKey ?? null,
          homeTeam: homeName,
          awayTeam: awayName,
          homeShortName: homeShort,
          awayShortName: awayShort,
          homeCrest: homeLogo,
          awayCrest: awayLogo,
          commenceTime: kickoff,
          status: mappedStatus,
          liveClock,
          homeScore,
          awayScore,
          oddsJson,
          oddsUpdatedAt: new Date(),
        })
        .onConflictDoNothing()
        .returning();
      if (inserted) {
        existingWindow.push(inserted);
        byEspnId.set(espnId, inserted);
        synced += 1;
      }
    }
  }

  const syncNow = new Date();
  await db
    .insert(sportsSyncState)
    .values({
      key: stateKey,
      lastSyncedAt: syncNow,
      metaJson: { synced, liveCount, fetchedCount: rawById.size },
      updatedAt: syncNow,
    })
    .onConflictDoUpdate({
      target: sportsSyncState.key,
      set: {
        lastSyncedAt: syncNow,
        metaJson: { synced, liveCount, fetchedCount: rawById.size },
        updatedAt: syncNow,
      },
    });

  return { synced, liveCount };
}

// ============================================================================
// MATCH CENTER DETAILS (LINEUPS, FORMATION, CLUB SQUADS, STATS, TIMELINE, FORM)
// ============================================================================

const detailsCache = new Map<string, { expiresAt: number; data: SportsMatchDetails }>();
const rosterCache = new Map<string, { expiresAt: number; data: ClubSquadMember[] }>();
const fdTeamCache = new Map<
  number,
  { expiresAt: number; squad: ClubSquadMember[]; coach: string | null; venue: string | null }
>();
const fdStandingsCache = new Map<
  string,
  { expiresAt: number; rows: Array<Record<string, unknown>> }
>();
const fdRecentCache = new Map<
  number,
  { expiresAt: number; games: TeamRecentMatch[]; form: string | null }
>();

function mapFdPositionGroup(rawPos: string | null | undefined): {
  abbr: string;
  group: "GK" | "DEF" | "MID" | "FWD";
} {
  const p = (rawPos ?? "").toLowerCase();
  if (p.includes("goalkeeper")) return { abbr: "GK", group: "GK" };
  if (p.includes("back") || p.includes("defen")) return { abbr: "DEF", group: "DEF" };
  if (
    p.includes("forward") ||
    p.includes("striker") ||
    p.includes("winger") ||
    p.includes("offen")
  ) {
    return { abbr: "FWD", group: "FWD" };
  }
  return { abbr: "MID", group: "MID" };
}

function calcAge(dob: string | null | undefined): number | null {
  if (!dob) return null;
  const d = new Date(dob);
  if (Number.isNaN(d.getTime())) return null;
  const diff = Date.now() - d.getTime();
  return Math.floor(diff / (365.25 * 86_400_000));
}

async function fetchFootballDataJson<T>(path: string, apiKey: string): Promise<T | null> {
  try {
    const res = await fetch(`https://api.football-data.org/v4${path}`, {
      headers: { "X-Auth-Token": apiKey },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) return null;
    return (await res.json()) as T;
  } catch {
    return null;
  }
}

async function fetchFdTeamDetails(
  teamId: number,
  apiKey: string,
): Promise<{ squad: ClubSquadMember[]; coach: string | null; venue: string | null }> {
  const cached = fdTeamCache.get(teamId);
  if (cached && cached.expiresAt > Date.now()) {
    return { squad: cached.squad, coach: cached.coach, venue: cached.venue };
  }
  const raw = await fetchFootballDataJson<{
    venue?: string | null;
    coach?: { name?: string | null } | null;
    squad?: Array<{
      id?: number;
      name?: string;
      position?: string | null;
      dateOfBirth?: string | null;
      nationality?: string | null;
      shirtNumber?: number | null;
    }>;
  }>(`/teams/${teamId}`, apiKey);

  if (!raw) return { squad: [], coach: null, venue: null };

  const groupOrder: Record<string, number> = { GK: 0, DEF: 1, MID: 2, FWD: 3 };
  const squad: ClubSquadMember[] = (raw.squad ?? []).map((p, idx) => {
    const mapped = mapFdPositionGroup(p.position);
    return {
      id: String(p.id ?? idx),
      name: String(p.name ?? "Player"),
      jersey: p.shirtNumber ? String(p.shirtNumber) : "–",
      position: mapped.abbr,
      positionGroup: mapped.group,
      age: calcAge(p.dateOfBirth),
      nationality: p.nationality ?? null,
    };
  });
  squad.sort((a, b) => {
    const g = (groupOrder[a.positionGroup] ?? 9) - (groupOrder[b.positionGroup] ?? 9);
    if (g !== 0) return g;
    return a.name.localeCompare(b.name);
  });

  const out = {
    squad,
    coach: raw.coach?.name ?? null,
    venue: raw.venue ?? null,
  };
  fdTeamCache.set(teamId, { expiresAt: Date.now() + 24 * 3_600_000, ...out });
  return out;
}

async function fetchFdRecentForm(
  teamId: number,
  apiKey: string,
): Promise<{ games: TeamRecentMatch[]; form: string | null }> {
  const cached = fdRecentCache.get(teamId);
  if (cached && cached.expiresAt > Date.now()) {
    return { games: cached.games, form: cached.form };
  }
  const raw = await fetchFootballDataJson<{
    matches?: Array<{
      id?: number;
      utcDate?: string;
      competition?: { name?: string; code?: string };
      homeTeam?: { id?: number; shortName?: string; name?: string; crest?: string };
      awayTeam?: { id?: number; shortName?: string; name?: string; crest?: string };
      score?: { fullTime?: { home?: number | null; away?: number | null } };
    }>;
  }>(`/teams/${teamId}/matches?status=FINISHED&limit=5`, apiKey);

  if (!raw?.matches) return { games: [], form: null };

  const games: TeamRecentMatch[] = raw.matches
    .slice(-5)
    .reverse()
    .map((m) => {
      const isHome = m.homeTeam?.id === teamId;
      const opp = isHome ? m.awayTeam : m.homeTeam;
      const hs = m.score?.fullTime?.home ?? 0;
      const as = m.score?.fullTime?.away ?? 0;
      const myGoals = isHome ? hs : as;
      const oppGoals = isHome ? as : hs;
      const result: "W" | "D" | "L" = myGoals > oppGoals ? "W" : myGoals < oppGoals ? "L" : "D";
      return {
        id: String(m.id ?? Math.random()),
        date: m.utcDate ?? "",
        opponentName: opp?.shortName ?? opp?.name ?? "Club",
        opponentLogo: opp?.crest ?? null,
        score: `${hs}-${as}`,
        result,
        isHome,
        competition: m.competition?.code ?? m.competition?.name ?? "",
      };
    });

  const form = games
    .slice()
    .reverse()
    .map((g) => g.result)
    .join("");
  fdRecentCache.set(teamId, {
    expiresAt: Date.now() + 60 * 60_000,
    games,
    form: form || null,
  });
  return { games, form: form || null };
}

async function fetchFdStandings(
  leagueCode: string,
  homeTeamId: number | null,
  awayTeamId: number | null,
  homeName: string,
  awayName: string,
  apiKey: string,
): Promise<{
  standings: StandingRowView[];
  homeRecord: string | null;
  awayRecord: string | null;
}> {
  let tableRows: Array<Record<string, unknown>> = [];
  const cached = fdStandingsCache.get(leagueCode);
  if (cached && cached.expiresAt > Date.now()) {
    tableRows = cached.rows;
  } else {
    const raw = await fetchFootballDataJson<{
      standings?: Array<{ type?: string; table?: Array<Record<string, unknown>> }>;
    }>(`/competitions/${encodeURIComponent(leagueCode)}/standings`, apiKey);
    const total = raw?.standings?.find((s) => s.type === "TOTAL") ?? raw?.standings?.[0];
    tableRows = total?.table ?? [];
    if (tableRows.length > 0) {
      fdStandingsCache.set(leagueCode, {
        expiresAt: Date.now() + 30 * 60_000,
        rows: tableRows,
      });
    }
  }

  if (tableRows.length === 0) {
    return { standings: [], homeRecord: null, awayRecord: null };
  }

  let homeRecord: string | null = null;
  let awayRecord: string | null = null;

  const mappedAll: StandingRowView[] = tableRows.map((ent, idx) => {
    const tm = ent.team as
      | { id?: number; shortName?: string; name?: string; crest?: string }
      | undefined;
    const isHome = Boolean(
      (homeTeamId && tm?.id === homeTeamId) || (tm?.name && teamsLikelyMatch(tm.name, homeName)),
    );
    const isAway = Boolean(
      (awayTeamId && tm?.id === awayTeamId) || (tm?.name && teamsLikelyMatch(tm.name, awayName)),
    );
    const won = Number(ent.won ?? 0);
    const drawn = Number(ent.draw ?? 0);
    const lost = Number(ent.lost ?? 0);
    if (isHome) homeRecord = `${won}-${drawn}-${lost}`;
    if (isAway) awayRecord = `${won}-${drawn}-${lost}`;

    return {
      rank: Number(ent.position ?? idx + 1),
      teamName: tm?.shortName ?? tm?.name ?? "Club",
      teamLogo: tm?.crest ?? null,
      played: Number(ent.playedGames ?? 0),
      won,
      drawn,
      lost,
      gd: Number(ent.goalDifference ?? 0),
      points: Number(ent.points ?? 0),
      isHome,
      isAway,
    };
  });

  const keepIdx = new Set<number>([0, 1, 2, 3]);
  mappedAll.forEach((r, i) => {
    if (r.isHome || r.isAway) {
      keepIdx.add(Math.max(0, i - 1));
      keepIdx.add(i);
      keepIdx.add(Math.min(mappedAll.length - 1, i + 1));
    }
  });

  const standings: StandingRowView[] = [];
  for (const i of Array.from(keepIdx).sort((a, b) => a - b)) {
    const entry = mappedAll[i];
    if (entry) standings.push(entry);
  }
  return { standings, homeRecord, awayRecord };
}

async function fetchFootballDataMatchDetails(
  row: SportsEventRow,
  fallback: SportsMatchDetails,
  apiKey: string,
): Promise<SportsMatchDetails> {
  if (!row.footballDataId) return fallback;

  const matchRaw = await fetchFootballDataJson<{
    venue?: string | null;
    status?: string;
    matchday?: number | null;
    homeTeam?: { id?: number; name?: string; shortName?: string; crest?: string };
    awayTeam?: { id?: number; name?: string; shortName?: string; crest?: string };
    score?: { fullTime?: { home?: number | null; away?: number | null } };
    referees?: Array<{ name?: string; type?: string }>;
  }>(`/matches/${row.footballDataId}`, apiKey);

  const homeId = matchRaw?.homeTeam?.id ?? null;
  const awayId = matchRaw?.awayTeam?.id ?? null;
  const mainRef =
    matchRaw?.referees?.find((r) => r.type === "REFEREE")?.name ??
    matchRaw?.referees?.[0]?.name ??
    null;

  // Fetch both club squads + league standings in parallel (heavily cached!)
  const [homeTeamData, awayTeamData, standingsRes] = await Promise.all([
    homeId
      ? fetchFdTeamDetails(homeId, apiKey)
      : Promise.resolve({ squad: [], coach: null, venue: null }),
    awayId
      ? fetchFdTeamDetails(awayId, apiKey)
      : Promise.resolve({ squad: [], coach: null, venue: null }),
    fetchFdStandings(row.leagueCode, homeId, awayId, row.homeTeam, row.awayTeam, apiKey),
  ]);

  // Also fetch Last 5 recent results for both clubs
  const [homeRecent, awayRecent] = await Promise.all([
    homeId ? fetchFdRecentForm(homeId, apiKey) : Promise.resolve({ games: [], form: null }),
    awayId ? fetchFdRecentForm(awayId, apiKey) : Promise.resolve({ games: [], form: null }),
  ]);

  const venue = matchRaw?.venue ?? homeTeamData.venue ?? null;

  return {
    ...fallback,
    venue,
    referee: mainRef,
    homeScore: matchRaw?.score?.fullTime?.home ?? fallback.homeScore,
    awayScore: matchRaw?.score?.fullTime?.away ?? fallback.awayScore,
    home: {
      ...fallback.home,
      id: homeId ? String(homeId) : null,
      logo: matchRaw?.homeTeam?.crest ?? fallback.home.logo,
      coach: homeTeamData.coach,
      record: standingsRes.homeRecord,
      form: homeRecent.form,
      squad: homeTeamData.squad,
    },
    away: {
      ...fallback.away,
      id: awayId ? String(awayId) : null,
      logo: matchRaw?.awayTeam?.crest ?? fallback.away.logo,
      coach: awayTeamData.coach,
      record: standingsRes.awayRecord,
      form: awayRecent.form,
      squad: awayTeamData.squad,
    },
    lastFive: {
      home: homeRecent.games,
      away: awayRecent.games,
    },
    standings: standingsRes.standings,
    fetchedAt: new Date().toISOString(),
  };
}

function mapPositionGroup(posAbbr: string): "GK" | "DEF" | "MID" | "FWD" {
  const p = posAbbr.toUpperCase();
  if (p === "G" || p === "GK") return "GK";
  if (p.includes("D") || p.includes("B") || p === "SW") return "DEF";
  if (p.includes("F") || p.includes("ST") || p.includes("CF") || p === "A") return "FWD";
  return "MID";
}

async function fetchClubSquad(leagueSlug: string, teamId: string): Promise<ClubSquadMember[]> {
  const key = `${leagueSlug}:${teamId}`;
  const cached = rosterCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.data;

  try {
    const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${encodeURIComponent(leagueSlug)}/teams/${encodeURIComponent(teamId)}/roster`;
    const res = await fetch(url, {
      headers: { Accept: "application/json", "User-Agent": "NeonVaultSports/1.0" },
      signal: AbortSignal.timeout(7_000),
    });
    if (!res.ok) return [];
    const data = (await res.json()) as { athletes?: Array<Record<string, unknown>> };
    const athletes = data.athletes ?? [];
    const squad: ClubSquadMember[] = athletes.map((a) => {
      const posObj = a.position as { abbreviation?: string; name?: string } | undefined;
      const flagObj = a.flag as { alt?: string } | undefined;
      const pos = String(posObj?.abbreviation ?? "M");
      return {
        id: String(a.id ?? ""),
        name: String(a.displayName ?? a.fullName ?? "Player"),
        jersey: String(a.jersey ?? "–"),
        position: pos,
        positionGroup: mapPositionGroup(pos),
        age: typeof a.age === "number" ? a.age : null,
        nationality: flagObj?.alt ? String(flagObj.alt) : null,
      };
    });

    const groupOrder: Record<string, number> = { GK: 0, DEF: 1, MID: 2, FWD: 3 };
    squad.sort((a, b) => {
      const gDiff = (groupOrder[a.positionGroup] ?? 9) - (groupOrder[b.positionGroup] ?? 9);
      if (gDiff !== 0) return gDiff;
      return (
        Number.parseInt(a.jersey, 10) - Number.parseInt(b.jersey, 10) ||
        a.name.localeCompare(b.name)
      );
    });

    rosterCache.set(key, { expiresAt: Date.now() + 60 * 60_000, data: squad });
    return squad;
  } catch {
    return [];
  }
}

async function resolveEspnIdForEvent(
  db: CasinoDatabase,
  row: SportsEventRow,
): Promise<{ espnEventId: string | null; espnLeagueSlug: string | null }> {
  if (row.espnEventId) {
    return { espnEventId: row.espnEventId, espnLeagueSlug: row.espnLeagueSlug };
  }
  if (isEspnTemporarilyBlocked()) {
    return {
      espnEventId: null,
      espnLeagueSlug: LEAGUE_BY_CODE.get(row.leagueCode)?.espnSlug ?? null,
    };
  }

  // Try matching on ESPN scoreboard for the match date
  const dateParam = formatEspnDateParam(row.commenceTime);
  const leagueMeta = LEAGUE_BY_CODE.get(row.leagueCode);
  const candidateUrls = [
    ...(leagueMeta?.espnSlug
      ? [
          `https://site.api.espn.com/apis/site/v2/sports/soccer/${encodeURIComponent(leagueMeta.espnSlug)}/scoreboard?dates=${dateParam}`,
        ]
      : []),
    `https://site.api.espn.com/apis/site/v2/sports/soccer/all/scoreboard?dates=${dateParam}`,
  ];

  for (const url of candidateUrls) {
    try {
      const res = await fetch(url, {
        headers: { Accept: "application/json", "User-Agent": "NeonVaultSports/1.0" },
        signal: AbortSignal.timeout(7_000),
      });
      if (res.status === 403) {
        espnBlockedUntil = Date.now() + 6 * 3_600_000;
        break;
      }
      if (!res.ok) continue;
      const data = (await res.json()) as { events?: Array<Record<string, unknown>> };
      for (const ev of data.events ?? []) {
        const comps = ev.competitions as Array<Record<string, unknown>> | undefined;
        const competitors = comps?.[0]?.competitors as Array<Record<string, unknown>> | undefined;
        if (!competitors || competitors.length < 2) continue;
        const homeComp = competitors.find((c) => c.homeAway === "home") ?? competitors[0]!;
        const awayComp = competitors.find((c) => c.homeAway === "away") ?? competitors[1]!;
        const hName = String(
          (homeComp.team as { displayName?: string } | undefined)?.displayName ?? "",
        );
        const aName = String(
          (awayComp.team as { displayName?: string } | undefined)?.displayName ?? "",
        );
        if (teamsLikelyMatch(row.homeTeam, hName) && teamsLikelyMatch(row.awayTeam, aName)) {
          const foundId = String(ev.id ?? "");
          const slug = leagueMeta?.espnSlug ?? inferLeagueFromEspnEvent(ev).espnSlug;
          if (foundId) {
            await db
              .update(sportsEvents)
              .set({ espnEventId: foundId, espnLeagueSlug: slug, updatedAt: new Date() })
              .where(eq(sportsEvents.id, row.id))
              .catch(() => {});
            return { espnEventId: foundId, espnLeagueSlug: slug };
          }
        }
      }
    } catch {
      // try next URL
    }
  }

  return { espnEventId: null, espnLeagueSlug: leagueMeta?.espnSlug ?? null };
}

function parseLineupPlayers(rawRoster: Array<Record<string, unknown>> | undefined): {
  starters: MatchLineupPlayer[];
  substitutes: MatchLineupPlayer[];
} {
  const starters: MatchLineupPlayer[] = [];
  const substitutes: MatchLineupPlayer[] = [];

  for (const entry of rawRoster ?? []) {
    const athlete = entry.athlete as
      | { id?: string; displayName?: string; shortName?: string }
      | undefined;
    const pos = entry.position as { abbreviation?: string } | undefined;
    const plays = entry.plays as
      | Array<{ scoringPlay?: boolean; yellowCard?: boolean; redCard?: boolean }>
      | undefined;
    const stats = entry.stats as Array<{ name?: string; value?: number }> | undefined;

    let goals = 0;
    let yellowCard = false;
    let redCard = false;

    for (const p of plays ?? []) {
      if (p.scoringPlay) goals += 1;
      if (p.yellowCard) yellowCard = true;
      if (p.redCard) redCard = true;
    }
    for (const s of stats ?? []) {
      if (s.name === "totalGoals" && typeof s.value === "number" && s.value > goals) {
        goals = s.value;
      }
      if (s.name === "yellowCards" && typeof s.value === "number" && s.value > 0) {
        yellowCard = true;
      }
      if (s.name === "redCards" && typeof s.value === "number" && s.value > 0) {
        redCard = true;
      }
    }

    const player: MatchLineupPlayer = {
      id: String(athlete?.id ?? entry.jersey ?? Math.random()),
      name: String(athlete?.displayName ?? "Player"),
      shortName: String(athlete?.shortName ?? athlete?.displayName ?? "Player"),
      jersey: String(entry.jersey ?? "–"),
      position: String(pos?.abbreviation ?? ""),
      formationPlace: parseIntOrNull(entry.formationPlace),
      starter: Boolean(entry.starter),
      goals,
      yellowCard,
      redCard,
      subbedIn: Boolean(entry.subbedIn),
      subbedOut: Boolean(entry.subbedOut),
    };

    if (player.starter) starters.push(player);
    else substitutes.push(player);
  }

  starters.sort((a, b) => (a.formationPlace ?? 99) - (b.formationPlace ?? 99));
  return { starters, substitutes };
}

const STAT_WHITELIST: ReadonlyArray<{ key: string; label: string; isPercent?: boolean }> = [
  { key: "possessionPct", label: "Possession", isPercent: true },
  { key: "totalShots", label: "Total Shots" },
  { key: "shotsOnTarget", label: "Shots on Target" },
  { key: "wonCorners", label: "Corner Kicks" },
  { key: "saves", label: "Goalkeeper Saves" },
  { key: "foulsCommitted", label: "Fouls Committed" },
  { key: "offsides", label: "Offsides" },
  { key: "yellowCards", label: "Yellow Cards" },
  { key: "redCards", label: "Red Cards" },
];

export async function fetchSportsMatchDetails(
  db: CasinoDatabase,
  row: SportsEventRow,
  options?: { footballDataApiKey?: string },
): Promise<SportsMatchDetails> {
  const cached = detailsCache.get(row.id);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const leagueMeta = LEAGUE_BY_CODE.get(row.leagueCode);
  const { espnEventId, espnLeagueSlug } = await resolveEspnIdForEvent(db, row);

  const fallbackDetail: SportsMatchDetails = {
    eventId: row.id,
    espnEventId,
    leagueName: leagueMeta?.name ?? row.leagueName,
    leagueSlug: espnLeagueSlug,
    status: (row.status as FootballEventStatus) ?? "upcoming",
    liveClock: row.liveClock,
    statusDetail: null,
    venue: null,
    city: null,
    attendance: null,
    referee: null,
    homeScore: row.homeScore,
    awayScore: row.awayScore,
    home: {
      id: null,
      name: row.homeTeam,
      shortName: row.homeShortName ?? row.homeTeam,
      logo: row.homeCrest,
      color: null,
      coach: null,
      record: null,
      form: null,
      formation: null,
      lineupConfirmed: false,
      starters: [],
      substitutes: [],
      squad: [],
    },
    away: {
      id: null,
      name: row.awayTeam,
      shortName: row.awayShortName ?? row.awayTeam,
      logo: row.awayCrest,
      color: null,
      coach: null,
      record: null,
      form: null,
      formation: null,
      lineupConfirmed: false,
      starters: [],
      substitutes: [],
      squad: [],
    },
    stats: [],
    timeline: [],
    lastFive: { home: [], away: [] },
    standings: [],
    fetchedAt: new Date().toISOString(),
  };

  if (!espnEventId || isEspnTemporarilyBlocked()) {
    // Seamlessly use authenticated Football-Data.org v4 (squads, coach, venue, referee, form & standings!)
    const rich = options?.footballDataApiKey
      ? await fetchFootballDataMatchDetails(row, fallbackDetail, options.footballDataApiKey)
      : fallbackDetail;
    const ttl = rich.home.squad.length > 0 || rich.standings.length > 0 ? 15 * 60_000 : 2 * 60_000;
    detailsCache.set(row.id, { expiresAt: Date.now() + ttl, data: rich });
    return rich;
  }

  try {
    const summaryUrl = `https://site.api.espn.com/apis/site/v2/sports/soccer/all/summary?event=${encodeURIComponent(espnEventId)}`;
    const res = await fetch(summaryUrl, {
      headers: { Accept: "application/json", "User-Agent": "NeonVaultSports/1.0" },
      signal: AbortSignal.timeout(9_000),
    });
    if (res.status === 403) {
      espnBlockedUntil = Date.now() + 6 * 3_600_000;
      const rich = options?.footballDataApiKey
        ? await fetchFootballDataMatchDetails(row, fallbackDetail, options.footballDataApiKey)
        : fallbackDetail;
      detailsCache.set(row.id, { expiresAt: Date.now() + 15 * 60_000, data: rich });
      return rich;
    }
    if (!res.ok) {
      return options?.footballDataApiKey
        ? await fetchFootballDataMatchDetails(row, fallbackDetail, options.footballDataApiKey)
        : fallbackDetail;
    }

    const raw = (await res.json()) as Record<string, unknown>;
    const header = raw.header as Record<string, unknown> | undefined;
    const headerLeague = header?.league as { slug?: string; name?: string } | undefined;
    const resolvedSlug = headerLeague?.slug ?? espnLeagueSlug ?? leagueMeta?.espnSlug ?? null;
    const headerComp = (header?.competitions as Array<Record<string, unknown>> | undefined)?.[0];
    const headerComps =
      (headerComp?.competitors as Array<Record<string, unknown>> | undefined) ?? [];

    const headerHome = headerComps.find((c) => c.homeAway === "home") ?? headerComps[0];
    const headerAway = headerComps.find((c) => c.homeAway === "away") ?? headerComps[1];
    const statusObj = headerComp?.status as Record<string, unknown> | undefined;
    const typeObj = statusObj?.type as
      | { state?: string; name?: string; detail?: string; shortDetail?: string }
      | undefined;
    const liveStatus = statusObj
      ? mapEspnState(typeObj?.state, typeObj?.name)
      : (row.status as FootballEventStatus);
    const liveClock = extractLiveClock(statusObj) ?? row.liveClock;

    const homeScore =
      liveStatus === "live" || liveStatus === "finished"
        ? (parseIntOrNull(headerHome?.score) ?? row.homeScore)
        : row.homeScore;
    const awayScore =
      liveStatus === "live" || liveStatus === "finished"
        ? (parseIntOrNull(headerAway?.score) ?? row.awayScore)
        : row.awayScore;

    // Venue & Referee
    const gameInfo = raw.gameInfo as
      | {
          venue?: { fullName?: string; address?: { city?: string; country?: string } };
          attendance?: number;
          officials?: Array<{ fullName?: string; displayName?: string }>;
        }
      | undefined;

    const venue = gameInfo?.venue?.fullName ?? null;
    const city =
      [gameInfo?.venue?.address?.city, gameInfo?.venue?.address?.country]
        .filter(Boolean)
        .join(", ") || null;
    const attendance = typeof gameInfo?.attendance === "number" ? gameInfo.attendance : null;
    const referee =
      gameInfo?.officials?.[0]?.displayName ?? gameInfo?.officials?.[0]?.fullName ?? null;

    // Rosters / Lineups
    const rawRosters = (raw.rosters as Array<Record<string, unknown>> | undefined) ?? [];
    const homeRosterObj = rawRosters.find((r) => r.homeAway === "home") ?? rawRosters[0];
    const awayRosterObj = rawRosters.find((r) => r.homeAway === "away") ?? rawRosters[1];

    const homeTeamMeta = (homeRosterObj?.team ?? headerHome?.team) as
      | {
          id?: string;
          displayName?: string;
          abbreviation?: string;
          color?: string;
          logos?: Array<{ href?: string }>;
        }
      | undefined;
    const awayTeamMeta = (awayRosterObj?.team ?? headerAway?.team) as
      | {
          id?: string;
          displayName?: string;
          abbreviation?: string;
          color?: string;
          logos?: Array<{ href?: string }>;
        }
      | undefined;

    const homeTeamId = homeTeamMeta?.id ? String(homeTeamMeta.id) : null;
    const awayTeamId = awayTeamMeta?.id ? String(awayTeamMeta.id) : null;

    const homeParsed = parseLineupPlayers(
      homeRosterObj?.roster as Array<Record<string, unknown>> | undefined,
    );
    const awayParsed = parseLineupPlayers(
      awayRosterObj?.roster as Array<Record<string, unknown>> | undefined,
    );

    // If starting XIs aren't published yet (upcoming match > 1h out), fetch full club squads in parallel!
    let homeSquad: ClubSquadMember[] = [];
    let awaySquad: ClubSquadMember[] = [];
    if (resolvedSlug && (homeParsed.starters.length === 0 || awayParsed.starters.length === 0)) {
      const [hSq, aSq] = await Promise.all([
        homeTeamId && homeParsed.starters.length === 0
          ? fetchClubSquad(resolvedSlug, homeTeamId)
          : Promise.resolve([]),
        awayTeamId && awayParsed.starters.length === 0
          ? fetchClubSquad(resolvedSlug, awayTeamId)
          : Promise.resolve([]),
      ]);
      homeSquad = hSq;
      awaySquad = aSq;
    }

    // Match Stats (Boxscore)
    const boxTeams =
      (raw.boxscore as { teams?: Array<Record<string, unknown>> } | undefined)?.teams ?? [];
    const boxHome =
      boxTeams.find((t) => String((t.team as { id?: string } | undefined)?.id) === homeTeamId) ??
      boxTeams.find((t) => t.homeAway === "home") ??
      boxTeams[0];
    const boxAway =
      boxTeams.find((t) => String((t.team as { id?: string } | undefined)?.id) === awayTeamId) ??
      boxTeams.find((t) => t.homeAway === "away") ??
      boxTeams[1];

    const homeStatMap = new Map<string, string>();
    for (const s of (boxHome?.statistics as
      | Array<{ name?: string; displayValue?: string }>
      | undefined) ?? []) {
      if (s.name && s.displayValue !== undefined) homeStatMap.set(s.name, s.displayValue);
    }
    const awayStatMap = new Map<string, string>();
    for (const s of (boxAway?.statistics as
      | Array<{ name?: string; displayValue?: string }>
      | undefined) ?? []) {
      if (s.name && s.displayValue !== undefined) awayStatMap.set(s.name, s.displayValue);
    }

    const stats: MatchStatComparison[] = [];
    for (const item of STAT_WHITELIST) {
      const hv = homeStatMap.get(item.key);
      const av = awayStatMap.get(item.key);
      if (hv === undefined || av === undefined) continue;
      const hn = Number.parseFloat(hv.replace("%", "")) || 0;
      const an = Number.parseFloat(av.replace("%", "")) || 0;
      stats.push({
        key: item.key,
        label: item.label,
        homeDisplay: item.isPercent && !hv.includes("%") ? `${hv}%` : hv,
        awayDisplay: item.isPercent && !av.includes("%") ? `${av}%` : av,
        homeValue: hn,
        awayValue: an,
        isPercent: item.isPercent,
      });
    }

    // Key Events Timeline (Goals, Cards, Substitutions)
    const rawKeyEvents = (raw.keyEvents as Array<Record<string, unknown>> | undefined) ?? [];
    const timeline: MatchTimelineEvent[] = [];
    for (const ke of rawKeyEvents) {
      const typeText = String((ke.type as { text?: string } | undefined)?.text ?? "");
      const lower = typeText.toLowerCase();
      let kind: MatchTimelineEvent["kind"] | null = null;
      if (lower.includes("own goal")) kind = "own_goal";
      else if (lower.includes("penalty") && lower.includes("scored")) kind = "penalty";
      else if (ke.scoringPlay || lower.includes("goal")) kind = "goal";
      else if (lower.includes("red card")) kind = "red";
      else if (lower.includes("yellow card")) kind = "yellow";
      else if (lower.includes("substitution")) kind = "sub";
      if (!kind) continue;

      const keTeamId = String((ke.team as { id?: string } | undefined)?.id ?? "");
      const teamSide: MatchTimelineEvent["teamSide"] =
        keTeamId && keTeamId === homeTeamId
          ? "home"
          : keTeamId && keTeamId === awayTeamId
            ? "away"
            : "neutral";
      const participants =
        (ke.participants as Array<{ athlete?: { displayName?: string } }> | undefined) ?? [];
      const player = participants[0]?.athlete?.displayName ?? String(ke.shortText ?? typeText);
      const minute = String(
        (ke.clock as { displayValue?: string } | undefined)?.displayValue ?? "",
      );
      const detail = String(ke.text ?? ke.shortText ?? typeText);

      timeline.push({
        id: String(ke.id ?? `${minute}-${timeline.length}`),
        minute: minute || "•",
        teamSide,
        kind,
        player,
        detail,
      });
    }

    // Last 5 Games Form
    const rawLastFive = (raw.lastFiveGames as Array<Record<string, unknown>> | undefined) ?? [];
    const parseRecent = (teamId: string | null): TeamRecentMatch[] => {
      if (!teamId) return [];
      const entry = rawLastFive.find(
        (lf) => String((lf.team as { id?: string } | undefined)?.id) === teamId,
      );
      const evs = (entry?.events as Array<Record<string, unknown>> | undefined) ?? [];
      return evs.slice(0, 5).map((e) => {
        const opp = e.opponent as { displayName?: string; logo?: string } | undefined;
        const resChar = String(e.gameResult ?? "D").toUpperCase();
        return {
          id: String(e.id ?? Math.random()),
          date: String(e.gameDate ?? ""),
          opponentName: String(opp?.displayName ?? "Opponent"),
          opponentLogo: opp?.logo ?? (typeof e.opponentLogo === "string" ? e.opponentLogo : null),
          score: String(e.score ?? "0-0"),
          result: resChar === "W" ? "W" : resChar === "L" ? "L" : "D",
          isHome: String(e.atVs ?? "vs") === "vs",
          competition: String(e.leagueAbbreviation ?? e.leagueName ?? ""),
        };
      });
    };

    // Standings Snippet (highlighting both teams!)
    const standings: StandingRowView[] = [];
    const stGroups =
      (
        raw.standings as
          | { groups?: Array<{ standings?: { entries?: Array<Record<string, unknown>> } }> }
          | undefined
      )?.groups ?? [];
    const allEntries = stGroups[0]?.standings?.entries ?? [];
    if (allEntries.length > 0) {
      const mappedAll: StandingRowView[] = allEntries.map((ent, idx) => {
        const tm = ent.team as
          | { id?: string; displayName?: string; logos?: Array<{ href?: string }> }
          | undefined;
        const stList = (ent.stats as Array<{ name?: string; value?: number }> | undefined) ?? [];
        const statVal = (name: string) =>
          Math.round(stList.find((s) => s.name === name)?.value ?? 0);
        const tid = tm?.id ? String(tm.id) : "";
        return {
          rank: statVal("rank") || idx + 1,
          teamName: String(tm?.displayName ?? "Club"),
          teamLogo: tm?.logos?.[0]?.href ?? null,
          played: statVal("gamesPlayed"),
          won: statVal("wins"),
          drawn: statVal("ties"),
          lost: statVal("losses"),
          gd: statVal("pointDifferential"),
          points: statVal("points"),
          isHome: Boolean(homeTeamId && tid === homeTeamId),
          isAway: Boolean(awayTeamId && tid === awayTeamId),
        };
      });

      // Keep top 4 + both competing clubs (and their immediate neighbors) so table is crisp & scannable
      const keepIdx = new Set<number>([0, 1, 2, 3]);
      mappedAll.forEach((r, i) => {
        if (r.isHome || r.isAway) {
          keepIdx.add(Math.max(0, i - 1));
          keepIdx.add(i);
          keepIdx.add(Math.min(mappedAll.length - 1, i + 1));
        }
      });
      for (const i of Array.from(keepIdx).sort((a, b) => a - b)) {
        const entry = mappedAll[i];
        if (entry) standings.push(entry);
      }
    }

    const extractRecord = (comp: Record<string, unknown> | undefined): string | null => {
      const rec = (comp?.record as Array<{ displayValue?: string }> | undefined)?.[0]?.displayValue;
      return rec ? String(rec) : null;
    };

    const details: SportsMatchDetails = {
      eventId: row.id,
      espnEventId,
      leagueName: headerLeague?.name ?? leagueMeta?.name ?? row.leagueName,
      leagueSlug: resolvedSlug,
      status: liveStatus,
      liveClock,
      statusDetail: typeObj?.shortDetail ?? typeObj?.detail ?? null,
      venue,
      city,
      attendance,
      referee,
      homeScore,
      awayScore,
      home: {
        id: homeTeamId,
        name: homeTeamMeta?.displayName ?? row.homeTeam,
        shortName: row.homeShortName ?? homeTeamMeta?.displayName ?? row.homeTeam,
        logo: row.homeCrest ?? homeTeamMeta?.logos?.[0]?.href ?? null,
        color: homeTeamMeta?.color ? `#${homeTeamMeta.color.replace(/^#/, "")}` : "#10b981",
        record: extractRecord(headerHome),
        form: typeof headerHome?.form === "string" ? headerHome.form : null,
        formation: typeof homeRosterObj?.formation === "string" ? homeRosterObj.formation : null,
        lineupConfirmed: homeParsed.starters.length >= 7,
        starters: homeParsed.starters,
        substitutes: homeParsed.substitutes,
        squad: homeSquad,
      },
      away: {
        id: awayTeamId,
        name: awayTeamMeta?.displayName ?? row.awayTeam,
        shortName: row.awayShortName ?? awayTeamMeta?.displayName ?? row.awayTeam,
        logo: row.awayCrest ?? awayTeamMeta?.logos?.[0]?.href ?? null,
        color: awayTeamMeta?.color ? `#${awayTeamMeta.color.replace(/^#/, "")}` : "#38bdf8",
        record: extractRecord(headerAway),
        form: typeof headerAway?.form === "string" ? headerAway.form : null,
        formation: typeof awayRosterObj?.formation === "string" ? awayRosterObj.formation : null,
        lineupConfirmed: awayParsed.starters.length >= 7,
        starters: awayParsed.starters,
        substitutes: awayParsed.substitutes,
        squad: awaySquad,
      },
      stats,
      timeline,
      lastFive: {
        home: parseRecent(homeTeamId),
        away: parseRecent(awayTeamId),
      },
      standings,
      fetchedAt: new Date().toISOString(),
    };

    const ttlMs =
      liveStatus === "live" ? 30_000 : liveStatus === "upcoming" ? 10 * 60_000 : 60 * 60_000;
    detailsCache.set(row.id, { expiresAt: Date.now() + ttlMs, data: details });
    return details;
  } catch {
    return fallbackDetail;
  }
}
