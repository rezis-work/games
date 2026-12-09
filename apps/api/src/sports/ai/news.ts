import { createHash } from "node:crypto";
import {
  type CasinoDatabase,
  type SportsNewsArticleRow,
  desc,
  eq,
  sportsNewsArticles,
  sportsSyncState,
} from "@casino/db";
import type { FastifyBaseLogger } from "fastify";
import type { NewsCategory } from "./types.js";

const NEWS_SYNC_COOLDOWN_MS = 10 * 60 * 1000; // 10 minutes
const NEWS_FETCH_TIMEOUT_MS = 8_000;
const USER_AGENT = "NeonVaultSportsAI/1.0 (+https://rezis-games.vercel.app)";

interface RawNewsItem {
  readonly source: string;
  readonly title: string;
  readonly summary: string;
  readonly content: string;
  readonly url: string;
  readonly imageUrl: string | null;
  readonly publishedAt: Date;
}

/** Canonical Premier League clubs & aliases/nicknames for robust team entity tagging */
export const PREMIER_LEAGUE_CLUB_ALIASES: ReadonlyArray<{
  readonly canonical: string;
  readonly patterns: readonly RegExp[];
}> = [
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
    patterns: [/\bnottingham forest\b/i, /\bforest\b/i, /\bcity ground\b/i],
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
];

export function canonicalizeClubName(rawName: string): string {
  for (const club of PREMIER_LEAGUE_CLUB_ALIASES) {
    if (club.patterns.some((p) => p.test(rawName))) {
      return club.canonical;
    }
  }
  return rawName
    .replace(/\b(FC|AFC|CF|SC)\b/gi, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractPremierLeagueTeams(text: string): string[] {
  const matched = new Set<string>();
  for (const club of PREMIER_LEAGUE_CLUB_ALIASES) {
    if (club.patterns.some((re) => re.test(text))) {
      matched.add(club.canonical);
    }
  }
  return Array.from(matched);
}

export function classifyNewsCategory(title: string, summary: string): NewsCategory {
  const text = `${title} ${summary}`.toLowerCase();
  if (
    /\b(injur|hamstring|knee|ankle|acl|groin|calf|concussion|ruled out|sidelined|fitness|doubt|suspend|ban|red card|medical|scan|surgery|blow|miss(?:es|ing)?|return(?:s|ing)? from)\b/.test(
      text,
    )
  ) {
    return "injury";
  }
  if (
    /\b(preview|prediction|team news|predicted xi|line-?up|head-to-head|kick-?off|how to watch|odds|matchday)\b/.test(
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
    /\b(winless|unbeaten|streak|form|crisis|momentum|slump|title race|relegation|top four|table|thrash|comeback|dominant|struggl)\b/.test(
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

export function parseRssFeed(xml: string, source: string, maxItems = 20): RawNewsItem[] {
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

async function fetchEspnPremierLeagueNews(): Promise<RawNewsItem[]> {
  const res = await fetch(
    "https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/news?limit=25",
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

async function fetchRssSource(source: string, url: string, limit = 18): Promise<RawNewsItem[]> {
  const res = await fetch(url, {
    headers: { "User-Agent": USER_AGENT, Accept: "application/rss+xml, application/xml, text/xml" },
    signal: AbortSignal.timeout(NEWS_FETCH_TIMEOUT_MS),
  });
  if (!res.ok) return [];
  const xml = await res.text();
  return parseRssFeed(xml, source, limit);
}

export function hashUrl(url: string): string {
  return createHash("sha256").update(url.trim().toLowerCase()).digest("hex");
}

export async function syncPremierLeagueNews(
  db: CasinoDatabase,
  options?: { force?: boolean; logger?: FastifyBaseLogger },
): Promise<{
  fetched: number;
  inserted: number;
  skippedByCooldown: boolean;
}> {
  const syncKey = "pl_news_sync";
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
    fetchEspnPremierLeagueNews(),
    fetchRssSource(
      "BBC Sport",
      "https://feeds.bbci.co.uk/sport/football/premier-league/rss.xml",
      18,
    ),
    fetchRssSource("The Guardian", "https://www.theguardian.com/football/premierleague/rss", 18),
    fetchRssSource("Sky Sports", "https://www.skysports.com/rss/12040", 18),
  ]);

  const allRaw: RawNewsItem[] = [];
  for (const res of settled) {
    if (res.status === "fulfilled") {
      allRaw.push(...res.value);
    } else {
      options?.logger?.warn({ err: res.reason }, "PL news source fetch failed (non-fatal)");
    }
  }

  // Dedupe by URL hash
  const deduped = new Map<string, RawNewsItem>();
  for (const item of allRaw) {
    const h = hashUrl(item.url);
    if (!deduped.has(h)) {
      deduped.set(h, item);
    }
  }

  let inserted = 0;
  for (const [urlHash, item] of deduped.entries()) {
    const teams = extractPremierLeagueTeams(`${item.title} ${item.content}`);
    const category = classifyNewsCategory(item.title, item.summary);
    const res = await db
      .insert(sportsNewsArticles)
      .values({
        urlHash,
        source: item.source,
        leagueCode: "PL",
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

/** Pulls deeper official ESPN match summary intelligence (injuries, H2H, notes) for Premier League fixtures */
export async function fetchEspnMatchExtraIntel(
  espnEventId: string | null | undefined,
): Promise<EspnExtraMatchIntel> {
  const empty: EspnExtraMatchIntel = {
    injuries: [],
    headToHead: [],
    espnWinProb: null,
    previewNotes: [],
  };
  if (!espnEventId) return empty;

  try {
    const url = `https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/summary?event=${encodeURIComponent(espnEventId)}`;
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

export async function listRecentPremierLeagueNews(
  db: CasinoDatabase,
  limit = 60,
): Promise<SportsNewsArticleRow[]> {
  return db
    .select()
    .from(sportsNewsArticles)
    .where(eq(sportsNewsArticles.leagueCode, "PL"))
    .orderBy(desc(sportsNewsArticles.publishedAt))
    .limit(limit);
}
