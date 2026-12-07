import type { SportsEventRow } from "@casino/db";
import type { FastifyBaseLogger } from "fastify";
import { normalizeTeamName } from "./engine.js";

// ============================================================================
// VERIFIED OFFICIAL LEGAL YOUTUBE FOOTBALL CHANNELS (100% EMBEDDABLE)
// ============================================================================

export interface OfficialFootballChannel {
  readonly id: string;
  readonly handle: string;
  readonly name: string;
  readonly flag: string;
  readonly leagueCode: string;
  readonly country: string;
  /** Channels that regularly broadcast full live matches on YouTube for free */
  readonly streamsFullMatches: boolean;
}

export const OFFICIAL_FOOTBALL_CHANNELS: readonly OfficialFootballChannel[] = [
  {
    id: "UCBFe_1BsDBtUhf1vkp0z5Bg",
    handle: "@SetantaSportsPremierLeague",
    name: "Setanta Sports Premier League",
    flag: "🏴󠁧󠁢󠁥󠁮󠁧󠁿",
    leagueCode: "PL_SETANTA",
    country: "Georgia / EPL",
    streamsFullMatches: false,
  },
  {
    id: "UCRoKzN3kelfU_hvfvT6XgNA",
    handle: "@SetantaSportsFootball",
    name: "Setanta Sports Football",
    flag: "⚽",
    leagueCode: "EU_SETANTA",
    country: "Georgia / Europe",
    streamsFullMatches: false,
  },
  {
    id: "UCCoEHKzDLZLrLtwsdL2X-BQ",
    handle: "@SetantaSportsGeorgia",
    name: "Setanta Sports Georgia",
    flag: "🇬🇪",
    leagueCode: "GEO_SETANTA",
    country: "Georgia",
    streamsFullMatches: false,
  },
  {
    id: "UCgiYzhZ9cG24ODr3uHswxhw",
    handle: "@ErovnuliLiga",
    name: "Crystalbet ეროვნული ლიგა",
    flag: "🇬🇪",
    leagueCode: "GEO",
    country: "Georgia",
    streamsFullMatches: true,
  },
  {
    id: "UCmQp6ZaAejJKKkXc_Y_lh1A",
    handle: "@JLEAGUEInternational",
    name: "J.LEAGUE International",
    flag: "🇯🇵",
    leagueCode: "JPL",
    country: "Japan",
    streamsFullMatches: true,
  },
  {
    id: "UCqn7r-so0mBLaJTtTms9dAQ",
    handle: "@concacaf",
    name: "Concacaf",
    flag: "🌎",
    leagueCode: "CONCACAF",
    country: "Americas",
    streamsFullMatches: true,
  },
  {
    id: "UCBhFPYpX9WBxYRMGzqLjoMA",
    handle: "@USL",
    name: "USL on YouTube",
    flag: "🇺🇸",
    leagueCode: "USL",
    country: "USA",
    streamsFullMatches: true,
  },
  {
    id: "UCnj0TjaM0wyxkAWW_nz8_1g",
    handle: "@TheAFCHub",
    name: "The AFC Hub",
    flag: "🌏",
    leagueCode: "AFC",
    country: "Asia",
    streamsFullMatches: true,
  },
  {
    id: "UCpcTrCXblq78GZrTUTLWeBw",
    handle: "@fifa",
    name: "FIFA",
    flag: "🌍",
    leagueCode: "WC",
    country: "World",
    streamsFullMatches: true,
  },
  {
    id: "UCyGa1YEx9ST66rYrJTGIKOw",
    handle: "@UEFA",
    name: "UEFA",
    flag: "🇪🇺",
    leagueCode: "CL",
    country: "Europe",
    streamsFullMatches: true,
  },
  {
    id: "UCG5qGWdu8nIRZqJ_GgDwQ-w",
    handle: "@premierleague",
    name: "Premier League",
    flag: "🏴󠁧󠁢󠁥󠁮󠁧󠁿",
    leagueCode: "PL",
    country: "England",
    streamsFullMatches: false,
  },
  {
    id: "UCTv-XvfzLX3i4IGWAm4sbmA",
    handle: "@LaLiga",
    name: "LALIGA EA SPORTS",
    flag: "🇪🇸",
    leagueCode: "PD",
    country: "Spain",
    streamsFullMatches: false,
  },
  {
    id: "UCBJeMCIeLQos7wacox4hmLQ",
    handle: "@seriea",
    name: "Serie A",
    flag: "🇮🇹",
    leagueCode: "SA",
    country: "Italy",
    streamsFullMatches: false,
  },
  {
    id: "UC6UL29enLNe4mqwTfAyeNuw",
    handle: "@bundesliga",
    name: "Bundesliga",
    flag: "🇩🇪",
    leagueCode: "BL1",
    country: "Germany",
    streamsFullMatches: false,
  },
  {
    id: "UCQsH5XtIc9hONE1BQjucM0g",
    handle: "@Ligue1",
    name: "Ligue 1 McDonald's",
    flag: "🇫🇷",
    leagueCode: "FL1",
    country: "France",
    streamsFullMatches: false,
  },
  {
    id: "UCSZbXT5TLLW_i-5W8FZpFsg",
    handle: "@mls",
    name: "Major League Soccer",
    flag: "🇺🇸",
    leagueCode: "MLS",
    country: "USA",
    streamsFullMatches: false,
  },
  {
    id: "UClgFf9mS1mZI2D_vo-ZTpmQ",
    handle: "@Libertadores",
    name: "CONMEBOL Libertadores",
    flag: "🌎",
    leagueCode: "BSA",
    country: "South America",
    streamsFullMatches: false,
  },
];

const CHANNEL_BY_ID = new Map(OFFICIAL_FOOTBALL_CHANNELS.map((c) => [c.id, c]));
const CHANNEL_BY_LEAGUE = new Map(OFFICIAL_FOOTBALL_CHANNELS.map((c) => [c.leagueCode, c]));

export interface FootballYouTubeVideo {
  readonly videoId: string;
  readonly title: string;
  readonly channelId: string;
  readonly channelName: string;
  readonly leagueCode: string;
  readonly flag: string;
  readonly thumbnail: string;
  readonly publishedAt: string;
  readonly isLive: boolean;
  readonly embedUrl: string;
  readonly watchUrl: string;
  readonly matchRelevance?: "exact" | "team" | "league";
}

export interface FootballStreamsHubPayload {
  readonly apiMode: "youtube-data-api-v3" | "official-rss-live";
  readonly hasYouTubeApiKey: boolean;
  readonly liveStreams: FootballYouTubeVideo[];
  readonly officialVideos: FootballYouTubeVideo[];
  readonly channels: ReadonlyArray<
    OfficialFootballChannel & { readonly isLiveNow: boolean; readonly liveCount: number }
  >;
  readonly updatedAt: string;
}

// ============================================================================
// CACHES (PROTECT FREE DAILY QUOTA & KEEP RESPONSE TIME < 20ms!)
// ============================================================================

const rssCache = new Map<string, { expiresAt: number; videos: FootballYouTubeVideo[] }>();
let liveHubCache: { expiresAt: number; data: FootballStreamsHubPayload } | null = null;
const matchVideoCache = new Map<string, { expiresAt: number; videos: FootballYouTubeVideo[] }>();

function decodeXmlEntities(input: string): string {
  return input
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&apos;/g, "'");
}

function buildVideo(params: {
  videoId: string;
  title: string;
  channelId: string;
  channelName: string;
  leagueCode: string;
  flag: string;
  publishedAt: string;
  isLive: boolean;
  thumbnail?: string;
  matchRelevance?: "exact" | "team" | "league";
}): FootballYouTubeVideo {
  return {
    videoId: params.videoId,
    title: params.title,
    channelId: params.channelId,
    channelName: params.channelName,
    leagueCode: params.leagueCode,
    flag: params.flag,
    thumbnail: params.thumbnail ?? `https://i.ytimg.com/vi/${params.videoId}/hqdefault.jpg`,
    publishedAt: params.publishedAt,
    isLive: params.isLive,
    embedUrl: `https://www.youtube-nocookie.com/embed/${params.videoId}?rel=0&modestbranding=1`,
    watchUrl: `https://www.youtube.com/watch?v=${params.videoId}`,
    matchRelevance: params.matchRelevance,
  };
}

// ============================================================================
// 1. OFFICIAL PUBLIC YOUTUBE CHANNEL ATOM RSS (0 API UNITS!)
// ============================================================================

async function fetchChannelRssVideos(
  channel: OfficialFootballChannel,
): Promise<FootballYouTubeVideo[]> {
  const cached = rssCache.get(channel.id);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.videos;
  }

  try {
    const url = `https://www.youtube.com/feeds/videos.xml?channel_id=${encodeURIComponent(channel.id)}`;
    const res = await fetch(url, {
      headers: { Accept: "application/atom+xml, application/xml, text/xml" },
      signal: AbortSignal.timeout(6_000),
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const entries = xml.match(/<entry>[\s\S]*?<\/entry>/g) ?? [];
    const videos: FootballYouTubeVideo[] = [];

    for (const entry of entries.slice(0, 12)) {
      const videoId = entry.match(/<yt:videoId>([^<]+)<\/yt:videoId>/)?.[1]?.trim();
      const rawTitle = entry.match(/<title>([^<]+)<\/title>/)?.[1]?.trim();
      const publishedAt =
        entry.match(/<published>([^<]+)<\/published>/)?.[1]?.trim() ?? new Date().toISOString();
      if (!videoId || !rawTitle) continue;
      const title = decodeXmlEntities(rawTitle);
      // Skip obvious vertical #shorts if clearly tagged, prefer widescreen match highlights/streams
      if (/#shorts\b/i.test(title)) continue;

      videos.push(
        buildVideo({
          videoId,
          title,
          channelId: channel.id,
          channelName: channel.name,
          leagueCode: channel.leagueCode,
          flag: channel.flag,
          publishedAt,
          isLive:
            /\bLIVE\b/i.test(title) && Date.now() - new Date(publishedAt).getTime() < 6 * 3_600_000,
        }),
      );
    }

    rssCache.set(channel.id, { expiresAt: Date.now() + 10 * 60_000, videos });
    return videos;
  } catch {
    return [];
  }
}

// ============================================================================
// 2. YOUTUBE DATA API v3 (eventType=live & videoEmbeddable=true)
// ============================================================================

interface YouTubeSearchApiItem {
  readonly id?: { readonly videoId?: string };
  readonly snippet?: {
    readonly title?: string;
    readonly channelId?: string;
    readonly channelTitle?: string;
    readonly publishedAt?: string;
    readonly liveBroadcastContent?: string;
    readonly thumbnails?: {
      readonly high?: { readonly url?: string };
      readonly medium?: { readonly url?: string };
    };
  };
}

async function queryYouTubeDataApiSearch(
  apiKey: string,
  params: {
    channelId?: string;
    q?: string;
    eventType?: "live" | "completed";
    maxResults?: number;
  },
  logger?: FastifyBaseLogger,
): Promise<YouTubeSearchApiItem[]> {
  const sp = new URLSearchParams({
    key: apiKey,
    part: "snippet",
    type: "video",
    videoEmbeddable: "true",
    safeSearch: "moderate",
    maxResults: String(params.maxResults ?? 8),
  });
  if (params.channelId) sp.set("channelId", params.channelId);
  if (params.q) sp.set("q", params.q);
  if (params.eventType) sp.set("eventType", params.eventType);

  try {
    const res = await fetch(`https://www.googleapis.com/youtube/v3/search?${sp.toString()}`, {
      signal: AbortSignal.timeout(7_000),
    });
    if (!res.ok) {
      logger?.warn(
        { status: res.status, channelId: params.channelId, q: params.q },
        "YouTube Data API v3 search returned non-200 status",
      );
      return [];
    }
    const data = (await res.json()) as { items?: YouTubeSearchApiItem[] };
    return data.items ?? [];
  } catch (err) {
    logger?.warn({ err }, "YouTube Data API v3 network error");
    return [];
  }
}

// ============================================================================
// 3. ZERO-KEY LIVE CHECK ON OFFICIAL FREE-TO-AIR CHANNELS (/channel/{id}/live)
// ============================================================================

async function checkOfficialChannelLiveNoKey(
  channel: OfficialFootballChannel,
): Promise<FootballYouTubeVideo | null> {
  try {
    const res = await fetch(`https://www.youtube.com/channel/${channel.id}/live`, {
      headers: { "User-Agent": "Mozilla/5.0" },
      signal: AbortSignal.timeout(5_500),
    });
    if (!res.ok) return null;
    const html = await res.text();
    // Only consider genuinely LIVE broadcasts (both canonical watch?v= AND isLiveBroadcast/isLiveNow)
    const isActuallyLive =
      /"isLiveNow":true/.test(html) ||
      (/"isLiveBroadcast":true/.test(html) && !/"endDate":/.test(html));
    if (!isActuallyLive) return null;

    const canonicalMatch = html.match(
      /<link rel="canonical" href="https:\/\/www\.youtube\.com\/watch\?v=([A-Za-z0-9_-]{11})"/,
    );
    const videoId = canonicalMatch?.[1];
    if (!videoId) return null;

    const titleRaw =
      html.match(/<meta name="title" content="([^"]+)"/)?.[1] ??
      html.match(/<title>([^<]+)<\/title>/)?.[1]?.replace(/ - YouTube$/, "") ??
      `${channel.name} Live Match`;

    return buildVideo({
      videoId,
      title: decodeXmlEntities(titleRaw),
      channelId: channel.id,
      channelName: channel.name,
      leagueCode: channel.leagueCode,
      flag: channel.flag,
      publishedAt: new Date().toISOString(),
      isLive: true,
    });
  } catch {
    return null;
  }
}

// ============================================================================
// PUBLIC API: LIVE STREAMS & OFFICIAL LEAGUE VIDEO HUB
// ============================================================================

export async function getFootballStreamsHub(options: {
  youtubeApiKey?: string;
  forceRefresh?: boolean;
  logger?: FastifyBaseLogger;
}): Promise<FootballStreamsHubPayload> {
  if (!options.forceRefresh && liveHubCache && liveHubCache.expiresAt > Date.now()) {
    return liveHubCache.data;
  }

  const liveMap = new Map<string, FootballYouTubeVideo>();

  // A. Fetch live broadcasts via YouTube Data API v3 (if key configured) OR official channel live check
  if (options.youtubeApiKey) {
    const liveChannels = OFFICIAL_FOOTBALL_CHANNELS.filter((c) => c.streamsFullMatches);
    const [channelSearches, globalSearch] = await Promise.all([
      Promise.all(
        liveChannels.map((ch) =>
          queryYouTubeDataApiSearch(
            options.youtubeApiKey!,
            { channelId: ch.id, eventType: "live", maxResults: 3 },
            options.logger,
          ).then((items) => ({ ch, items })),
        ),
      ),
      queryYouTubeDataApiSearch(
        options.youtubeApiKey,
        { q: "official football match live stream", eventType: "live", maxResults: 8 },
        options.logger,
      ),
    ]);

    for (const { ch, items } of channelSearches) {
      for (const item of items) {
        const videoId = item.id?.videoId;
        const title = item.snippet?.title;
        if (!videoId || !title) continue;
        liveMap.set(
          videoId,
          buildVideo({
            videoId,
            title: decodeXmlEntities(title),
            channelId: ch.id,
            channelName: ch.name,
            leagueCode: ch.leagueCode,
            flag: ch.flag,
            publishedAt: item.snippet?.publishedAt ?? new Date().toISOString(),
            thumbnail: item.snippet?.thumbnails?.high?.url ?? item.snippet?.thumbnails?.medium?.url,
            isLive: true,
          }),
        );
      }
    }

    for (const item of globalSearch) {
      const videoId = item.id?.videoId;
      const title = item.snippet?.title;
      const cid = item.snippet?.channelId ?? "";
      if (!videoId || !title || liveMap.has(videoId)) continue;
      const known = CHANNEL_BY_ID.get(cid);
      liveMap.set(
        videoId,
        buildVideo({
          videoId,
          title: decodeXmlEntities(title),
          channelId: cid || "world",
          channelName: known?.name ?? item.snippet?.channelTitle ?? "Official Football Live",
          leagueCode: known?.leagueCode ?? "INTL",
          flag: known?.flag ?? "⚽",
          publishedAt: item.snippet?.publishedAt ?? new Date().toISOString(),
          thumbnail: item.snippet?.thumbnails?.high?.url ?? item.snippet?.thumbnails?.medium?.url,
          isLive: true,
        }),
      );
    }
  } else {
    // Zero-key official mode: check free-to-air live-streaming league channels directly
    const liveChannels = OFFICIAL_FOOTBALL_CHANNELS.filter((c) => c.streamsFullMatches);
    const liveResults = await Promise.all(
      liveChannels.map((ch) => checkOfficialChannelLiveNoKey(ch)),
    );
    for (const vid of liveResults) {
      if (vid) liveMap.set(vid.videoId, vid);
    }
  }

  // B. Fetch latest official videos from all 14 verified league RSS feeds (0 API quota!)
  const rssBatches = await Promise.all(
    OFFICIAL_FOOTBALL_CHANNELS.map((ch) => fetchChannelRssVideos(ch)),
  );
  const officialVideos: FootballYouTubeVideo[] = [];
  for (const batch of rssBatches) {
    for (const vid of batch.slice(0, 6)) {
      if (liveMap.has(vid.videoId)) continue;
      officialVideos.push(vid);
    }
  }
  officialVideos.sort(
    (a, b) => new Date(b.publishedAt).getTime() - new Date(a.publishedAt).getTime(),
  );

  const liveStreams = Array.from(liveMap.values());
  const liveCountByChannel = new Map<string, number>();
  for (const s of liveStreams) {
    liveCountByChannel.set(s.channelId, (liveCountByChannel.get(s.channelId) ?? 0) + 1);
  }

  const payload: FootballStreamsHubPayload = {
    apiMode: options.youtubeApiKey ? "youtube-data-api-v3" : "official-rss-live",
    hasYouTubeApiKey: Boolean(options.youtubeApiKey),
    liveStreams,
    officialVideos: officialVideos.slice(0, 64),
    channels: OFFICIAL_FOOTBALL_CHANNELS.map((ch) => ({
      ...ch,
      isLiveNow: (liveCountByChannel.get(ch.id) ?? 0) > 0,
      liveCount: liveCountByChannel.get(ch.id) ?? 0,
    })),
    updatedAt: new Date().toISOString(),
  };

  // Cache 15 min when using YouTube API v3 (protects 10,000 daily quota), 5 min in zero-key RSS mode
  const ttlMs = options.youtubeApiKey ? 15 * 60_000 : 5 * 60_000;
  liveHubCache = { expiresAt: Date.now() + ttlMs, data: payload };
  return payload;
}

// ============================================================================
// PER-MATCH OFFICIAL STREAM & HIGHLIGHTS MATCHER (FOR MATCH CENTER MODAL!)
// ============================================================================

function titleMatchesTeam(normalizedTitle: string, teamName: string): boolean {
  const norm = normalizeTeamName(teamName);
  if (!norm || norm.length < 3) return false;
  if (normalizedTitle.includes(norm)) return true;
  const tokens = norm.split(" ").filter((t) => t.length >= 4);
  return tokens.some((t) => normalizedTitle.includes(t));
}

export async function getOfficialMatchVideos(
  event: SportsEventRow,
  options: { youtubeApiKey?: string; logger?: FastifyBaseLogger },
): Promise<{
  apiMode: "youtube-data-api-v3" | "official-rss-live";
  videos: FootballYouTubeVideo[];
  officialChannel: OfficialFootballChannel | null;
}> {
  const channel =
    CHANNEL_BY_LEAGUE.get(event.leagueCode) ??
    (event.leagueCode === "UEL" || event.leagueCode === "UECL"
      ? (CHANNEL_BY_LEAGUE.get("CL") ?? null)
      : null);

  const cached = matchVideoCache.get(event.id);
  if (cached && cached.expiresAt > Date.now()) {
    return {
      apiMode: options.youtubeApiKey ? "youtube-data-api-v3" : "official-rss-live",
      videos: cached.videos,
      officialChannel: channel,
    };
  }

  const matched: FootballYouTubeVideo[] = [];
  const seen = new Set<string>();

  // 1. Check active live streams first
  if (liveHubCache && liveHubCache.expiresAt > Date.now()) {
    for (const s of liveHubCache.data.liveStreams) {
      const nt = normalizeTeamName(s.title);
      const hHit = titleMatchesTeam(nt, event.homeTeam);
      const aHit = titleMatchesTeam(nt, event.awayTeam);
      if (hHit && aHit) {
        seen.add(s.videoId);
        matched.push({ ...s, matchRelevance: "exact" });
      }
    }
  }

  // 2. Check the matching official league channel RSS feed (0 API quota!)
  if (channel) {
    const rssVideos = await fetchChannelRssVideos(channel);
    const exactList: FootballYouTubeVideo[] = [];
    const singleTeamList: FootballYouTubeVideo[] = [];

    for (const v of rssVideos) {
      if (seen.has(v.videoId)) continue;
      const nt = normalizeTeamName(v.title);
      const hHit = titleMatchesTeam(nt, event.homeTeam);
      const aHit = titleMatchesTeam(nt, event.awayTeam);
      if (hHit && aHit) {
        exactList.push({ ...v, matchRelevance: "exact" });
      } else if (hHit || aHit) {
        singleTeamList.push({ ...v, matchRelevance: "team" });
      }
    }

    for (const v of [...exactList, ...singleTeamList]) {
      if (!seen.has(v.videoId)) {
        seen.add(v.videoId);
        matched.push(v);
      }
    }

    // 3. If YOUTUBE_API_KEY is configured & no exact video found in RSS, run 1 targeted official channel search!
    if (options.youtubeApiKey && exactList.length === 0) {
      const q = `${event.homeShortName ?? event.homeTeam} ${event.awayShortName ?? event.awayTeam}`;
      const apiItems = await queryYouTubeDataApiSearch(
        options.youtubeApiKey,
        {
          channelId: channel.id,
          q,
          eventType: event.status === "live" ? "live" : undefined,
          maxResults: 4,
        },
        options.logger,
      );
      for (const item of apiItems) {
        const videoId = item.id?.videoId;
        const title = item.snippet?.title;
        if (!videoId || !title || seen.has(videoId)) continue;
        seen.add(videoId);
        matched.unshift(
          buildVideo({
            videoId,
            title: decodeXmlEntities(title),
            channelId: channel.id,
            channelName: channel.name,
            leagueCode: channel.leagueCode,
            flag: channel.flag,
            publishedAt: item.snippet?.publishedAt ?? new Date().toISOString(),
            thumbnail: item.snippet?.thumbnails?.high?.url ?? item.snippet?.thumbnails?.medium?.url,
            isLive: item.snippet?.liveBroadcastContent === "live",
            matchRelevance: "exact",
          }),
        );
      }
    }

    // 4. Also include official Setanta Sports Premier League / Football reviews for PL & top European leagues!
    const setantaCh =
      event.leagueCode === "PL"
        ? CHANNEL_BY_LEAGUE.get("PL_SETANTA")
        : ["PD", "SA", "BL1", "FL1", "CL", "UEL"].includes(event.leagueCode)
          ? CHANNEL_BY_LEAGUE.get("EU_SETANTA")
          : null;
    if (setantaCh) {
      const setantaVids = await fetchChannelRssVideos(setantaCh);
      for (const v of setantaVids.slice(0, 3)) {
        if (matched.length >= 6) break;
        if (!seen.has(v.videoId)) {
          seen.add(v.videoId);
          matched.push({ ...v, matchRelevance: "league" });
        }
      }
    }

    // 5. Pad with latest official league channel highlights so Watch tab is always rich!
    for (const v of rssVideos.slice(0, 4)) {
      if (matched.length >= 6) break;
      if (!seen.has(v.videoId)) {
        seen.add(v.videoId);
        matched.push({ ...v, matchRelevance: "league" });
      }
    }
  }

  const finalVideos = matched.slice(0, 6);
  matchVideoCache.set(event.id, {
    expiresAt: Date.now() + (event.status === "live" ? 3 * 60_000 : 25 * 60_000),
    videos: finalVideos,
  });

  return {
    apiMode: options.youtubeApiKey ? "youtube-data-api-v3" : "official-rss-live",
    videos: finalVideos,
    officialChannel: channel,
  };
}
