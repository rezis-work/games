import {
  type CasinoDatabase,
  type SportsNewsArticleRow,
  and,
  desc,
  eq,
  inArray,
  isNull,
  sportsAiPostmortems,
  sportsEvents,
  sportsNewsArticles,
} from "@casino/db";
import { OpenAIEmbeddings } from "@langchain/openai";
import { QdrantClient } from "@qdrant/js-client-rest";
import type { FastifyBaseLogger } from "fastify";
import { canonicalizeClubName } from "./news.js";
import {
  AI_SUPPORTED_LEAGUES,
  type AiLearnedLesson,
  type AiPredictorConfig,
  type AiSupportedLeague,
  type MistakeCategory,
  type NewsCategory,
  type PastLessonMemoryItem,
  type RagNewsCitation,
} from "./types.js";

const EMBEDDING_DIM = 1536;

interface QdrantArticlePayload {
  articleId: string;
  leagueCode: string;
  source: string;
  title: string;
  summary: string;
  url: string;
  category: NewsCategory;
  teams: string[];
  publishedAt: string;
  publishedAtTs: number;
}

function createQdrantClient(config: AiPredictorConfig): QdrantClient {
  return new QdrantClient({
    url: config.qdrantUrl,
    apiKey: config.qdrantApiKey || undefined,
    timeout: 8_000,
    checkCompatibility: false,
  });
}

function createEmbeddings(config: AiPredictorConfig): OpenAIEmbeddings {
  return new OpenAIEmbeddings({
    apiKey: config.openaiApiKey,
    model: config.embeddingModel || "text-embedding-3-small",
  });
}

export async function ensureQdrantCollection(
  client: QdrantClient,
  collectionName: string,
): Promise<boolean> {
  try {
    const { collections } = await client.getCollections();
    const exists = collections.some((c) => c.name === collectionName);
    if (!exists) {
      await client.createCollection(collectionName, {
        vectors: {
          size: EMBEDDING_DIM,
          distance: "Cosine",
        },
      });
      await Promise.allSettled([
        client.createPayloadIndex(collectionName, {
          field_name: "leagueCode",
          field_schema: "keyword",
        }),
        client.createPayloadIndex(collectionName, {
          field_name: "category",
          field_schema: "keyword",
        }),
        client.createPayloadIndex(collectionName, {
          field_name: "teams",
          field_schema: "keyword",
        }),
        client.createPayloadIndex(collectionName, {
          field_name: "publishedAtTs",
          field_schema: "integer",
        }),
        client.createPayloadIndex(collectionName, {
          field_name: "docType",
          field_schema: "keyword",
        }),
      ]);
    }
    return true;
  } catch {
    return false;
  }
}

export async function getQdrantHealth(config: AiPredictorConfig): Promise<{
  connected: boolean;
  collection: string;
  pointsCount: number;
}> {
  try {
    const client = createQdrantClient(config);
    const { collections } = await client.getCollections();
    const exists = collections.some((c) => c.name === config.qdrantCollection);
    if (!exists) {
      return { connected: true, collection: config.qdrantCollection, pointsCount: 0 };
    }
    const info = await client.getCollection(config.qdrantCollection);
    return {
      connected: true,
      collection: config.qdrantCollection,
      pointsCount: Number(info.points_count ?? 0),
    };
  } catch {
    return { connected: false, collection: config.qdrantCollection, pointsCount: 0 };
  }
}

function buildArticleDocumentText(article: SportsNewsArticleRow): string {
  const teams = Array.isArray(article.teamsJson) ? article.teamsJson : [];
  const leagueLabel = article.leagueCode === "CL" ? "UEFA Champions League" : "Premier League";
  return [
    `[${article.source} | ${article.category.toUpperCase()} | ${leagueLabel}]`,
    teams.length > 0 ? `Clubs: ${teams.join(", ")}` : "",
    `Headline: ${article.title}`,
    `Summary: ${article.summary}`,
    article.content && article.content !== article.summary
      ? `Details: ${article.content.slice(0, 1200)}`
      : "",
  ]
    .filter(Boolean)
    .join("\n");
}

/** Indexes newly ingested Premier League & Champions League articles into Qdrant */
export async function indexPendingNewsInQdrant(
  db: CasinoDatabase,
  config: AiPredictorConfig,
  options?: { batchLimit?: number; logger?: FastifyBaseLogger },
): Promise<{ indexed: number; qdrantAvailable: boolean }> {
  if (!config.openaiApiKey) {
    return { indexed: 0, qdrantAvailable: false };
  }

  const pending = await db
    .select()
    .from(sportsNewsArticles)
    .where(
      and(
        inArray(sportsNewsArticles.leagueCode, [...AI_SUPPORTED_LEAGUES]),
        isNull(sportsNewsArticles.qdrantIndexedAt),
      ),
    )
    .orderBy(desc(sportsNewsArticles.publishedAt))
    .limit(options?.batchLimit ?? 50);

  if (pending.length === 0) {
    const health = await getQdrantHealth(config);
    return { indexed: 0, qdrantAvailable: health.connected };
  }

  const client = createQdrantClient(config);
  const ready = await ensureQdrantCollection(client, config.qdrantCollection);
  if (!ready) {
    options?.logger?.warn(
      { qdrantUrl: config.qdrantUrl },
      "Qdrant unreachable — skipping vector index",
    );
    return { indexed: 0, qdrantAvailable: false };
  }

  try {
    const embeddings = createEmbeddings(config);
    const docs = pending.map(buildArticleDocumentText);
    const vectors = await embeddings.embedDocuments(docs);

    const points = pending
      .map((article, idx) => {
        const vector = vectors[idx];
        if (!vector || vector.length !== EMBEDDING_DIM) return null;
        const payload: QdrantArticlePayload = {
          articleId: article.id,
          leagueCode: article.leagueCode,
          source: article.source,
          title: article.title,
          summary: article.summary,
          url: article.url,
          category: (article.category as NewsCategory) ?? "general",
          teams: Array.isArray(article.teamsJson) ? article.teamsJson : [],
          publishedAt: article.publishedAt.toISOString(),
          publishedAtTs: Math.floor(article.publishedAt.getTime() / 1000),
        };
        return {
          id: article.id,
          vector,
          payload: payload as unknown as Record<string, unknown>,
        };
      })
      .filter((p): p is NonNullable<typeof p> => p !== null);

    if (points.length > 0) {
      await client.upsert(config.qdrantCollection, {
        wait: true,
        points,
      });

      const now = new Date();
      await db
        .update(sportsNewsArticles)
        .set({ qdrantIndexedAt: now })
        .where(
          inArray(
            sportsNewsArticles.id,
            points.map((p) => p.id),
          ),
        );
    }

    return { indexed: points.length, qdrantAvailable: true };
  } catch (err) {
    options?.logger?.warn({ err }, "Qdrant indexing batch failed (non-fatal)");
    return { indexed: 0, qdrantAvailable: false };
  }
}

function recencyBoost(publishedIso: string): number {
  const ageDays = Math.max(0, (Date.now() - new Date(publishedIso).getTime()) / (86_400 * 1000));
  if (ageDays <= 2) return 0.12;
  if (ageDays <= 5) return 0.08;
  if (ageDays <= 10) return 0.04;
  return 0;
}

/** Semantic Qdrant RAG retrieval with team/injury reranking + automatic Postgres fallback */
export async function retrieveMatchRagContext(
  db: CasinoDatabase,
  config: AiPredictorConfig,
  params: {
    readonly homeTeam: string;
    readonly awayTeam: string;
    readonly leagueCode?: AiSupportedLeague;
    readonly topK?: number;
    readonly logger?: FastifyBaseLogger;
  },
): Promise<{
  readonly citations: RagNewsCitation[];
  readonly retrievalMode: "qdrant" | "postgres_fallback" | "none";
}> {
  const homeCanon = canonicalizeClubName(params.homeTeam);
  const awayCanon = canonicalizeClubName(params.awayTeam);
  const leagueCode: AiSupportedLeague = params.leagueCode ?? "PL";
  const leagueLabel = leagueCode === "CL" ? "UEFA Champions League" : "Premier League";
  const searchLeagues: AiSupportedLeague[] = leagueCode === "CL" ? ["CL", "PL"] : ["PL", "CL"];
  const topK = params.topK ?? 8;

  // Attempt Qdrant semantic vector RAG first
  if (config.openaiApiKey) {
    try {
      const client = createQdrantClient(config);
      const ready = await ensureQdrantCollection(client, config.qdrantCollection);
      if (ready) {
        const embeddings = createEmbeddings(config);
        const queries = [
          `${homeCanon} ${leagueLabel} injuries team news fatigue rotation lineup recent form`,
          `${awayCanon} ${leagueLabel} injuries team news fatigue rotation lineup recent form`,
          `${homeCanon} vs ${awayCanon} ${leagueLabel} preview tactics standings qualification stakes`,
        ];
        const queryVectors = await embeddings.embedDocuments(queries);

        const hits = new Map<string, RagNewsCitation>();
        for (const vec of queryVectors) {
          if (!vec || vec.length !== EMBEDDING_DIM) continue;
          const searchRes = await client.query(config.qdrantCollection, {
            query: vec,
            limit: 10,
            with_payload: true,
            filter: {
              must: [{ key: "leagueCode", match: { any: searchLeagues } }],
              must_not: [{ key: "docType", match: { value: "ai_lesson" } }],
            },
          });

          for (const pt of searchRes.points) {
            const p = pt.payload as unknown as QdrantArticlePayload | undefined;
            if (!p?.articleId || !p.title) continue;
            const teams = Array.isArray(p.teams) ? p.teams : [];
            const mentionsHome =
              teams.includes(homeCanon) || p.title.toLowerCase().includes(homeCanon.toLowerCase());
            const mentionsAway =
              teams.includes(awayCanon) || p.title.toLowerCase().includes(awayCanon.toLowerCase());
            const teamBoost = (mentionsHome ? 0.16 : 0) + (mentionsAway ? 0.16 : 0);
            const leagueBoost = p.leagueCode === leagueCode ? 0.05 : 0;
            const categoryBoost =
              p.category === "injury" ? 0.08 : p.category === "preview" ? 0.06 : 0;
            const combinedScore = Math.min(
              0.99,
              Math.round(
                (pt.score + teamBoost + leagueBoost + categoryBoost + recencyBoost(p.publishedAt)) *
                  1000,
              ) / 1000,
            );

            const existing = hits.get(p.articleId);
            if (!existing || combinedScore > existing.relevanceScore) {
              hits.set(p.articleId, {
                articleId: p.articleId,
                title: p.title,
                source: p.source,
                url: p.url,
                category: p.category ?? "general",
                publishedAt: p.publishedAt,
                snippet: p.summary.slice(0, 320),
                relevanceScore: combinedScore,
                teams,
                retrievalMode: "qdrant",
              });
            }
          }
        }

        const sorted = Array.from(hits.values())
          .sort((a, b) => b.relevanceScore - a.relevanceScore)
          .slice(0, topK);

        if (sorted.length > 0) {
          return { citations: sorted, retrievalMode: "qdrant" };
        }
      }
    } catch (err) {
      params.logger?.warn(
        { err },
        "Qdrant RAG search failed — falling back to Postgres news retrieval",
      );
    }
  }

  // Graceful PostgreSQL fallback: rank recent PL/CL articles by club mention, injury priority & recency
  const recentRows = await db
    .select()
    .from(sportsNewsArticles)
    .where(inArray(sportsNewsArticles.leagueCode, searchLeagues))
    .orderBy(desc(sportsNewsArticles.publishedAt))
    .limit(100);

  if (recentRows.length === 0) {
    return { citations: [], retrievalMode: "none" };
  }

  const homeLower = homeCanon.toLowerCase();
  const awayLower = awayCanon.toLowerCase();

  const scored: RagNewsCitation[] = recentRows.map((row) => {
    const teams = Array.isArray(row.teamsJson) ? row.teamsJson : [];
    const blob = `${row.title} ${row.summary}`.toLowerCase();
    const hitsHome = teams.includes(homeCanon) || blob.includes(homeLower);
    const hitsAway = teams.includes(awayCanon) || blob.includes(awayLower);
    let score = 0.35 + recencyBoost(row.publishedAt.toISOString());
    if (hitsHome) score += 0.28;
    if (hitsAway) score += 0.28;
    if (row.category === "injury") score += 0.08;
    if (row.category === "preview") score += 0.06;
    if (row.category === "form") score += 0.04;

    return {
      articleId: row.id,
      title: row.title,
      source: row.source,
      url: row.url,
      category: (row.category as NewsCategory) ?? "general",
      publishedAt: row.publishedAt.toISOString(),
      snippet: row.summary.slice(0, 320),
      relevanceScore: Math.min(0.99, Math.round(score * 1000) / 1000),
      teams,
      retrievalMode: "postgres_fallback",
    };
  });

  scored.sort((a, b) => b.relevanceScore - a.relevanceScore);
  return {
    citations: scored.slice(0, topK),
    retrievalMode: "postgres_fallback",
  };
}

// ============================================================================
// AI SELF-IMPROVEMENT LESSON MEMORY IN QDRANT (CLOSED-LOOP FEEDBACK RAG)
// ============================================================================

interface QdrantAiLessonPayload {
  docType: "ai_lesson";
  postmortemId: string;
  leagueCode: string;
  matchLabel: string;
  teams: string[];
  pickResult: "won" | "lost" | "void";
  mistakeCategory: MistakeCategory;
  rule: string;
  ruleKa: string;
  verdictSummary: string;
  verdictSummaryKa: string;
  createdAtTs: number;
}

/** Stores a completed AI self-review lesson inside Qdrant so future predictions recall club/market mistakes */
export async function indexAiPostmortemLessonInQdrant(
  db: CasinoDatabase,
  config: AiPredictorConfig,
  params: {
    readonly postmortemId: string;
    readonly leagueCode: string;
    readonly homeTeam: string;
    readonly awayTeam: string;
    readonly pickResult: "won" | "lost" | "void";
    readonly mistakeCategory: MistakeCategory;
    readonly verdictSummary: string;
    readonly verdictSummaryKa: string;
    readonly lessons: readonly AiLearnedLesson[];
    readonly logger?: FastifyBaseLogger;
  },
): Promise<boolean> {
  if (!config.openaiApiKey) return false;
  const primaryLesson = params.lessons[0];
  const rule = primaryLesson?.rule ?? params.verdictSummary;
  const ruleKa = primaryLesson?.ruleKa ?? params.verdictSummaryKa;
  const teams = [canonicalizeClubName(params.homeTeam), canonicalizeClubName(params.awayTeam)];
  const matchLabel = `${teams[0]} vs ${teams[1]}`;

  try {
    const client = createQdrantClient(config);
    const ready = await ensureQdrantCollection(client, config.qdrantCollection);
    if (!ready) return false;

    // Ensure docType keyword index exists on already-created collections
    await client
      .createPayloadIndex(config.qdrantCollection, {
        field_name: "docType",
        field_schema: "keyword",
      })
      .catch(() => {});

    const embeddings = createEmbeddings(config);
    const text = [
      `[AI SELF-REVIEW LESSON | ${params.leagueCode} | ${params.pickResult.toUpperCase()} | mistake=${params.mistakeCategory}]`,
      `Match: ${matchLabel}`,
      `Verdict: ${params.verdictSummary}`,
      `Rules: ${params.lessons.map((l) => l.rule).join(" | ") || rule}`,
    ].join("\n");

    const vec = await embeddings.embedQuery(text);
    if (!vec || vec.length !== EMBEDDING_DIM) return false;

    const payload: QdrantAiLessonPayload = {
      docType: "ai_lesson",
      postmortemId: params.postmortemId,
      leagueCode: params.leagueCode,
      matchLabel,
      teams,
      pickResult: params.pickResult,
      mistakeCategory: params.mistakeCategory,
      rule,
      ruleKa,
      verdictSummary: params.verdictSummary.slice(0, 360),
      verdictSummaryKa: params.verdictSummaryKa.slice(0, 360),
      createdAtTs: Math.floor(Date.now() / 1000),
    };

    await client.upsert(config.qdrantCollection, {
      wait: true,
      points: [
        {
          id: params.postmortemId,
          vector: vec,
          payload: payload as unknown as Record<string, unknown>,
        },
      ],
    });

    await db
      .update(sportsAiPostmortems)
      .set({ qdrantIndexedAt: new Date() })
      .where(eq(sportsAiPostmortems.id, params.postmortemId));

    return true;
  } catch (err) {
    params.logger?.warn({ err }, "Failed to index AI lesson in Qdrant (non-fatal)");
    return false;
  }
}

/** Retrieves past AI self-review lessons & mistakes relevant to an upcoming match */
export async function retrievePastAiLessons(
  db: CasinoDatabase,
  config: AiPredictorConfig,
  params: {
    readonly homeTeam: string;
    readonly awayTeam: string;
    readonly leagueCode: AiSupportedLeague;
    readonly topK?: number;
    readonly logger?: FastifyBaseLogger;
  },
): Promise<PastLessonMemoryItem[]> {
  const homeCanon = canonicalizeClubName(params.homeTeam);
  const awayCanon = canonicalizeClubName(params.awayTeam);
  const topK = params.topK ?? 5;

  // Try Qdrant vector recall of past AI mistakes/wins first
  if (config.openaiApiKey) {
    try {
      const client = createQdrantClient(config);
      const ready = await ensureQdrantCollection(client, config.qdrantCollection);
      if (ready) {
        const embeddings = createEmbeddings(config);
        const query = `${homeCanon} vs ${awayCanon} ${params.leagueCode === "CL" ? "Champions League" : "Premier League"} past prediction mistakes lessons fatigue overconfidence`;
        const vec = await embeddings.embedQuery(query);
        if (vec && vec.length === EMBEDDING_DIM) {
          const res = await client.query(config.qdrantCollection, {
            query: vec,
            limit: topK * 2,
            with_payload: true,
            filter: {
              must: [{ key: "docType", match: { value: "ai_lesson" } }],
            },
          });

          const out: Array<{ score: number; item: PastLessonMemoryItem }> = [];
          for (const pt of res.points) {
            const p = pt.payload as unknown as QdrantAiLessonPayload | undefined;
            if (!p?.postmortemId || !p.rule) continue;
            const teams = Array.isArray(p.teams) ? p.teams : [];
            const teamMatch = teams.includes(homeCanon) || teams.includes(awayCanon);
            // Prioritize losses (mistakes to avoid!) and direct club matches
            const boost =
              (teamMatch ? 0.25 : 0) +
              (p.pickResult === "lost" ? 0.12 : 0) +
              (p.leagueCode === params.leagueCode ? 0.08 : 0);
            out.push({
              score: pt.score + boost,
              item: {
                postmortemId: p.postmortemId,
                matchLabel: p.matchLabel,
                leagueCode: p.leagueCode,
                pickResult: p.pickResult,
                mistakeCategory: p.mistakeCategory,
                rule: p.rule,
                ruleKa: p.ruleKa,
                verdictSummary: p.verdictSummary,
                verdictSummaryKa: p.verdictSummaryKa,
              },
            });
          }

          if (out.length > 0) {
            out.sort((a, b) => b.score - a.score);
            return out.slice(0, topK).map((x) => x.item);
          }
        }
      }
    } catch (err) {
      params.logger?.warn({ err }, "Qdrant AI lesson retrieval failed — falling back to Postgres");
    }
  }

  // PostgreSQL fallback: pull recent post-mortems prioritizing matching clubs & losses
  const rows = await db
    .select({
      pm: sportsAiPostmortems,
      ev: sportsEvents,
    })
    .from(sportsAiPostmortems)
    .innerJoin(sportsEvents, eq(sportsAiPostmortems.eventId, sportsEvents.id))
    .orderBy(desc(sportsAiPostmortems.createdAt))
    .limit(40);

  if (rows.length === 0) return [];

  const scored = rows.map(({ pm, ev }) => {
    const hC = canonicalizeClubName(ev.homeTeam);
    const aC = canonicalizeClubName(ev.awayTeam);
    const clubHit = hC === homeCanon || aC === homeCanon || hC === awayCanon || aC === awayCanon;
    let rankScore = pm.pickResult === "lost" ? 3 : 1;
    if (clubHit) rankScore += 5;
    if (pm.leagueCode === params.leagueCode) rankScore += 2;

    const lessons = Array.isArray(pm.lessonsLearnedJson)
      ? (pm.lessonsLearnedJson as AiLearnedLesson[])
      : [];
    const first = lessons[0];

    return {
      rankScore,
      item: {
        postmortemId: pm.id,
        matchLabel: `${ev.homeShortName ?? hC} vs ${ev.awayShortName ?? aC}`,
        leagueCode: pm.leagueCode,
        pickResult: (pm.pickResult as "won" | "lost" | "void") ?? "lost",
        mistakeCategory: (pm.mistakeCategory as MistakeCategory) ?? "none",
        rule: first?.rule ?? pm.verdictSummary,
        ruleKa: first?.ruleKa ?? pm.verdictSummaryKa,
        verdictSummary: pm.verdictSummary,
        verdictSummaryKa: pm.verdictSummaryKa,
      } satisfies PastLessonMemoryItem,
    };
  });

  scored.sort((a, b) => b.rankScore - a.rankScore);
  return scored.slice(0, topK).map((x) => x.item);
}
