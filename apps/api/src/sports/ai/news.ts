import { createHash } from "node:crypto";
import {
  type CasinoDatabase,
  type SportsNewsArticleRow,
  desc,
  eq,
  inArray,
  sportsNewsArticles,
  sportsSyncState,
} from "@casino/db";
import type { FastifyBaseLogger } from "fastify";
import { teamsLikelyMatch } from "../engine.js";
import type { AiSupportedLeague, NewsCategory } from "./types.js";

const NEWS_SYNC_COOLDOWN_MS = 10 * 60 * 1000; // 10 minutes
const STANDINGS_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const NEWS_FETCH_TIMEOUT_MS = 8_000;
const USER_AGENT = "NeonVaultSports/1.0";

interface RawNewsItem {
  readonly source: string;
  readonly leagueCode: AiSupportedLeague;
  readonly title: string;
  readonly summary: string;
  readonly content: string;
  readonly url: string;
  readonly imageUrl: string | null;
  readonly publishedAt: Date;
}

/** Canonical Premier League & UEFA Champions League clubs + nicknames/coaches for entity tagging */
export const CLUB_ALIASES: ReadonlyArray<{
  readonly canonical: string;
  readonly patterns: readonly RegExp[];
}> = [
  // Premier League
  { canonical: "Arsenal", patterns: [/\barsenal\b/i, /\bgunners\b/i, /\barteta\b/i] },
  {
    canonical: "Aston Villa",
    patterns: [/\baston villa\b/i, /\bvilla park\b/i, /\bunai emery\b/i],
  },
  { canonical: "AFC Bournemouth", patterns: [/\bbournemouth\b/i, /\bcherries\b/i, /\biraola\b/i] },
  { canonical: "Brentford", patterns: [/\bbrentford\b/i, /\bthe bees\b/i] },
  {
    canonical: "Brighton & Hove Albion",
    patterns: [/\bbrighton\b/i, /\bseagulls\b/i, /\bhurzeler\b/i],
  },
  { canonical: "Burnley", patterns: [/\bburnley\b/i, /\bclarets\b/i] },
  { canonical: "Chelsea", patterns: [/\bchelsea\b/i, /\bstamford bridge\b/i, /\bmaresca\b/i] },
  { canonical: "Coventry City", patterns: [/\bcoventry\b/i] },
  {
    canonical: "Crystal Palace",
    patterns: [/\bcrystal palace\b/i, /\bselhurst park\b/i, /\bglasner\b/i],
  },
  { canonical: "Everton", patterns: [/\beverton\b/i, /\btoffees\b/i, /\bgoodison\b/i] },
  { canonical: "Fulham", patterns: [/\bfulham\b/i, /\bcottagers\b/i, /\bcraven cottage\b/i] },
  { canonical: "Hull City", patterns: [/\bhull city\b/i] },
  { canonical: "Ipswich Town", patterns: [/\bipswich\b/i, /\bportman road\b/i] },
  { canonical: "Leeds United", patterns: [/\bleeds\b/i, /\belland road\b/i] },
  { canonical: "Leicester City", patterns: [/\bleicester\b/i, /\bfoxes\b/i] },
  { canonical: "Liverpool", patterns: [/\bliverpool\b/i, /\banfield\b/i, /\barne slot\b/i] },
  {
    canonical: "Manchester City",
    patterns: [/\bmanchester city\b/i, /\bman city\b/i, /\bguardiola\b/i, /\betihad\b/i],
  },
  {
    canonical: "Manchester United",
    patterns: [
      /\bmanchester united\b/i,
      /\bman utd\b/i,
      /\bman united\b/i,
      /\bold trafford\b/i,
      /\bamorim\b/i,
    ],
  },
  {
    canonical: "Newcastle United",
    patterns: [/\bnewcastle\b/i, /\bmagpies\b/i, /\bst james'?s park\b/i, /\beddie howe\b/i],
  },
  {
    canonical: "Nottingham Forest",
    patterns: [/\bnottingham forest\b/i, /\bcity ground\b/i],
  },
  { canonical: "Southampton", patterns: [/\bsouthampton\b/i, /\bsaints\b/i] },
  { canonical: "Sunderland", patterns: [/\bsunderland\b/i, /\bblack cats\b/i] },
  {
    canonical: "Tottenham Hotspur",
    patterns: [/\btottenham\b/i, /\bspurs\b/i, /\bpostecoglou\b/i],
  },
  {
    canonical: "West Ham United",
    patterns: [/\bwest ham\b/i, /\bhammers\b/i, /\blondon stadium\b/i],
  },
  {
    canonical: "Wolverhampton Wanderers",
    patterns: [/\bwolverhampton\b/i, /\bwolves\b/i, /\bmolineux\b/i],
  },

  // Spain (La Liga / UCL)
  {
    canonical: "Real Madrid",
    patterns: [/\breal madrid\b/i, /\bbernabeu\b/i, /\bbernabéu\b/i, /\blos blancos\b/i],
  },
  {
    canonical: "Barcelona",
    patterns: [/\bbarcelona\b/i, /\bbarca\b/i, /\bbarça\b/i, /\bcamp nou\b/i, /\bhansi flick\b/i],
  },
  {
    canonical: "Atlético Madrid",
    patterns: [/\batl[eé]tico\b/i, /\bsimeone\b/i, /\bmetropolitano\b/i],
  },
  { canonical: "Girona", patterns: [/\bgirona\b/i] },
  { canonical: "Real Betis", patterns: [/\breal betis\b/i, /\bbetis\b/i] },
  { canonical: "Athletic Club", patterns: [/\bathletic bilbao\b/i, /\bathletic club\b/i] },
  { canonical: "Villarreal", patterns: [/\bvillarreal\b/i] },

  // Germany (Bundesliga / UCL)
  {
    canonical: "Bayern Munich",
    patterns: [/\bbayern\b/i, /\ballianz arena\b/i, /\bkompany\b/i],
  },
  {
    canonical: "Borussia Dortmund",
    patterns: [/\bdortmund\b/i, /\bbvb\b/i, /\bsignal iduna\b/i],
  },
  { canonical: "Bayer Leverkusen", patterns: [/\bleverkusen\b/i, /\bxabi alonso\b/i] },
  { canonical: "RB Leipzig", patterns: [/\bleipzig\b/i] },
  { canonical: "VfB Stuttgart", patterns: [/\bstuttgart\b/i] },
  { canonical: "Eintracht Frankfurt", patterns: [/\bfrankfurt\b/i] },

  // Italy (Serie A / UCL)
  {
    canonical: "Inter Milan",
    patterns: [/\binter milan\b/i, /\binternazionale\b/i, /\bnerazzurri\b/i, /\binzaghi\b/i],
  },
  { canonical: "AC Milan", patterns: [/\bac milan\b/i, /\brossoneri\b/i] },
  { canonical: "Juventus", patterns: [/\bjuventus\b/i, /\bjuve\b/i] },
  { canonical: "Atalanta", patterns: [/\batalanta\b/i, /\bgasperini\b/i] },
  { canonical: "Napoli", patterns: [/\bnapoli\b/i] },
  { canonical: "Bologna", patterns: [/\bbologna\b/i] },
  { canonical: "Como", patterns: [/\bcomo 1907\b/i, /\bfabregas\b/i] },
  { canonical: "AS Roma", patterns: [/\bas roma\b/i] },

  // France (Ligue 1 / UCL)
  {
    canonical: "Paris Saint-Germain",
    patterns: [
      /\bparis saint[- ]germain\b/i,
      /\bpsg\b/i,
      /\bluis enrique\b/i,
      /\bparc des princes\b/i,
    ],
  },
  { canonical: "AS Monaco", patterns: [/\bmonaco\b/i] },
  { canonical: "Lille", patterns: [/\blille\b/i, /\blosc\b/i] },
  { canonical: "Brest", patterns: [/\bstade brestois\b/i, /\bbrest\b/i] },
  { canonical: "RC Lens", patterns: [/\brc lens\b/i, /\bracing club de lens\b/i] },
  { canonical: "Marseille", patterns: [/\bmarseille\b/i] },

  // Rest of Europe (UCL regulars)
  { canonical: "Benfica", patterns: [/\bbenfica\b/i] },
  { canonical: "Sporting CP", patterns: [/\bsporting cp\b/i, /\bsporting lisbon\b/i] },
  { canonical: "FC Porto", patterns: [/\bfc porto\b/i, /\bporto\b/i] },
  { canonical: "PSV Eindhoven", patterns: [/\bpsv\b/i, /\beindhoven\b/i] },
  { canonical: "Feyenoord", patterns: [/\bfeyenoord\b/i] },
  { canonical: "Ajax", patterns: [/\bajax\b/i] },
  { canonical: "Club Brugge", patterns: [/\bclub brugge\b/i, /\bbrugge\b/i] },
  { canonical: "Celtic", patterns: [/\bceltic\b/i] },
  { canonical: "Red Bull Salzburg", patterns: [/\bsalzburg\b/i] },
  { canonical: "Shakhtar Donetsk", patterns: [/\bshakhtar\b/i] },
  { canonical: "Dinamo Zagreb", patterns: [/\bdinamo zagreb\b/i] },
  { canonical: "Sparta Prague", patterns: [/\bsparta prague\b/i] },
  { canonical: "Sturm Graz", patterns: [/\bsturm graz\b/i] },
  { canonical: "Slovan Bratislava", patterns: [/\bslovan bratislava\b/i] },
  { canonical: "Red Star Belgrade", patterns: [/\bred star\b/i, /\bcrvena zvezda\b/i] },
  { canonical: "Young Boys", patterns: [/\byoung boys\b/i] },
  { canonical: "Bodø/Glimt", patterns: [/\bbod[øo]\/?glimt\b/i] },
  { canonical: "Fenerbahçe", patterns: [/\bfenerbah[çc]e\b/i] },
  { canonical: "Galatasaray", patterns: [/\bgalatasaray\b/i] },
  { canonical: "LASK Linz", patterns: [/\blask\b/i] },
];

export const PREMIER_LEAGUE_CLUB_ALIASES = CLUB_ALIASES;

export function canonicalizeClubName(rawName: string): string {
  for (const club of CLUB_ALIASES) {
    if (club.patterns.some((p) => p.test(rawName))) {
      return club.canonical;
    }
  }
  return rawName
    .replace(/\b(FC|AFC|CF|SC|OSC|SK|FK|VfB|RB|AC|AS)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractFootballTeams(text: string): string[] {
  const matched = new Set<string>();
  for (const club of CLUB_ALIASES) {
    if (club.patterns.some((re) => re.test(text))) {
      matched.add(club.canonical);
    }
  }
  return Array.from(matched);
}

/** Backwards-compatible alias */
export const extractPremierLeagueTeams = extractFootballTeams;

export function classifyNewsCategory(title: string, summary: string): NewsCategory {
  const text = `${title} ${summary}`.toLowerCase();
  if (
    /\b(injur|hamstring|knee|ankle|acl|groin|calf|concussion|ruled out|sidelined|fitness|doubt|suspend|ban|red card|medical|scan|surgery|blow|miss(?:es|ing)?|return(?:s|ing)? from|fatigu|tired|rest(?:ed|ing)?|rotat)\b/.test(
      text,
    )
  ) {
    return "injury";
  }
  if (
    /\b(preview|prediction|team news|predicted xi|line-?up|head-to-head|kick-?off|how to watch|odds|matchday|champions league)\b/.test(
      text,
    )
  ) {
    return "preview";
  }
  if (
    /\b(tactic|formation|press(?:ing)?|midfield|defence|defense|style|system|xg|expected goals|analysis|stat(?:s|istics)?|set-piece)\b/.test(
      text,
    )
  ) {
    return "tactics";
  }
  if (
    /\b(transfer|signing|bid|loan|contract|release clause|target|window|scout|swap deal|extension|free agent)\b/.test(
      text,
    )
  ) {
    return "transfer";
  }
  if (
    /\b(winless|unbeaten|streak|form|crisis|momentum|slump|title race|relegation|top four|top eight|knockout|play-?off|table|thrash|comeback|dominant|struggl)\b/.test(
      text,
    )
  ) {
    return "form";
  }
  return "general";
}

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number.parseInt(dec, 10)))
    .replace(/\s+/g, " ")
    .trim();
}

export function parseRssFeed(
  xml: string,
  source: string,
  maxItems = 20,
  leagueCode: AiSupportedLeague = "PL",
): RawNewsItem[] {
  const items: RawNewsItem[] = [];
  const itemMatches = xml.matchAll(/<item\b[\s\S]*?<\/item>/gi);

  for (const match of itemMatches) {
    if (items.length >= maxItems) break;
    const block = match[0];

    const extractTag = (tag: string): string => {
      const m = block.match(new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, "i"));
      return m?.[1] ? decodeHtmlEntities(m[1]) : "";
    };

    const title = extractTag("title");
    const link = extractTag("link") || extractTag("guid");
    const description = extractTag("description");
    const contentEncoded = extractTag("content:encoded");
    const pubDateStr = extractTag("pubDate") || extractTag("dc:date");

    if (!title || !link || !link.startsWith("http")) continue;

    const mediaMatch =
      block.match(/<media:thumbnail[^>]+url=["']([^"']+)["']/i) ??
      block.match(/<media:content[^>]+url=["']([^"']+)["']/i) ??
      block.match(/<enclosure[^>]+url=["']([^"']+)["']/i);
    const imageUrl = mediaMatch?.[1] ?? null;

    const parsedDate = pubDateStr ? new Date(pubDateStr) : new Date();
    const publishedAt = Number.isNaN(parsedDate.getTime()) ? new Date() : parsedDate;

    const summary = (description || contentEncoded || title).slice(0, 600);
    const content = [title, description, contentEncoded].filter(Boolean).join("\n").slice(0, 2400);

    items.push({
      source,
      leagueCode,
      title: title.slice(0, 280),
      summary,
      content,
      url: link,
      imageUrl,
      publishedAt,
    });
  }

  return items;
}

async function fetchEspnLeagueNews(
  espnSlug: "eng.1" | "uefa.champions",
  leagueCode: AiSupportedLeague,
): Promise<RawNewsItem[]> {
  const res = await fetch(
    `https://site.api.espn.com/apis/site/v2/sports/soccer/${espnSlug}/news?limit=25`,
    {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(NEWS_FETCH_TIMEOUT_MS),
    },
  );
  if (!res.ok) return [];
  const data = (await res.json()) as {
    articles?: Array<{
      headline?: string;
      description?: string;
      published?: string;
      links?: { web?: { href?: string } };
      images?: Array<{ url?: string }>;
      categories?: Array<{ description?: string; type?: string }>;
    }>;
  };

  const out: RawNewsItem[] = [];
  for (const a of data.articles ?? []) {
    const title = (a.headline ?? "").trim();
    const url = a.links?.web?.href?.trim() ?? "";
    if (!title || !url) continue;
    const descText = (a.description ?? "").trim();
    const tags = (a.categories ?? [])
      .map((c) => c.description)
      .filter((s): s is string => Boolean(s))
      .join(", ");
    const publishedAt = a.published ? new Date(a.published) : new Date();
    out.push({
      source: "ESPN",
      leagueCode,
      title: title.slice(0, 280),
      summary: (descText || title).slice(0, 600),
      content: [title, descText, tags ? `Topics: ${tags}` : ""].filter(Boolean).join("\n"),
      url,
      imageUrl: a.images?.[0]?.url ?? null,
      publishedAt: Number.isNaN(publishedAt.getTime()) ? new Date() : publishedAt,
    });
  }
  return out;
}

async function fetchRssSource(
  source: string,
  url: string,
  leagueCode: AiSupportedLeague,
  limit = 16,
): Promise<RawNewsItem[]> {
  const res = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/rss+xml, application/xml, text/xml" },
    signal: AbortSignal.timeout(NEWS_FETCH_TIMEOUT_MS),
  });
  if (!res.ok) return [];
  const xml = await res.text();
  return parseRssFeed(xml, source, limit, leagueCode);
}

export function hashUrl(url: string): string {
  return createHash("sha256").update(url.trim().toLowerCase()).digest("hex");
}

/** Syncs fresh Premier League AND UEFA Champions League news & injury feeds into PostgreSQL */
export async function syncFootballNews(
  db: CasinoDatabase,
  options?: { force?: boolean; logger?: FastifyBaseLogger },
): Promise<{
  fetched: number;
  inserted: number;
  skippedByCooldown: boolean;
}> {
  const syncKey = "pl_cl_news_sync";
  if (!options?.force) {
    const [state] = await db
      .select()
      .from(sportsSyncState)
      .where(eq(sportsSyncState.key, syncKey))
      .limit(1);
    if (state && Date.now() - state.lastSyncedAt.getTime() < NEWS_SYNC_COOLDOWN_MS) {
      return { fetched: 0, inserted: 0, skippedByCooldown: true };
    }
  }

  const settled = await Promise.allSettled([
    // Premier League live feeds
    fetchEspnLeagueNews("eng.1", "PL"),
    fetchRssSource(
      "BBC Sport",
      "https://feeds.bbci.co.uk/sport/football/premier-league/rss.xml",
      "PL",
      16,
    ),
    fetchRssSource(
      "The Guardian",
      "https://www.theguardian.com/football/premierleague/rss",
      "PL",
      16,
    ),
    fetchRssSource("Sky Sports", "https://www.skysports.com/rss/12040", "PL", 16),
    // UEFA Champions League live feeds
    fetchEspnLeagueNews("uefa.champions", "CL"),
    fetchRssSource(
      "BBC Sport",
      "https://feeds.bbci.co.uk/sport/football/european/rss.xml",
      "CL",
      16,
    ),
    fetchRssSource(
      "The Guardian",
      "https://www.theguardian.com/football/championsleague/rss",
      "CL",
      16,
    ),
    fetchRssSource("Sky Sports", "https://www.skysports.com/rss/11945", "CL", 16),
  ]);

  const allRaw: RawNewsItem[] = [];
  for (const res of settled) {
    if (res.status === "fulfilled") {
      allRaw.push(...res.value);
    } else {
      options?.logger?.warn({ err: res.reason }, "Football news source fetch failed (non-fatal)");
    }
  }

  // Dedupe by URL hash (prefer CL tag if article appears in both European and domestic feeds)
  const deduped = new Map<string, RawNewsItem>();
  for (const item of allRaw) {
    const h = hashUrl(item.url);
    if (!deduped.has(h) || item.leagueCode === "CL") {
      deduped.set(h, item);
    }
  }

  let inserted = 0;
  for (const [urlHash, item] of deduped.entries()) {
    const teams = extractFootballTeams(`${item.title} ${item.content}`);
    const category = classifyNewsCategory(item.title, item.summary);
    const res = await db
      .insert(sportsNewsArticles)
      .values({
        urlHash,
        source: item.source,
        leagueCode: item.leagueCode,
        title: item.title,
        summary: item.summary,
        content: item.content,
        url: item.url,
        imageUrl: item.imageUrl,
        category,
        teamsJson: teams,
        publishedAt: item.publishedAt,
      })
      .onConflictDoNothing({ target: sportsNewsArticles.urlHash })
      .returning({ id: sportsNewsArticles.id });

    if (res.length > 0) inserted++;
  }

  const now = new Date();
  await db
    .insert(sportsSyncState)
    .values({
      key: syncKey,
      lastSyncedAt: now,
      metaJson: { fetched: deduped.size, inserted },
      updatedAt: now,
    })
    .onConflictDoUpdate({
      target: sportsSyncState.key,
      set: {
        lastSyncedAt: now,
        metaJson: { fetched: deduped.size, inserted },
        updatedAt: now,
      },
    });

  return { fetched: deduped.size, inserted, skippedByCooldown: false };
}

/** Backwards-compatible alias */
export const syncPremierLeagueNews = syncFootballNews;

export interface LiveStandingEntry {
  readonly rank: number;
  readonly teamName: string;
  readonly played: number;
  readonly won: number;
  readonly drawn: number;
  readonly lost: number;
  readonly gd: number;
  readonly points: number;
}

const standingsCache = new Map<
  AiSupportedLeague,
  { expiresAt: number; entries: LiveStandingEntry[] }
>();

/** Fetches live 20-team Premier League or 36-team UEFA Champions League table directly from ESPN */
export async function fetchLiveLeagueStandings(
  leagueCode: AiSupportedLeague,
): Promise<LiveStandingEntry[]> {
  const cached = standingsCache.get(leagueCode);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.entries;
  }

  const slug = leagueCode === "CL" ? "uefa.champions" : "eng.1";
  try {
    const res = await fetch(`https://site.api.espn.com/apis/v2/sports/soccer/${slug}/standings`, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(6_000),
    });
    if (!res.ok) return cached?.entries ?? [];
    const data = (await res.json()) as {
      children?: Array<{
        standings?: {
          entries?: Array<{
            team?: { displayName?: string; shortDisplayName?: string };
            stats?: Array<{ name?: string; value?: number }>;
          }>;
        };
      }>;
    };

    const rawEntries = data.children?.[0]?.standings?.entries ?? [];
    const entries: LiveStandingEntry[] = rawEntries
      .map((e, idx) => {
        const stat = (name: string) => Number(e.stats?.find((s) => s.name === name)?.value ?? 0);
        return {
          rank: stat("rank") || idx + 1,
          teamName: e.team?.displayName ?? e.team?.shortDisplayName ?? "",
          played: stat("gamesPlayed"),
          won: stat("wins"),
          drawn: stat("ties"),
          lost: stat("losses"),
          gd: stat("pointDifferential"),
          points: stat("points"),
        };
      })
      .filter((e) => Boolean(e.teamName));

    standingsCache.set(leagueCode, {
      expiresAt: Date.now() + STANDINGS_CACHE_TTL_MS,
      entries,
    });
    return entries;
  } catch {
    return cached?.entries ?? [];
  }
}

export function findTeamStanding(
  standings: readonly LiveStandingEntry[],
  teamName: string,
): LiveStandingEntry | null {
  const canon = canonicalizeClubName(teamName);
  const canonLower = canon.toLowerCase();

  // Pass 1: Strict canonical club match (prevents "Atlético Madrid" matching "Real Madrid" or "Inter Milan" matching "AC Milan")
  for (const row of standings) {
    if (canonicalizeClubName(row.teamName).toLowerCase() === canonLower) {
      return row;
    }
  }

  // Pass 2: Fallback fuzzy token match only when club names aren't two distinct known clubs
  const isKnownQueryClub = CLUB_ALIASES.some((c) => c.canonical.toLowerCase() === canonLower);
  for (const row of standings) {
    const rowCanonLower = canonicalizeClubName(row.teamName).toLowerCase();
    const isKnownRowClub = CLUB_ALIASES.some((c) => c.canonical.toLowerCase() === rowCanonLower);
    if (isKnownQueryClub && isKnownRowClub && rowCanonLower !== canonLower) continue;
    if (teamsLikelyMatch(row.teamName, teamName) || teamsLikelyMatch(row.teamName, canon)) {
      return row;
    }
  }
  return null;
}

export interface EspnExtraMatchIntel {
  readonly injuries: Array<{
    readonly teamName: string;
    readonly player: string;
    readonly status: string;
    readonly detail: string;
  }>;
  readonly headToHead: Array<{
    readonly date: string;
    readonly homeTeam: string;
    readonly awayTeam: string;
    readonly score: string;
  }>;
  readonly espnWinProb: { home: number; draw: number; away: number } | null;
  readonly previewNotes: string[];
}

/** Pulls deeper official ESPN match summary intelligence (injuries, H2H, notes) for PL & UCL fixtures */
export async function fetchEspnMatchExtraIntel(
  espnEventId: string | null | undefined,
  espnLeagueSlug: string | null | undefined = "eng.1",
): Promise<EspnExtraMatchIntel> {
  const empty: EspnExtraMatchIntel = {
    injuries: [],
    headToHead: [],
    espnWinProb: null,
    previewNotes: [],
  };
  if (!espnEventId) return empty;

  const slug = espnLeagueSlug || "eng.1";

  try {
    const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/${encodeURIComponent(slug)}/summary?event=${encodeURIComponent(espnEventId)}`;
    const res = await fetch(url, {
      headers: { "User-Agent": USER_AGENT, Accept: "application/json" },
      signal: AbortSignal.timeout(6_000),
    });
    if (!res.ok) return empty;

    const data = (await res.json()) as Record<string, unknown>;
    const injuries: EspnExtraMatchIntel["injuries"] = [];
    const rawInjuries = Array.isArray(data.injuries) ? data.injuries : [];
    for (const group of rawInjuries) {
      const g = group as {
        team?: { displayName?: string };
        injuries?: Array<{
          status?: string;
          longComment?: string;
          shortComment?: string;
          athlete?: { displayName?: string };
          type?: { description?: string };
        }>;
      };
      const teamName = g.team?.displayName ?? "Unknown";
      for (const inj of g.injuries ?? []) {
        const player = inj.athlete?.displayName;
        if (!player) continue;
        injuries.push({
          teamName,
          player,
          status: inj.status ?? "Questionable",
          detail: inj.shortComment ?? inj.longComment ?? inj.type?.description ?? "Fitness concern",
        });
      }
    }

    const headToHead: EspnExtraMatchIntel["headToHead"] = [];
    const h2hArr = Array.isArray(data.headToHeadGames) ? data.headToHeadGames : [];
    for (const block of h2hArr) {
      const events = (block as { events?: Array<Record<string, unknown>> }).events ?? [];
      for (const ev of events.slice(0, 6)) {
        const score = String(ev.score ?? "");
        const atVs = String(ev.atVs ?? "vs");
        const opp = (ev.opponent as { displayName?: string } | undefined)?.displayName ?? "";
        const team = (block as { team?: { displayName?: string } }).team?.displayName ?? "";
        if (!score || !opp) continue;
        headToHead.push({
          date: String(ev.gameDate ?? "").slice(0, 10),
          homeTeam: atVs === "vs" ? team : opp,
          awayTeam: atVs === "vs" ? opp : team,
          score,
        });
      }
      if (headToHead.length >= 6) break;
    }

    const previewNotes: string[] = [];
    const article = data.article as
      | { headline?: string; story?: string; description?: string }
      | undefined;
    if (article?.headline) {
      previewNotes.push(article.headline);
    }
    if (article?.description) {
      previewNotes.push(article.description);
    }

    return {
      injuries: injuries.slice(0, 20),
      headToHead: headToHead.slice(0, 6),
      espnWinProb: null,
      previewNotes: previewNotes.slice(0, 4),
    };
  } catch {
    return empty;
  }
}

export async function listRecentFootballNews(
  db: CasinoDatabase,
  leagueCodes: readonly AiSupportedLeague[] = ["PL", "CL"],
  limit = 60,
): Promise<SportsNewsArticleRow[]> {
  return db
    .select()
    .from(sportsNewsArticles)
    .where(inArray(sportsNewsArticles.leagueCode, [...leagueCodes]))
    .orderBy(desc(sportsNewsArticles.publishedAt))
    .limit(limit);
}
