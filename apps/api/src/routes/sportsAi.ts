import {
  type CasinoDatabase,
  and,
  asc,
  desc,
  eq,
  inArray,
  isNotNull,
  sportsAiPlaybook,
  sportsAiPostmortems,
  sportsAiPredictions,
  sportsBetLegs,
  sportsBets,
  sportsEvents,
  sportsNewsArticles,
} from "@casino/db";
import type { FastifyInstance } from "fastify";
import { z } from "zod";
import { resolveAuthenticatedUser } from "../security.js";
import { canonicalizeClubName, syncFootballNews } from "../sports/ai/news.js";
import { getQdrantHealth, indexPendingNewsInQdrant } from "../sports/ai/qdrant.js";
import {
  type PredictionJobQueue,
  evaluateFinishedPredictions,
  toPredictionView,
} from "../sports/ai/queue.js";
import {
  type SelfImprovementCronWorker,
  toPlaybookView,
  toPostmortemView,
} from "../sports/ai/selfImprove.js";
import {
  AI_SUPPORTED_LEAGUES,
  type AiSupportedLeague,
  type NewsCategory,
  type SportsNewsArticleView,
} from "../sports/ai/types.js";
import { buildCalibratedFallbackOdds, enrichEventOdds } from "../sports/engine.js";

const generateOneSchema = z.object({
  eventId: z.string().uuid(),
  force: z.boolean().optional(),
});

const generateBatchSchema = z.object({
  league: z.enum(["ALL", "PL", "CL"]).optional(),
  force: z.boolean().optional(),
  limit: z.number().int().min(1).max(16).optional(),
});

function resolveTargetLeagues(rawLeague?: string): AiSupportedLeague[] {
  const upper = (rawLeague ?? "ALL").toUpperCase();
  if (upper === "PL") return ["PL"];
  if (upper === "CL") return ["CL"];
  return [...AI_SUPPORTED_LEAGUES];
}

export function registerSportsAiRoutes(
  app: FastifyInstance,
  db: CasinoDatabase,
  predictionQueue: PredictionJobQueue,
  selfImprovementWorker: SelfImprovementCronWorker,
): void {
  // PUBLIC: List PL + UCL AI Predictions table + unpredicted fixtures + accuracy KPIs
  app.get("/api/sports/football/predictions", async (request, reply) => {
    const q = request.query as {
      league?: string;
      status?: string;
      risk?: string;
      search?: string;
      page?: string;
      pageSize?: string;
    };

    await evaluateFinishedPredictions(db).catch(() => {});

    const targetLeagues = resolveTargetLeagues(q.league);
    const statusFilter = (q.status ?? "all").toLowerCase();
    const riskFilter = (q.risk ?? "all").toLowerCase();
    const searchFilter = (q.search ?? "").trim().toLowerCase();
    const pageSize = Math.max(1, Math.min(30, Number(q.pageSize) || 10));

    const [joinedRows, upcomingEvents, qdrantHealth] = await Promise.all([
      db
        .select({
          pred: sportsAiPredictions,
          event: sportsEvents,
        })
        .from(sportsAiPredictions)
        .innerJoin(sportsEvents, eq(sportsAiPredictions.eventId, sportsEvents.id))
        .where(inArray(sportsAiPredictions.leagueCode, targetLeagues))
        .orderBy(desc(sportsAiPredictions.updatedAt))
        .limit(200),
      db
        .select()
        .from(sportsEvents)
        .where(
          and(
            inArray(sportsEvents.leagueCode, targetLeagues),
            inArray(sportsEvents.status, ["upcoming", "live"]),
          ),
        )
        .orderBy(asc(sportsEvents.commenceTime))
        .limit(36),
      getQdrantHealth(predictionQueue.getConfig()),
    ]);

    const nowMs = Date.now();
    const allViews = joinedRows.map((r) => toPredictionView(r.pred, r.event, nowMs));

    // Summary metrics across selected league scope
    let completedCount = 0;
    let activeJobsCount = 0;
    let failedCount = 0;
    let confSum = 0;
    let positiveEdgeCount = 0;
    let evaluatedCount = 0;
    let outcomeHits = 0;
    let pickEvaluatedCount = 0;
    let pickHits = 0;
    let exactScoreHits = 0;

    for (const p of allViews) {
      if (p.status === "completed") {
        completedCount++;
        if (p.confidence !== null) confSum += p.confidence;
        if (p.valueEdgePct !== null && p.valueEdgePct > 0) positiveEdgeCount++;
        if (p.outcomeCorrect !== null) {
          evaluatedCount++;
          if (p.outcomeCorrect) outcomeHits++;
        }
        if (p.pickWon !== null) {
          pickEvaluatedCount++;
          if (p.pickWon) pickHits++;
        }
        if (p.exactScoreCorrect) exactScoreHits++;
      } else if (p.status === "queued" || p.status === "processing") {
        activeJobsCount++;
      } else if (p.status === "failed") {
        failedCount++;
      }
    }

    // Apply filters for paginated table
    let filtered = allViews;
    if (statusFilter === "completed") {
      filtered = filtered.filter((p) => p.status === "completed");
    } else if (statusFilter === "in_progress") {
      filtered = filtered.filter((p) => p.status === "queued" || p.status === "processing");
    } else if (statusFilter === "value") {
      filtered = filtered.filter(
        (p) => p.status === "completed" && p.valueEdgePct !== null && p.valueEdgePct > 0,
      );
    } else if (statusFilter === "failed") {
      filtered = filtered.filter((p) => p.status === "failed");
    }

    if (riskFilter === "low" || riskFilter === "medium" || riskFilter === "high") {
      filtered = filtered.filter((p) => p.riskLevel === riskFilter);
    }

    if (searchFilter) {
      filtered = filtered.filter(
        (p) =>
          p.homeTeam.toLowerCase().includes(searchFilter) ||
          p.awayTeam.toLowerCase().includes(searchFilter) ||
          p.leagueName.toLowerCase().includes(searchFilter) ||
          (p.headline?.toLowerCase().includes(searchFilter) ?? false) ||
          (p.headlineKa?.toLowerCase().includes(searchFilter) ?? false) ||
          (p.recommendedLabel?.toLowerCase().includes(searchFilter) ?? false) ||
          (p.recommendedLabelKa?.toLowerCase().includes(searchFilter) ?? false),
      );
    }

    const totalItems = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const page = Math.max(1, Math.min(totalPages, Number(q.page) || 1));
    const predictions = filtered.slice((page - 1) * pageSize, page * pageSize);

    // Unpredicted PL & UCL fixtures ready to queue
    const predictedEventIds = new Set(allViews.map((p) => p.eventId));
    const candidateEvents =
      upcomingEvents.length > 0
        ? upcomingEvents
        : await db
            .select()
            .from(sportsEvents)
            .where(inArray(sportsEvents.leagueCode, targetLeagues))
            .orderBy(desc(sportsEvents.commenceTime))
            .limit(18);

    const unpredictedFixtures = candidateEvents
      .filter((ev) => !predictedEventIds.has(ev.id))
      .slice(0, 18)
      .map((ev) => {
        const rawOdds =
          (ev.oddsJson as Parameters<typeof enrichEventOdds>[0] | null) ??
          buildCalibratedFallbackOdds(`${ev.leagueCode}:${ev.homeTeam}:${ev.awayTeam}:${ev.id}`);
        return {
          id: ev.id,
          leagueCode: ev.leagueCode,
          leagueName: ev.leagueName,
          homeTeam: ev.homeTeam,
          awayTeam: ev.awayTeam,
          homeShortName: ev.homeShortName ?? canonicalizeClubName(ev.homeTeam),
          awayShortName: ev.awayShortName ?? canonicalizeClubName(ev.awayTeam),
          homeCrest: ev.homeCrest,
          awayCrest: ev.awayCrest,
          commenceTime: ev.commenceTime.toISOString(),
          status: ev.status,
          homeScore: ev.homeScore,
          awayScore: ev.awayScore,
          odds: enrichEventOdds(rawOdds),
          canBet: ev.status === "upcoming" && ev.commenceTime.getTime() > nowMs,
        };
      });

    const cfg = predictionQueue.getConfig();
    return reply.send({
      predictions,
      unpredictedFixtures,
      pagination: { page, pageSize, totalItems, totalPages },
      summary: {
        totalPredictions: allViews.length,
        completedCount,
        activeJobsCount,
        failedCount,
        avgConfidence: completedCount > 0 ? Math.round(confSum / completedCount) : 0,
        positiveEdgeCount,
        evaluatedCount,
        outcomeHitRate:
          evaluatedCount > 0 ? Math.round((outcomeHits / evaluatedCount) * 100) : null,
        pickHitRate:
          pickEvaluatedCount > 0 ? Math.round((pickHits / pickEvaluatedCount) * 100) : null,
        exactScoreHits,
        model: cfg.model,
        supportedLeagues: AI_SUPPORTED_LEAGUES,
        qdrant: qdrantHealth,
        langsmithEnabled: Boolean(cfg.langsmithTracing && cfg.langsmithApiKey),
      },
    });
  });

  // PUBLIC: Self-Improvement Playbook, Post-Mortem Audit Log & User-Followed AI Bets stats
  // Registered BEFORE /:eventId so "learning" is never matched as a UUID param.
  app.get("/api/sports/football/predictions/learning", async (request, reply) => {
    const q = request.query as {
      league?: string;
      result?: string;
      mistake?: string;
      page?: string;
      pageSize?: string;
    };

    const upperLeague = (q.league ?? "ALL").toUpperCase();
    const targetLeagues = resolveTargetLeagues(upperLeague);
    const playbookKey = upperLeague === "PL" ? "PL" : upperLeague === "CL" ? "CL" : "global";
    const resultFilter = (q.result ?? "all").toLowerCase();
    const mistakeFilter = (q.mistake ?? "all").toLowerCase();
    const pageSize = Math.max(1, Math.min(30, Number(q.pageSize) || 10));

    const [playbookRows, pmRows, followedLegRows, pendingReviews, cronBaseStatus] =
      await Promise.all([
        db.select().from(sportsAiPlaybook).where(eq(sportsAiPlaybook.key, playbookKey)).limit(1),
        db
          .select({
            pm: sportsAiPostmortems,
            event: sportsEvents,
          })
          .from(sportsAiPostmortems)
          .innerJoin(sportsEvents, eq(sportsAiPostmortems.eventId, sportsEvents.id))
          .where(inArray(sportsEvents.leagueCode, targetLeagues))
          .orderBy(desc(sportsAiPostmortems.createdAt))
          .limit(200),
        db
          .select({
            legStatus: sportsBetLegs.status,
            betId: sportsBetLegs.betId,
            betStatus: sportsBets.status,
            betStake: sportsBets.stake,
            betPayout: sportsBets.payout,
          })
          .from(sportsBetLegs)
          .innerJoin(sportsBets, eq(sportsBetLegs.betId, sportsBets.id))
          .innerJoin(sportsEvents, eq(sportsBetLegs.eventId, sportsEvents.id))
          .where(
            and(
              isNotNull(sportsBetLegs.aiPredictionId),
              inArray(sportsEvents.leagueCode, targetLeagues),
            ),
          ),
        selfImprovementWorker.countPendingReviews(),
        selfImprovementWorker.getStatusAsync(),
      ]);

    let totalLegs = 0;
    let wonLegs = 0;
    let lostLegs = 0;
    let pendingLegs = 0;
    let voidLegs = 0;
    const seenBetIds = new Set<string>();
    let totalStaked = 0;
    let totalPayout = 0;

    for (const row of followedLegRows) {
      totalLegs++;
      if (row.legStatus === "won") wonLegs++;
      else if (row.legStatus === "lost") lostLegs++;
      else if (row.legStatus === "void") voidLegs++;
      else pendingLegs++;

      if (!seenBetIds.has(row.betId)) {
        seenBetIds.add(row.betId);
        totalStaked += row.betStake;
        if (row.betStatus === "won" || row.betStatus === "void") {
          totalPayout += row.betPayout;
        }
      }
    }

    const settledLegs = wonLegs + lostLegs;
    const allPostmortems = pmRows.map((r) => toPostmortemView(r.pm, r.event));

    let filtered = allPostmortems;
    if (resultFilter === "won" || resultFilter === "lost") {
      filtered = filtered.filter((pm) => pm.pickResult === resultFilter);
    }
    if (mistakeFilter && mistakeFilter !== "all") {
      filtered = filtered.filter((pm) => pm.mistakeCategory === mistakeFilter);
    }

    const totalItems = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const page = Math.max(1, Math.min(totalPages, Number(q.page) || 1));
    const postmortems = filtered.slice((page - 1) * pageSize, page * pageSize);

    return reply.send({
      playbook: toPlaybookView(playbookRows[0] ?? null, playbookKey),
      userFollowedStats: {
        totalLegs,
        totalTickets: seenBetIds.size,
        settledLegs,
        pendingLegs,
        wonLegs,
        lostLegs,
        voidLegs,
        hitRate: settledLegs > 0 ? Math.round((wonLegs / settledLegs) * 100) : null,
        totalStaked,
        totalPayout,
        netProfit: totalPayout - totalStaked,
      },
      postmortems,
      pagination: { page, pageSize, totalItems, totalPages },
      cronStatus: {
        ...cronBaseStatus,
        pendingReviews,
      },
    });
  });

  // Trigger manual Self-Improvement Post-Mortem Cron Audit right now
  app.post("/api/sports/football/predictions/learning/run", async (request, reply) => {
    const body =
      (request.body as { async?: boolean; maxMatches?: number; force?: boolean } | null) ?? {};
    const maxMatches = Math.max(1, Math.min(16, Number(body.maxMatches) || 12));
    const force = Boolean(body.force);

    if (body.async) {
      const pendingReviews = await selfImprovementWorker.countPendingReviews();
      const trig = selfImprovementWorker.triggerBackgroundCycle({ maxMatches, force });
      return reply.code(202).send({
        ok: true,
        async: true,
        started: trig.started,
        skippedAlreadyRunning: trig.skippedAlreadyRunning,
        pendingReviews,
        reviewedCount: 0,
        playbookVersion: 0,
      });
    }

    await evaluateFinishedPredictions(db).catch(() => {});
    const res = await selfImprovementWorker.runCycle({ maxMatches, force });
    return reply.send({
      ok: true,
      async: false,
      started: !res.skippedAlreadyRunning,
      ...res,
    });
  });

  // PUBLIC: Fetch single event prediction & live background job status
  app.get("/api/sports/football/predictions/:eventId", async (request, reply) => {
    const { eventId } = request.params as { eventId: string };
    if (!z.string().uuid().safeParse(eventId).success) {
      return reply.code(400).send({ error: "Invalid event ID" });
    }

    const rows = await db
      .select({ pred: sportsAiPredictions, event: sportsEvents })
      .from(sportsAiPredictions)
      .innerJoin(sportsEvents, eq(sportsAiPredictions.eventId, sportsEvents.id))
      .where(eq(sportsAiPredictions.eventId, eventId))
      .limit(1);

    if (rows.length === 0) {
      return reply.send({ prediction: null });
    }

    return reply.send({ prediction: toPredictionView(rows[0]!.pred, rows[0]!.event) });
  });

  // Queue background LangGraph AI prediction for a single PL or UCL fixture
  app.post("/api/sports/football/predictions/generate", async (request, reply) => {
    const parsed = generateOneSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply
        .code(400)
        .send({ error: "Valid Premier League or Champions League eventId is required" });
    }

    const me = await resolveAuthenticatedUser(db, request).catch(() => null);
    try {
      const result = await predictionQueue.enqueueEvent(parsed.data.eventId, {
        requestedByUserId: me?.id ?? null,
        force: parsed.data.force ?? false,
      });
      return reply.code(result.reusedFresh ? 200 : 202).send({
        prediction: result.view,
        alreadyRunning: result.alreadyRunning,
        reusedFresh: result.reusedFresh,
      });
    } catch (err) {
      const code = (err as { statusCode?: number }).statusCode ?? 400;
      return reply
        .code(code)
        .send({ error: err instanceof Error ? err.message : "Could not queue AI prediction" });
    }
  });

  // Queue background LangGraph AI predictions for upcoming PL and/or UCL fixtures
  app.post("/api/sports/football/predictions/generate-all", async (request, reply) => {
    const parsed = generateBatchSchema.safeParse(request.body ?? {});
    const body = parsed.success ? parsed.data : {};
    const me = await resolveAuthenticatedUser(db, request).catch(() => null);

    const res = await predictionQueue.enqueueUpcomingSupportedMatches({
      league: body.league ?? "ALL",
      requestedByUserId: me?.id ?? null,
      force: body.force ?? false,
      limit: body.limit ?? 8,
    });

    return reply.code(202).send(res);
  });

  // PUBLIC: Premier League & Champions League News & Injury Radar feed + Qdrant RAG stats
  app.get("/api/sports/football/news", async (request, reply) => {
    const q = request.query as {
      league?: string;
      category?: string;
      team?: string;
      search?: string;
      page?: string;
      pageSize?: string;
    };

    const targetLeagues = resolveTargetLeagues(q.league);

    let rows = await db
      .select()
      .from(sportsNewsArticles)
      .where(inArray(sportsNewsArticles.leagueCode, targetLeagues))
      .orderBy(desc(sportsNewsArticles.publishedAt))
      .limit(200);

    // If requested league has no articles yet, sync live PL + UCL news automatically
    if (rows.length === 0) {
      await syncFootballNews(db, { force: true, logger: app.log }).catch(() => {});
      void indexPendingNewsInQdrant(db, predictionQueue.getConfig(), {
        batchLimit: 50,
        logger: app.log,
      });
      rows = await db
        .select()
        .from(sportsNewsArticles)
        .where(inArray(sportsNewsArticles.leagueCode, targetLeagues))
        .orderBy(desc(sportsNewsArticles.publishedAt))
        .limit(200);
    }

    const qdrantHealth = await getQdrantHealth(predictionQueue.getConfig());
    const totalArticles = rows.length;
    const indexedInQdrant = rows.filter((r) => r.qdrantIndexedAt !== null).length;
    const injuryCount = rows.filter((r) => r.category === "injury").length;
    const sources = Array.from(new Set(rows.map((r) => r.source))).sort();

    const categoryFilter = (q.category ?? "all").toLowerCase();
    const teamFilter = (q.team ?? "").trim().toLowerCase();
    const searchFilter = (q.search ?? "").trim().toLowerCase();
    const pageSize = Math.max(1, Math.min(40, Number(q.pageSize) || 12));

    let filtered = rows;
    if (
      categoryFilter === "injury" ||
      categoryFilter === "form" ||
      categoryFilter === "tactics" ||
      categoryFilter === "preview" ||
      categoryFilter === "transfer" ||
      categoryFilter === "general"
    ) {
      filtered = filtered.filter((r) => r.category === categoryFilter);
    }
    if (teamFilter) {
      filtered = filtered.filter((r) => {
        const teams = Array.isArray(r.teamsJson) ? r.teamsJson : [];
        return (
          teams.some((t) => t.toLowerCase().includes(teamFilter)) ||
          r.title.toLowerCase().includes(teamFilter)
        );
      });
    }
    if (searchFilter) {
      filtered = filtered.filter(
        (r) =>
          r.title.toLowerCase().includes(searchFilter) ||
          r.summary.toLowerCase().includes(searchFilter) ||
          r.source.toLowerCase().includes(searchFilter),
      );
    }

    const totalItems = filtered.length;
    const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
    const page = Math.max(1, Math.min(totalPages, Number(q.page) || 1));

    const articles: SportsNewsArticleView[] = filtered
      .slice((page - 1) * pageSize, page * pageSize)
      .map((r) => ({
        id: r.id,
        source: r.source,
        leagueCode: r.leagueCode,
        title: r.title,
        summary: r.summary,
        url: r.url,
        imageUrl: r.imageUrl ?? null,
        category: (r.category as NewsCategory) ?? "general",
        teams: Array.isArray(r.teamsJson) ? r.teamsJson : [],
        publishedAt: r.publishedAt.toISOString(),
        qdrantIndexed: r.qdrantIndexedAt !== null,
      }));

    return reply.send({
      articles,
      pagination: { page, pageSize, totalItems, totalPages },
      stats: {
        totalArticles,
        indexedInQdrant,
        injuryCount,
        sources,
        qdrant: qdrantHealth,
      },
    });
  });

  // Trigger manual Premier League + Champions League news & Qdrant vector RAG indexing refresh
  app.post("/api/sports/football/news/sync", async (_request, reply) => {
    const syncRes = await syncFootballNews(db, { force: true, logger: app.log });
    const qdrantRes = await indexPendingNewsInQdrant(db, predictionQueue.getConfig(), {
      batchLimit: 80,
      logger: app.log,
    });
    const qdrant = await getQdrantHealth(predictionQueue.getConfig());

    return reply.send({
      ok: true,
      ...syncRes,
      ...qdrantRes,
      qdrant,
    });
  });
}
