export type FootballMarket = "h2h" | "double_chance" | "totals" | "btts" | "dnb";

export type FootballSelection =
  | "home"
  | "draw"
  | "away"
  | "1x"
  | "x2"
  | "12"
  | "over_1.5"
  | "under_1.5"
  | "over_2.5"
  | "under_2.5"
  | "over_3.5"
  | "under_3.5"
  | "yes"
  | "no"
  | "dnb_home"
  | "dnb_away";

export type FootballEventStatus = "upcoming" | "live" | "finished" | "postponed" | "cancelled";
export type SportsLegStatus = "pending" | "won" | "lost" | "void";
export type SportsTicketStatus = "pending" | "won" | "lost" | "void";

export interface FootballEventOdds {
  readonly source: "odds-api" | "calibrated";
  readonly bookmaker: string;
  readonly updatedAt: string;
  readonly h2h: {
    readonly home: number;
    readonly draw: number;
    readonly away: number;
  };
  readonly doubleChance: {
    readonly homeDraw: number;
    readonly drawAway: number;
    readonly homeAway: number;
  };
  readonly totals: {
    readonly line: number;
    readonly over: number;
    readonly under: number;
  };
  readonly totalsAlt?: {
    readonly over15: number;
    readonly under15: number;
    readonly over35: number;
    readonly under35: number;
  };
  readonly dnb?: {
    readonly home: number;
    readonly away: number;
  };
  readonly btts: {
    readonly yes: number;
    readonly no: number;
  };
}

export interface FootballLeagueMeta {
  readonly code: string;
  readonly name: string;
  readonly country: string;
  readonly flag: string;
  readonly oddsSportKey: string | null;
  readonly espnSlug?: string;
  readonly priority: number;
}

export const FOOTBALL_LEAGUES: readonly FootballLeagueMeta[] = [
  {
    code: "CL",
    name: "UEFA Champions League",
    country: "Europe",
    flag: "🇪🇺",
    oddsSportKey: "soccer_uefa_champs_league",
    espnSlug: "uefa.champions",
    priority: 1,
  },
  {
    code: "PL",
    name: "Premier League",
    country: "England",
    flag: "🏴󠁧󠁢󠁥󠁮󠁧󠁿",
    oddsSportKey: "soccer_epl",
    espnSlug: "eng.1",
    priority: 2,
  },
  {
    code: "PD",
    name: "La Liga",
    country: "Spain",
    flag: "🇪🇸",
    oddsSportKey: "soccer_spain_la_liga",
    espnSlug: "esp.1",
    priority: 3,
  },
  {
    code: "SA",
    name: "Serie A",
    country: "Italy",
    flag: "🇮🇹",
    oddsSportKey: "soccer_italy_serie_a",
    espnSlug: "ita.1",
    priority: 4,
  },
  {
    code: "BL1",
    name: "Bundesliga",
    country: "Germany",
    flag: "🇩🇪",
    oddsSportKey: "soccer_germany_bundesliga",
    espnSlug: "ger.1",
    priority: 5,
  },
  {
    code: "FL1",
    name: "Ligue 1",
    country: "France",
    flag: "🇫🇷",
    oddsSportKey: "soccer_france_ligue_one",
    espnSlug: "fra.1",
    priority: 6,
  },
  {
    code: "UEL",
    name: "UEFA Europa League",
    country: "Europe",
    flag: "🇪🇺",
    oddsSportKey: "soccer_uefa_europa_league",
    espnSlug: "uefa.europa",
    priority: 7,
  },
  {
    code: "UECL",
    name: "UEFA Conference League",
    country: "Europe",
    flag: "🇪🇺",
    oddsSportKey: "soccer_uefa_europa_conference_league",
    espnSlug: "uefa.europa.conf",
    priority: 8,
  },
  {
    code: "DED",
    name: "Eredivisie",
    country: "Netherlands",
    flag: "🇳🇱",
    oddsSportKey: "soccer_netherlands_eredivisie",
    espnSlug: "ned.1",
    priority: 9,
  },
  {
    code: "PPL",
    name: "Primeira Liga",
    country: "Portugal",
    flag: "🇵🇹",
    oddsSportKey: "soccer_portugal_primeira_liga",
    espnSlug: "por.1",
    priority: 10,
  },
  {
    code: "ELC",
    name: "Championship",
    country: "England",
    flag: "🏴󠁧󠁢󠁥󠁮󠁧󠁿",
    oddsSportKey: "soccer_efl_champ",
    espnSlug: "eng.2",
    priority: 11,
  },
  {
    code: "TSL",
    name: "Turkish Süper Lig",
    country: "Turkey",
    flag: "🇹🇷",
    oddsSportKey: "soccer_turkey_super_league",
    espnSlug: "tur.1",
    priority: 12,
  },
  {
    code: "SPL",
    name: "Scottish Premiership",
    country: "Scotland",
    flag: "🏴󠁧󠁢󠁳󠁣󠁴󠁿",
    oddsSportKey: "soccer_spl",
    espnSlug: "sco.1",
    priority: 13,
  },
  {
    code: "MLS",
    name: "MLS",
    country: "USA",
    flag: "🇺🇸",
    oddsSportKey: "soccer_usa_mls",
    espnSlug: "usa.1",
    priority: 14,
  },
  {
    code: "LMX",
    name: "Liga MX",
    country: "Mexico",
    flag: "🇲🇽",
    oddsSportKey: "soccer_mexico_ligamx",
    espnSlug: "mex.1",
    priority: 15,
  },
  {
    code: "BSA",
    name: "Brasileirão Série A",
    country: "Brazil",
    flag: "🇧🇷",
    oddsSportKey: "soccer_brazil_campeonato",
    espnSlug: "bra.1",
    priority: 16,
  },
  {
    code: "ARG",
    name: "Liga Profesional",
    country: "Argentina",
    flag: "🇦🇷",
    oddsSportKey: "soccer_argentina_primera_division",
    espnSlug: "arg.1",
    priority: 17,
  },
  {
    code: "KSA",
    name: "Saudi Pro League",
    country: "Saudi Arabia",
    flag: "🇸🇦",
    oddsSportKey: null,
    espnSlug: "ksa.1",
    priority: 18,
  },
  {
    code: "WC",
    name: "FIFA World Cup",
    country: "World",
    flag: "🌍",
    oddsSportKey: "soccer_fifa_world_cup",
    espnSlug: "fifa.world",
    priority: 19,
  },
  {
    code: "EC",
    name: "UEFA Euro",
    country: "Europe",
    flag: "🇪🇺",
    oddsSportKey: "soccer_uefa_european_championship",
    espnSlug: "uefa.euro",
    priority: 20,
  },
];

export const LEAGUE_BY_CODE = new Map<string, FootballLeagueMeta>(
  FOOTBALL_LEAGUES.map((l) => [l.code, l]),
);

export const LEAGUE_BY_ESPN_SLUG = new Map<string, FootballLeagueMeta>(
  FOOTBALL_LEAGUES.filter((l): l is FootballLeagueMeta & { espnSlug: string } =>
    Boolean(l.espnSlug),
  ).map((l) => [l.espnSlug, l]),
);

export const LEAGUE_BY_ODDS_KEY = new Map<string, FootballLeagueMeta>(
  FOOTBALL_LEAGUES.filter((l): l is FootballLeagueMeta & { oddsSportKey: string } =>
    Boolean(l.oddsSportKey),
  ).map((l) => [l.oddsSportKey, l]),
);

export function roundOdds(value: number): number {
  const clamped = Math.max(1.02, Math.min(50, value));
  return Math.round(clamped * 100) / 100;
}

/**
 * Derives realistic Double Chance odds directly from real 1X2 bookmaker odds
 * with zero extra API credits!
 */
export function deriveDoubleChanceFromH2H(h2h: {
  home: number;
  draw: number;
  away: number;
}): { homeDraw: number; drawAway: number; homeAway: number } {
  const rawHome = 1 / Math.max(1.02, h2h.home);
  const rawDraw = 1 / Math.max(1.02, h2h.draw);
  const rawAway = 1 / Math.max(1.02, h2h.away);
  const sum = rawHome + rawDraw + rawAway;
  const pHome = rawHome / sum;
  const pDraw = rawDraw / sum;
  const pAway = rawAway / sum;

  // Apply realistic ~4.5% bookmaker margin
  const margin = 1.045;
  return {
    homeDraw: roundOdds(1 / ((pHome + pDraw) * margin)),
    drawAway: roundOdds(1 / ((pDraw + pAway) * margin)),
    homeAway: roundOdds(1 / ((pHome + pAway) * margin)),
  };
}

/**
 * Derives realistic BTTS (Both Teams To Score) odds from 1X2 + Over/Under 2.5
 * using a Poisson expected-goals approximation (zero extra API credits!).
 */
export function deriveBttsFromH2HAndTotals(
  h2h: { home: number; draw: number; away: number },
  totals: { line: number; over: number; under: number },
): { yes: number; no: number } {
  const rawOver = 1 / Math.max(1.02, totals.over);
  const rawUnder = 1 / Math.max(1.02, totals.under);
  const pOver = rawOver / (rawOver + rawUnder);

  // Estimate total expected goals lambda from Over 2.5 probability (monotonic around ~2.65)
  const totalLambda = Math.max(1.6, Math.min(3.8, 1.45 + pOver * 2.35));

  const rawHome = 1 / Math.max(1.02, h2h.home);
  const rawAway = 1 / Math.max(1.02, h2h.away);
  const homeShare = Math.max(0.24, Math.min(0.76, rawHome / (rawHome + rawAway)));

  const lambdaHome = totalLambda * homeShare;
  const lambdaAway = totalLambda * (1 - homeShare);

  // Under independent Poisson: P(Home > 0 AND Away > 0) = (1 - e^-lH) * (1 - e^-lA)
  const pYes = Math.max(
    0.28,
    Math.min(0.74, (1 - Math.exp(-lambdaHome)) * (1 - Math.exp(-lambdaAway))),
  );
  const pNo = 1 - pYes;
  const margin = 1.05;

  return {
    yes: roundOdds(1 / (pYes * margin)),
    no: roundOdds(1 / (pNo * margin)),
  };
}

/**
 * Derives Over/Under 1.5 and Over/Under 3.5 goal lines from the Over/Under 2.5 market
 * via Poisson distribution (zero extra API credits!).
 */
export function deriveTotalsAltFromTotals(totals: {
  line: number;
  over: number;
  under: number;
}): { over15: number; under15: number; over35: number; under35: number } {
  const rawOver = 1 / Math.max(1.02, totals.over);
  const rawUnder = 1 / Math.max(1.02, totals.under);
  const pOver25 = rawOver / (rawOver + rawUnder);
  const lam = Math.max(1.5, Math.min(3.9, 1.45 + pOver25 * 2.35));

  const eLam = Math.exp(-lam);
  const p0 = eLam;
  const p1 = lam * eLam;
  const p2 = ((lam * lam) / 2) * eLam;
  const p3 = ((lam * lam * lam) / 6) * eLam;

  const pUnder15 = Math.max(0.08, Math.min(0.65, p0 + p1));
  const pOver15 = Math.max(0.35, Math.min(0.92, 1 - pUnder15));
  const pUnder35 = Math.max(0.32, Math.min(0.92, p0 + p1 + p2 + p3));
  const pOver35 = Math.max(0.08, Math.min(0.68, 1 - pUnder35));

  const margin = 1.055;
  return {
    over15: roundOdds(1 / (pOver15 * margin)),
    under15: roundOdds(1 / (pUnder15 * margin)),
    over35: roundOdds(1 / (pOver35 * margin)),
    under35: roundOdds(1 / (pUnder35 * margin)),
  };
}

/**
 * Derives Draw No Bet (DNB) odds directly from 1X2 probabilities (zero extra API credits!).
 */
export function deriveDnbFromH2H(h2h: { home: number; draw: number; away: number }): {
  home: number;
  away: number;
} {
  const rawHome = 1 / Math.max(1.02, h2h.home);
  const rawAway = 1 / Math.max(1.02, h2h.away);
  const sum = rawHome + rawAway;
  const pHome = Math.max(0.08, Math.min(0.92, rawHome / sum));
  const pAway = 1 - pHome;
  const margin = 1.05;
  return {
    home: roundOdds(1 / (pHome * margin)),
    away: roundOdds(1 / (pAway * margin)),
  };
}

/** Ensures even older cached odds rows always have totalsAlt & dnb populated. */
export function enrichEventOdds(odds: FootballEventOdds): FootballEventOdds {
  if (odds.totalsAlt && odds.dnb) return odds;
  return {
    ...odds,
    totalsAlt: odds.totalsAlt ?? deriveTotalsAltFromTotals(odds.totals),
    dnb: odds.dnb ?? deriveDnbFromH2H(odds.h2h),
  };
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 0) {
    return ((sorted[mid - 1] ?? 2) + (sorted[mid] ?? 2)) / 2;
  }
  return sorted[mid] ?? 2;
}

export interface RawOddsApiEvent {
  readonly id: string;
  readonly sport_key: string;
  readonly sport_title: string;
  readonly commence_time: string;
  readonly home_team: string;
  readonly away_team: string;
  readonly bookmakers?: ReadonlyArray<{
    readonly key: string;
    readonly title: string;
    readonly last_update?: string;
    readonly markets?: ReadonlyArray<{
      readonly key: string;
      readonly outcomes?: ReadonlyArray<{
        readonly name: string;
        readonly price: number;
        readonly point?: number;
      }>;
    }>;
  }>;
}

/**
 * Extracts clean consensus (median) bookmaker 1X2 + O/U 2.5 odds from The Odds API
 * and computes consistent Double Chance + BTTS markets.
 */
export function extractOddsApiMarkets(raw: RawOddsApiEvent): FootballEventOdds | null {
  const bookmakers = raw.bookmakers ?? [];
  if (bookmakers.length === 0) return null;

  const homePrices: number[] = [];
  const drawPrices: number[] = [];
  const awayPrices: number[] = [];
  const over25Prices: number[] = [];
  const under25Prices: number[] = [];
  let chosenBookmaker = bookmakers[0]?.title ?? "Consensus";

  const normHome = normalizeTeamName(raw.home_team);
  const normAway = normalizeTeamName(raw.away_team);

  for (const bm of bookmakers) {
    for (const m of bm.markets ?? []) {
      if (m.key === "h2h") {
        let h: number | null = null;
        let d: number | null = null;
        let a: number | null = null;
        for (const o of m.outcomes ?? []) {
          if (!Number.isFinite(o.price) || o.price <= 1.01) continue;
          const n = normalizeTeamName(o.name);
          if (n === "draw" || n === "tie") {
            d = o.price;
          } else if (o.name === raw.home_team || n === normHome) {
            h = o.price;
          } else if (o.name === raw.away_team || n === normAway) {
            a = o.price;
          }
        }
        if (h && d && a) {
          homePrices.push(h);
          drawPrices.push(d);
          awayPrices.push(a);
          if (homePrices.length === 1) chosenBookmaker = bm.title;
        }
      } else if (m.key === "totals") {
        let ov: number | null = null;
        let un: number | null = null;
        for (const o of m.outcomes ?? []) {
          if (!Number.isFinite(o.price) || o.price <= 1.01) continue;
          if (o.point !== 2.5) continue;
          const lower = o.name.toLowerCase();
          if (lower === "over") ov = o.price;
          if (lower === "under") un = o.price;
        }
        if (ov && un) {
          over25Prices.push(ov);
          under25Prices.push(un);
        }
      }
    }
  }

  if (homePrices.length === 0 || drawPrices.length === 0 || awayPrices.length === 0) {
    return null;
  }

  const h2h = {
    home: roundOdds(median(homePrices)),
    draw: roundOdds(median(drawPrices)),
    away: roundOdds(median(awayPrices)),
  };

  const totals =
    over25Prices.length > 0 && under25Prices.length > 0
      ? {
          line: 2.5,
          over: roundOdds(median(over25Prices)),
          under: roundOdds(median(under25Prices)),
        }
      : {
          line: 2.5,
          over: 1.88,
          under: 1.92,
        };

  return {
    source: "odds-api",
    bookmaker:
      bookmakers.length > 1 ? `${chosenBookmaker} (+${bookmakers.length - 1})` : chosenBookmaker,
    updatedAt: new Date().toISOString(),
    h2h,
    doubleChance: deriveDoubleChanceFromH2H(h2h),
    totals,
    totalsAlt: deriveTotalsAltFromTotals(totals),
    dnb: deriveDnbFromH2H(h2h),
    btts: deriveBttsFromH2HAndTotals(h2h, totals),
  };
}

/**
 * Deterministic calibrated odds fallback for upcoming fixtures whose league
 * hasn't received Odds API bookmaker lines yet (always realistic & playable!).
 */
export function buildCalibratedFallbackOdds(seedKey: string): FootballEventOdds {
  let hash = 2166136261;
  for (let i = 0; i < seedKey.length; i++) {
    hash ^= seedKey.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  const r1 = (hash % 1000) / 1000;
  const r2 = ((hash >>> 10) % 1000) / 1000;

  // Typical football home advantage (home win ~42%, draw ~27%, away ~31%) varied deterministically
  const pHome = 0.24 + r1 * 0.36;
  const pDraw = 0.22 + (1 - Math.abs(r1 - 0.5) * 2) * 0.09;
  const pAway = Math.max(0.14, 1 - pHome - pDraw);
  const sum = pHome + pDraw + pAway;
  const margin = 1.06;

  const h2h = {
    home: roundOdds(1 / ((pHome / sum) * margin)),
    draw: roundOdds(1 / ((pDraw / sum) * margin)),
    away: roundOdds(1 / ((pAway / sum) * margin)),
  };
  const pOver = 0.44 + r2 * 0.16;
  const totals = {
    line: 2.5,
    over: roundOdds(1 / (pOver * 1.055)),
    under: roundOdds(1 / ((1 - pOver) * 1.055)),
  };

  return {
    source: "calibrated",
    bookmaker: "NeonVault Line",
    updatedAt: new Date().toISOString(),
    h2h,
    doubleChance: deriveDoubleChanceFromH2H(h2h),
    totals,
    totalsAlt: deriveTotalsAltFromTotals(totals),
    dnb: deriveDnbFromH2H(h2h),
    btts: deriveBttsFromH2HAndTotals(h2h, totals),
  };
}

const STOP_WORDS = new Set([
  "fc",
  "cf",
  "sc",
  "ac",
  "as",
  "ss",
  "ssc",
  "ud",
  "cd",
  "rc",
  "rcd",
  "afc",
  "cfc",
  "sv",
  "tsv",
  "vfb",
  "vfl",
  "fsv",
  "rb",
  "ogc",
  "osc",
  "aj",
  "us",
  "uc",
  "sd",
  "ca",
  "ec",
  "se",
  "cr",
  "club",
  "de",
  "del",
  "la",
  "el",
  "the",
  "sporting",
  "real",
  "football",
  "calcio",
  "balompie",
  "1909",
  "1899",
  "1904",
  "1907",
  "1910",
  "1913",
  "04",
  "05",
  "96",
  "98",
]);

const TEAM_ALIASES: Record<string, string> = {
  "bayern munchen": "bayern munich",
  "internazionale milano": "inter milan",
  internazionale: "inter milan",
  inter: "inter milan",
  milan: "ac milan",
  "atletico de madrid": "atletico madrid",
  "athletic club": "athletic bilbao",
  "paris saint germain": "psg",
  "paris sg": "psg",
  "manchester united": "man united",
  "manchester city": "man city",
  "wolverhampton wanderers": "wolves",
  "tottenham hotspur": "tottenham",
  "newcastle united": "newcastle",
  "west ham united": "west ham",
  "brighton hove albion": "brighton",
  "nottingham forest": "nottm forest",
  "borussia monchengladbach": "monchengladbach",
  "eintracht frankfurt": "frankfurt",
  "bayer 04 leverkusen": "bayer leverkusen",
  "olympique lyonnais": "lyon",
  "olympique de marseille": "marseille",
  "olympique marseille": "marseille",
  "stade rennais": "rennes",
  "stade brestois": "brest",
  "as monaco": "monaco",
  "psv eindhoven": "psv",
  "feyenoord rotterdam": "feyenoord",
  "afc ajax": "ajax",
  "sl benfica": "benfica",
  "sporting cp": "sporting lisbon",
  "sporting clube de portugal": "sporting lisbon",
  "sporting portugal": "sporting lisbon",
  "az alkmaar": "az",
  "stade rennais 1901": "rennes",
  "stade brestois 29": "brest",
  "fc porto": "porto",
  "real betis balompie": "real betis",
  "celta de vigo": "celta vigo",
  "rc celta": "celta vigo",
  "deportivo alaves": "alaves",
  "rayo vallecano de madrid": "rayo vallecano",
  "hellas verona": "verona",
  "ssc napoli": "napoli",
  "as roma": "roma",
  "ss lazio": "lazio",
  "afc bournemouth": "bournemouth",
  "leicester city": "leicester",
  "ipswich town": "ipswich",
  "leeds united": "leeds",
};

export function normalizeTeamName(raw: string): string {
  const ascii = raw
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (TEAM_ALIASES[ascii]) return TEAM_ALIASES[ascii]!;

  const tokens = ascii.split(" ").filter((t) => t.length > 0 && !STOP_WORDS.has(t));
  const cleaned = tokens.join(" ") || ascii;
  return TEAM_ALIASES[cleaned] ?? cleaned;
}

export function teamsLikelyMatch(nameA: string, nameB: string): boolean {
  const a = normalizeTeamName(nameA);
  const b = normalizeTeamName(nameB);
  if (!a || !b) return false;
  if (a === b) return true;
  if (a.length >= 4 && b.length >= 4 && (a.includes(b) || b.includes(a))) {
    return true;
  }
  const setA = new Set(a.split(" ").filter((t) => t.length >= 3));
  const setB = new Set(b.split(" ").filter((t) => t.length >= 3));
  if (setA.size === 0 || setB.size === 0) return false;
  let shared = 0;
  for (const tok of setA) {
    if (setB.has(tok)) shared += 1;
  }
  return shared >= Math.min(setA.size, setB.size) && shared > 0;
}

export function mapFootballDataStatus(rawStatus: string): FootballEventStatus {
  switch (rawStatus.toUpperCase()) {
    case "IN_PLAY":
    case "PAUSED":
    case "LIVE":
      return "live";
    case "FINISHED":
      return "finished";
    case "POSTPONED":
    case "SUSPENDED":
      return "postponed";
    case "CANCELLED":
    case "AWARDED":
      return "cancelled";
    default:
      return "upcoming";
  }
}

export function resolveSelectionOdds(
  rawOdds: FootballEventOdds,
  market: FootballMarket,
  selection: FootballSelection,
): { odds: number; line: number | null } | null {
  const odds = enrichEventOdds(rawOdds);
  if (market === "h2h") {
    if (selection === "home") return { odds: odds.h2h.home, line: null };
    if (selection === "draw") return { odds: odds.h2h.draw, line: null };
    if (selection === "away") return { odds: odds.h2h.away, line: null };
    return null;
  }
  if (market === "double_chance") {
    if (selection === "1x") return { odds: odds.doubleChance.homeDraw, line: null };
    if (selection === "x2") return { odds: odds.doubleChance.drawAway, line: null };
    if (selection === "12") return { odds: odds.doubleChance.homeAway, line: null };
    return null;
  }
  if (market === "totals") {
    if (selection === "over_1.5" && odds.totalsAlt) {
      return { odds: odds.totalsAlt.over15, line: 1.5 };
    }
    if (selection === "under_1.5" && odds.totalsAlt) {
      return { odds: odds.totalsAlt.under15, line: 1.5 };
    }
    if (selection === "over_2.5") return { odds: odds.totals.over, line: odds.totals.line };
    if (selection === "under_2.5") return { odds: odds.totals.under, line: odds.totals.line };
    if (selection === "over_3.5" && odds.totalsAlt) {
      return { odds: odds.totalsAlt.over35, line: 3.5 };
    }
    if (selection === "under_3.5" && odds.totalsAlt) {
      return { odds: odds.totalsAlt.under35, line: 3.5 };
    }
    return null;
  }
  if (market === "btts") {
    if (selection === "yes") return { odds: odds.btts.yes, line: null };
    if (selection === "no") return { odds: odds.btts.no, line: null };
    return null;
  }
  if (market === "dnb" && odds.dnb) {
    if (selection === "dnb_home") return { odds: odds.dnb.home, line: null };
    if (selection === "dnb_away") return { odds: odds.dnb.away, line: null };
    return null;
  }
  return null;
}

export function evaluateLegOutcome(
  leg: {
    readonly market: string;
    readonly selection: string;
    readonly line: number | null;
  },
  event: {
    readonly status: string;
    readonly homeScore: number | null;
    readonly awayScore: number | null;
  },
): SportsLegStatus {
  if (event.status === "postponed" || event.status === "cancelled") {
    return "void";
  }
  if (event.status !== "finished") {
    return "pending";
  }
  if (event.homeScore === null || event.awayScore === null) {
    return "pending";
  }

  const h = event.homeScore;
  const a = event.awayScore;
  const total = h + a;

  switch (leg.market) {
    case "h2h":
      if (leg.selection === "home") return h > a ? "won" : "lost";
      if (leg.selection === "draw") return h === a ? "won" : "lost";
      if (leg.selection === "away") return a > h ? "won" : "lost";
      return "void";

    case "double_chance":
      if (leg.selection === "1x") return h >= a ? "won" : "lost";
      if (leg.selection === "x2") return a >= h ? "won" : "lost";
      if (leg.selection === "12") return h !== a ? "won" : "lost";
      return "void";

    case "totals": {
      const target =
        leg.line ??
        (leg.selection.endsWith("1.5") ? 1.5 : leg.selection.endsWith("3.5") ? 3.5 : 2.5);
      if (total === target) return "void";
      if (leg.selection.startsWith("over_")) return total > target ? "won" : "lost";
      if (leg.selection.startsWith("under_")) return total < target ? "won" : "lost";
      return "void";
    }

    case "btts":
      if (leg.selection === "yes") return h > 0 && a > 0 ? "won" : "lost";
      if (leg.selection === "no") return h === 0 || a === 0 ? "won" : "lost";
      return "void";

    case "dnb":
      if (h === a) return "void";
      if (leg.selection === "dnb_home") return h > a ? "won" : "lost";
      if (leg.selection === "dnb_away") return a > h ? "won" : "lost";
      return "void";

    default:
      return "void";
  }
}

export function evaluateTicketOutcome(
  legs: ReadonlyArray<{ readonly status: SportsLegStatus; readonly odds: number }>,
  stake: number,
): { status: SportsTicketStatus; payout: number; effectiveOdds: number } {
  if (legs.some((l) => l.status === "lost")) {
    return { status: "lost", payout: 0, effectiveOdds: 0 };
  }
  if (legs.some((l) => l.status === "pending")) {
    const prod = legs.reduce((acc, l) => acc * (l.status === "void" ? 1 : l.odds), 1);
    return { status: "pending", payout: 0, effectiveOdds: roundOdds(prod) };
  }
  const wonLegs = legs.filter((l) => l.status === "won");
  if (wonLegs.length === 0) {
    // All legs voided -> full stake refund
    return { status: "void", payout: stake, effectiveOdds: 1 };
  }
  const effectiveOdds = wonLegs.reduce((acc, l) => acc * l.odds, 1);
  return {
    status: "won",
    payout: Math.round(stake * effectiveOdds),
    effectiveOdds: Math.round(effectiveOdds * 100) / 100,
  };
}

/**
 * Adaptive Odds API sync interval so our free 500 credits/month budget NEVER runs dry!
 * - > 120 credits left: refresh each active league every 16 hours (~300-350 credits/month)
 * - 36..120 credits left: conservation mode — refresh every 28 hours
 * - 6..35 credits left: ultra-conservation — refresh every 48 hours
 * - <= 5 credits left: pause until monthly reset on the 1st!
 */
export function computeOddsRefreshIntervalHours(creditsRemaining: number | null): number | null {
  if (creditsRemaining === null) return 16;
  if (creditsRemaining <= 5) return null;
  if (creditsRemaining <= 35) return 48;
  if (creditsRemaining <= 120) return 28;
  return 16;
}
