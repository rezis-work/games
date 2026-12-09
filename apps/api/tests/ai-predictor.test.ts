import {
  createDbConnection,
  eq,
  runMigrations,
  sportsAiPostmortems,
  sportsAiPredictions,
  sportsBetLegs,
  sportsBets,
  sportsEvents,
  sportsNewsArticles,
} from "@casino/db";
import type { FastifyInstance } from "fastify";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildApp } from "../src/app.js";
import {
  calibratePredictionOutput,
  computeQualificationZone,
  computeTeamFatigueProfile,
  computeValueEdgePct,
  normalizeThreeWayProbs,
} from "../src/sports/ai/graph.js";
import {
  classifyNewsCategory,
  extractPremierLeagueTeams,
  hashUrl,
  parseRssFeed,
} from "../src/sports/ai/news.js";
import { evaluateFinishedPredictions } from "../src/sports/ai/queue.js";
import { computeThreeWayBrierScore } from "../src/sports/ai/selfImprove.js";
import { buildCalibratedFallbackOdds, enrichEventOdds } from "../src/sports/engine.js";

const DB_URL =
  process.env.DATABASE_URL ?? "postgresql://casino:casino_dev_password@localhost:5439/neon_vault";

describe("Premier League AI Predictor — News Parsing, Tagging & Calibration", () => {
  it("parses RSS feeds, extracts PL clubs & classifies injury vs preview vs form", () => {
    const sampleRss = `<?xml version="1.0" encoding="UTF-8"?>
      <rss version="2.0"><channel>
        <item>
          <title><![CDATA[Arsenal blow as Bukayo Saka ruled out with hamstring injury before Liverpool clash]]></title>
          <link>https://example.com/arsenal-saka-injury</link>
          <description><![CDATA[Mikel Arteta confirmed the Gunners winger faces three weeks sidelined ahead of Anfield trip.]]></description>
          <pubDate>Tue, 08 Dec 2026 10:00:00 GMT</pubDate>
        </item>
        <item>
          <title>Man City vs Chelsea preview: predicted XI and key tactical battles</title>
          <link>https://example.com/city-chelsea-preview</link>
          <description>Guardiola faces Maresca in a blockbuster Premier League matchday showdown.</description>
          <pubDate>Tue, 08 Dec 2026 11:00:00 GMT</pubDate>
        </item>
      </channel></rss>`;

    const items = parseRssFeed(sampleRss, "BBC Sport", 10);
    expect(items).toHaveLength(2);
    expect(items[0]!.source).toBe("BBC Sport");
    expect(items[0]!.title).toContain("Bukayo Saka");

    const teams0 = extractPremierLeagueTeams(`${items[0]!.title} ${items[0]!.summary}`);
    expect(teams0).toContain("Arsenal");
    expect(teams0).toContain("Liverpool");
    expect(classifyNewsCategory(items[0]!.title, items[0]!.summary)).toBe("injury");

    const teams1 = extractPremierLeagueTeams(`${items[1]!.title} ${items[1]!.summary}`);
    expect(teams1).toContain("Manchester City");
    expect(teams1).toContain("Chelsea");
    expect(classifyNewsCategory(items[1]!.title, items[1]!.summary)).toBe("preview");
  });

  it("normalizes 1-X-2 probabilities strictly to 100 and computes accurate value edge", () => {
    const p1 = normalizeThreeWayProbs(55, 25, 30);
    expect(p1.home + p1.draw + p1.away).toBe(100);

    const p2 = normalizeThreeWayProbs(95, 2, 1);
    expect(p2.home + p2.draw + p2.away).toBe(100);
    expect(p2.away).toBeGreaterThanOrEqual(5);

    // 55% AI probability at 2.00 decimal odds (50% implied) = +5.0% edge
    expect(computeValueEdgePct(55, 2.0)).toBe(5);
    expect(computeValueEdgePct(40, 2.0)).toBe(-10);
  });

  it("falls back safely to valid bettable H2H market when LLM emits mismatched market/selection", () => {
    const odds = enrichEventOdds(buildCalibratedFallbackOdds("PL:Arsenal:Chelsea:unit-test"));
    const fakeEvent = {
      id: "00000000-0000-0000-0000-000000000001",
      footballDataId: null,
      oddsApiId: null,
      espnEventId: null,
      espnLeagueSlug: "eng.1",
      leagueCode: "PL",
      leagueName: "Premier League",
      leagueEmblem: null,
      oddsSportKey: null,
      homeTeam: "Arsenal FC",
      awayTeam: "Chelsea FC",
      homeShortName: "Arsenal",
      awayShortName: "Chelsea",
      homeCrest: null,
      awayCrest: null,
      commenceTime: new Date(Date.now() + 86_400_000),
      status: "upcoming",
      liveClock: null,
      homeScore: null,
      awayScore: null,
      halfTimeHome: null,
      halfTimeAway: null,
      oddsJson: odds,
      oddsUpdatedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const calibrated = calibratePredictionOutput({
      event: fakeEvent,
      odds,
      tactical: {
        homeFormRating: 82,
        awayFormRating: 71,
        homeAttackRating: 84,
        awayAttackRating: 75,
        homeDefenseRating: 80,
        awayDefenseRating: 70,
        homeExpectedGoals: 1.9,
        awayExpectedGoals: 1.1,
        homeInjurySeverity: "low",
        awayInjurySeverity: "moderate",
        formSummary: "Arsenal unbeaten in last five at home.",
        injuryImpactSummary: "Chelsea missing a starting midfielder.",
        fatigueImpactSummary: "Both clubs arrive with 4 days rest.",
        stakesSummary: "Top 4 Premier League qualification battle.",
        tacticalBreakdown: "Arsenal press high against Chelsea buildup.",
        injuries: [],
        homeStrengths: ["Home pressing intensity", "Set-piece conversion"],
        awayStrengths: ["Counter-attacking pace", "Midfield ball retention"],
      },
      verdict: {
        headline: "Arsenal edge Chelsea 2-1 at the Emirates",
        executiveSummary: "Home control and superior xG point to an Arsenal win.",
        homeWinProb: 54,
        drawProb: 24,
        awayWinProb: 22,
        predictedHomeGoals: 2,
        predictedAwayGoals: 1,
        confidence: 74,
        riskLevel: "low",
        // Deliberately mismatched market + selection to verify guardrail fallback
        bestPickMarket: "btts",
        bestPickSelection: "home",
        bestPickProbability: 54,
        bestPickReasoning: "Invalid pair test",
        secondaryPicks: [
          {
            market: "totals",
            selection: "over_2.5",
            probability: 61,
            reasoning: "Combined 3.0 xG projection.",
          },
          {
            market: "btts",
            selection: "yes",
            probability: 58,
            reasoning: "Both attacks look sharp.",
          },
        ],
        keyFactors: [
          {
            title: "Emirates Home Form",
            detail: "Strong xG differential at home.",
            favors: "home",
            weight: "high",
          },
          {
            title: "Transition Speed",
            detail: "Chelsea remain dangerous on breaks.",
            favors: "away",
            weight: "medium",
          },
          {
            title: "Set Pieces",
            detail: "Arsenal lead league in corner xG.",
            favors: "home",
            weight: "high",
          },
        ],
        riskWarnings: ["London derby volatility can compress margins."],
      },
      details: null,
      h2hSummary: "Arsenal 2-1 Chelsea",
      ragCitations: [],
      retrievalMode: "postgres_fallback",
      latencyMs: 1200,
      langsmithProject: null,
    });

    expect(calibrated.homeWinProb + calibrated.drawProb + calibrated.awayWinProb).toBe(100);
    expect(calibrated.recommendedMarket).toBe("h2h");
    expect(calibrated.recommendedSelection).toBe("home");
    expect(calibrated.recommendedOdds).toBe(odds.h2h.home);
    expect(calibrated.predictedOutcome).toBe("home");
    expect(calibrated.analysis.secondaryPicks).toHaveLength(2);
  });

  it("computes Champions League fatigue profile (rest days, 14d congestion, away travel) and UCL qualification zones", () => {
    const kickoff = new Date("2026-12-09T20:00:00Z");
    const tiredProfile = computeTeamFatigueProfile({
      teamName: "Real Madrid CF",
      isAwayTonight: true,
      leagueCode: "CL",
      kickoffTime: kickoff,
      standingsRank: 2,
      espnRecent: [
        {
          id: "m1",
          date: "2026-12-07T18:00:00Z", // 2.1 days rest!
          opponentName: "Valencia",
          opponentLogo: null,
          score: "2-1",
          result: "W",
          isHome: false,
          competition: "La Liga",
        },
        {
          id: "m2",
          date: "2026-12-03T20:00:00Z",
          opponentName: "Liverpool",
          opponentLogo: null,
          score: "1-1",
          result: "D",
          isHome: false,
          competition: "Champions League",
        },
        {
          id: "m3",
          date: "2026-11-30T17:00:00Z",
          opponentName: "Sevilla",
          opponentLogo: null,
          score: "3-0",
          result: "W",
          isHome: true,
          competition: "La Liga",
        },
        {
          id: "m4",
          date: "2026-11-26T20:00:00Z",
          opponentName: "AC Milan",
          opponentLogo: null,
          score: "2-0",
          result: "W",
          isHome: true,
          competition: "Champions League",
        },
      ],
      dbRecentRows: [],
    });

    expect(tiredProfile.restDays).toBeCloseTo(2.1, 1);
    expect(tiredProfile.matchesLast14d).toBe(4);
    expect(tiredProfile.awayTripsLast3).toBe(2);
    expect(tiredProfile.fatigueLevel).toBe("red_zone");
    expect(tiredProfile.rotationRisk).toBe("high");
    expect(tiredProfile.qualificationZone).toContain("Top 8");
    expect(tiredProfile.qualificationZoneKa).toContain("ტოპ 8");

    expect(computeQualificationZone("CL", 14).en).toContain("Play-off");
    expect(computeQualificationZone("CL", 28).en).toContain("Elimination");
  });

  it("computes accurate three-way Brier calibration scores", () => {
    expect(computeThreeWayBrierScore(100, 0, 0, "home")).toBe(0);
    expect(computeThreeWayBrierScore(100, 0, 0, "away")).toBe(2);
    expect(computeThreeWayBrierScore(60, 25, 15, "home")).toBeCloseTo(0.245, 3);
    expect(computeThreeWayBrierScore(34, 33, 33, "draw")).toBeCloseTo(0.673, 2);
  });
});

describe("Premier League AI Predictor — Background Queue & API Integration", () => {
  let conn: ReturnType<typeof createDbConnection>;
  let app: FastifyInstance;
  let plEventId = "";
  let laLigaEventId = "";
  let seededNewsId = "";

  beforeAll(async () => {
    conn = createDbConnection(DB_URL);
    await runMigrations(conn.db);

    app = await buildApp({
      db: conn.db,
      sportsSyncEnabled: false,
      aiPredictorConfig: {
        // Offline deterministic LangGraph mode for fast CI-safe integration tests
        openaiApiKey: undefined,
        model: "gpt-6-luna",
        embeddingModel: "text-embedding-3-small",
        qdrantUrl: "http://127.0.0.1:19999",
        qdrantCollection: "test_pl_intel",
        langsmithTracing: false,
        langsmithProject: "test-pl-predictor",
      },
    });

    const [plEv] = await conn.db
      .insert(sportsEvents)
      .values({
        leagueCode: "PL",
        leagueName: "Premier League",
        homeTeam: "Arsenal FC",
        awayTeam: "Manchester United FC",
        homeShortName: "Arsenal",
        awayShortName: "Man United",
        commenceTime: new Date(Date.now() + 48 * 60 * 60 * 1000),
        status: "upcoming",
        oddsJson: buildCalibratedFallbackOdds("PL:Arsenal:ManUtd:test-ai"),
      })
      .returning();
    plEventId = plEv!.id;

    const [pdEv] = await conn.db
      .insert(sportsEvents)
      .values({
        leagueCode: "PD",
        leagueName: "La Liga",
        homeTeam: "Real Madrid CF",
        awayTeam: "FC Barcelona",
        homeShortName: "Real Madrid",
        awayShortName: "Barcelona",
        commenceTime: new Date(Date.now() + 48 * 60 * 60 * 1000),
        status: "upcoming",
        oddsJson: buildCalibratedFallbackOdds("PD:Real:Barca:test-ai"),
      })
      .returning();
    laLigaEventId = pdEv!.id;

    const testUrl = `https://example.com/pl-test-news-${Date.now()}`;
    const [newsRow] = await conn.db
      .insert(sportsNewsArticles)
      .values({
        urlHash: hashUrl(testUrl),
        source: "BBC Sport",
        leagueCode: "PL",
        title: "Arsenal midfield boost ahead of Manchester United clash",
        summary:
          "Declan Rice returns to full training as Arsenal prepare for Premier League clash.",
        content:
          "Declan Rice returns to full training for Arsenal ahead of Manchester United visit.",
        url: testUrl,
        category: "injury",
        teamsJson: ["Arsenal", "Manchester United"],
        publishedAt: new Date(),
      })
      .returning();
    seededNewsId = newsRow!.id;
  }, 20_000);

  afterAll(async () => {
    if (plEventId) {
      await conn.db.delete(sportsAiPostmortems).where(eq(sportsAiPostmortems.eventId, plEventId));
      await conn.db.delete(sportsAiPredictions).where(eq(sportsAiPredictions.eventId, plEventId));
      await conn.db.delete(sportsEvents).where(eq(sportsEvents.id, plEventId));
    }
    if (laLigaEventId) {
      await conn.db.delete(sportsEvents).where(eq(sportsEvents.id, laLigaEventId));
    }
    if (seededNewsId) {
      await conn.db.delete(sportsNewsArticles).where(eq(sportsNewsArticles.id, seededNewsId));
    }
    await app.close();
    await conn.close();
  });

  it("rejects non-Premier League matches with 400", async () => {
    const res = await app.inject({
      method: "POST",
      url: "/api/sports/football/predictions/generate",
      payload: { eventId: laLigaEventId },
    });
    expect(res.statusCode).toBe(400);
    expect(res.json().error).toMatch(/Premier League/i);
  });

  it("queues a background PL prediction (202), completes LangGraph job, posts to predictions table, and grades when finished", async () => {
    const genRes = await app.inject({
      method: "POST",
      url: "/api/sports/football/predictions/generate",
      payload: { eventId: plEventId },
    });
    expect(genRes.statusCode).toBe(202);
    const queued = genRes.json().prediction;
    expect(queued.eventId).toBe(plEventId);
    expect(["queued", "processing", "completed"]).toContain(queued.status);

    // Poll until background job completes (takes <2s in deterministic mode)
    let finalPred = queued;
    for (let i = 0; i < 40; i++) {
      const checkRes = await app.inject({
        method: "GET",
        url: `/api/sports/football/predictions/${plEventId}`,
      });
      expect(checkRes.statusCode).toBe(200);
      finalPred = checkRes.json().prediction;
      if (finalPred?.status === "completed" || finalPred?.status === "failed") {
        break;
      }
      await new Promise((r) => setTimeout(r, 250));
    }

    expect(finalPred.status).toBe("completed");
    expect(finalPred.progress).toBe(100);
    expect(finalPred.homeWinProb + finalPred.drawProb + finalPred.awayWinProb).toBe(100);
    expect(finalPred.recommendedMarket).toBeTruthy();
    expect(finalPred.recommendedOdds).toBeGreaterThan(1);
    expect(finalPred.analysis.ragDocsUsed).toBeGreaterThan(0);
    expect(finalPred.headlineKa).toMatch(/[\u10A0-\u10FF]/);
    expect(finalPred.recommendedLabelKa).toMatch(/[\u10A0-\u10FF]/);
    expect(finalPred.analysis.ka.executiveSummary).toMatch(/[\u10A0-\u10FF]/);
    expect(finalPred.analysis.ka.tacticalBreakdown).toMatch(/[\u10A0-\u10FF]/);

    // Predictions table endpoint returns the persisted prediction & summary KPIs
    const listRes = await app.inject({
      method: "GET",
      url: "/api/sports/football/predictions?status=completed&pageSize=20",
    });
    expect(listRes.statusCode).toBe(200);
    const listBody = listRes.json();
    expect(listBody.predictions.some((p: { eventId: string }) => p.eventId === plEventId)).toBe(
      true,
    );
    expect(listBody.summary.model).toBe("gpt-6-luna");

    // News feed endpoint exposes seeded PL injury article
    const newsRes = await app.inject({
      method: "GET",
      url: "/api/sports/football/news?category=injury",
    });
    expect(newsRes.statusCode).toBe(200);
    expect(newsRes.json().articles.length).toBeGreaterThan(0);

    // Mark event finished with exact predicted score and verify automatic accuracy grading
    await conn.db
      .update(sportsEvents)
      .set({
        status: "finished",
        homeScore: finalPred.predictedHomeGoals,
        awayScore: finalPred.predictedAwayGoals,
      })
      .where(eq(sportsEvents.id, plEventId));

    const graded = await evaluateFinishedPredictions(conn.db);
    expect(graded).toBeGreaterThanOrEqual(1);

    const gradedRes = await app.inject({
      method: "GET",
      url: `/api/sports/football/predictions/${plEventId}`,
    });
    const gradedPred = gradedRes.json().prediction;
    expect(gradedPred.outcomeCorrect).toBe(true);
    expect(gradedPred.exactScoreCorrect).toBe(true);
  }, 20_000);

  it("supports UEFA Champions League (CL) predictions with fatigue profiles, standings stakes & league filter", async () => {
    const [clEv] = await conn.db
      .insert(sportsEvents)
      .values({
        leagueCode: "CL",
        leagueName: "UEFA Champions League",
        homeTeam: "Borussia Dortmund",
        awayTeam: "FC Internazionale Milano",
        homeShortName: "Dortmund",
        awayShortName: "Inter",
        commenceTime: new Date(Date.now() + 24 * 60 * 60 * 1000),
        status: "upcoming",
        oddsJson: buildCalibratedFallbackOdds("CL:Dortmund:Inter:test-ai"),
      })
      .returning();

    try {
      const genRes = await app.inject({
        method: "POST",
        url: "/api/sports/football/predictions/generate",
        payload: { eventId: clEv!.id },
      });
      expect(genRes.statusCode).toBe(202);

      let finalPred = genRes.json().prediction;
      for (let i = 0; i < 40; i++) {
        const checkRes = await app.inject({
          method: "GET",
          url: `/api/sports/football/predictions/${clEv!.id}`,
        });
        finalPred = checkRes.json().prediction;
        if (finalPred?.status === "completed" || finalPred?.status === "failed") break;
        await new Promise((r) => setTimeout(r, 250));
      }

      expect(finalPred.status).toBe("completed");
      expect(finalPred.leagueCode).toBe("CL");
      expect(finalPred.analysis.homeFatigue.fatigueScore).toBeGreaterThanOrEqual(10);
      expect(finalPred.analysis.awayFatigue.fatigueScore).toBeGreaterThanOrEqual(10);
      expect(finalPred.analysis.fatigueImpactSummary).toBeTruthy();
      expect(finalPred.analysis.stakesSummary).toBeTruthy();
      expect(finalPred.analysis.ka.fatigueImpactSummary).toMatch(/[\u10A0-\u10FF]/);
      expect(finalPred.analysis.ka.stakesSummary).toMatch(/[\u10A0-\u10FF]/);

      const clListRes = await app.inject({
        method: "GET",
        url: "/api/sports/football/predictions?league=CL&status=completed",
      });
      expect(clListRes.statusCode).toBe(200);
      const clList = clListRes.json().predictions;
      expect(clList.some((p: { eventId: string }) => p.eventId === clEv!.id)).toBe(true);
      expect(clList.every((p: { leagueCode: string }) => p.leagueCode === "CL")).toBe(true);
    } finally {
      await conn.db.delete(sportsAiPostmortems).where(eq(sportsAiPostmortems.eventId, clEv!.id));
      await conn.db.delete(sportsAiPredictions).where(eq(sportsAiPredictions.eventId, clEv!.id));
      await conn.db.delete(sportsEvents).where(eq(sportsEvents.id, clEv!.id));
    }
  }, 20_000);

  it("tracks user-followed AI bets, runs self-improvement post-mortem cron, updates playbook, and feeds lessons into next prediction", async () => {
    const [ev1] = await conn.db
      .insert(sportsEvents)
      .values({
        leagueCode: "PL",
        leagueName: "Premier League",
        homeTeam: "Liverpool FC",
        awayTeam: "Everton FC",
        homeShortName: "Liverpool",
        awayShortName: "Everton",
        commenceTime: new Date(Date.now() + 24 * 60 * 60 * 1000),
        status: "upcoming",
        oddsJson: buildCalibratedFallbackOdds("PL:Liverpool:Everton:self-improve-test"),
      })
      .returning();

    const [ev2] = await conn.db
      .insert(sportsEvents)
      .values({
        leagueCode: "PL",
        leagueName: "Premier League",
        homeTeam: "Liverpool FC",
        awayTeam: "Tottenham Hotspur FC",
        homeShortName: "Liverpool",
        awayShortName: "Tottenham",
        commenceTime: new Date(Date.now() + 72 * 60 * 60 * 1000),
        status: "upcoming",
        oddsJson: buildCalibratedFallbackOdds("PL:Liverpool:Spurs:self-improve-next"),
      })
      .returning();

    let createdBetId: string | null = null;

    try {
      // 1. Generate AI prediction for ev1
      const gen1 = await app.inject({
        method: "POST",
        url: "/api/sports/football/predictions/generate",
        payload: { eventId: ev1!.id },
      });
      expect(gen1.statusCode).toBe(202);

      let pred1 = gen1.json().prediction;
      for (let i = 0; i < 40; i++) {
        const chk = await app.inject({
          method: "GET",
          url: `/api/sports/football/predictions/${ev1!.id}`,
        });
        pred1 = chk.json().prediction;
        if (pred1?.status === "completed" || pred1?.status === "failed") break;
        await new Promise((r) => setTimeout(r, 250));
      }
      expect(pred1.status).toBe("completed");

      // 2. Authenticate as a guest and place a real bet following the AI suggestion
      const guestRes = await app.inject({ method: "POST", url: "/api/auth/guest", payload: {} });
      expect([200, 201]).toContain(guestRes.statusCode);
      const setCookie = guestRes.headers["set-cookie"];
      const cookieHeader = Array.isArray(setCookie)
        ? setCookie.map((c) => c.split(";")[0]).join("; ")
        : (setCookie?.split(";")[0] ?? "");

      const betRes = await app.inject({
        method: "POST",
        url: "/api/sports/football/bets",
        headers: { cookie: cookieHeader },
        payload: {
          stake: 500,
          legs: [
            {
              eventId: ev1!.id,
              market: pred1.recommendedMarket,
              selection: pred1.recommendedSelection,
              aiPredictionId: pred1.id,
            },
          ],
        },
      });
      expect([200, 201]).toContain(betRes.statusCode);
      createdBetId = betRes.json().bet.id as string;

      // Verify aiPredictionId persisted on sports_bet_legs
      const savedLegs = await conn.db
        .select()
        .from(sportsBetLegs)
        .where(eq(sportsBetLegs.betId, createdBetId));
      expect(savedLegs).toHaveLength(1);
      expect(savedLegs[0]!.aiPredictionId).toBe(pred1.id);

      // 3. Finish ev1 with an upset scoreline so the AI pick is evaluated as RED or GREEN
      const upsetHome = pred1.predictedOutcome === "away" ? 3 : 0;
      const upsetAway = pred1.predictedOutcome === "away" ? 0 : 2;
      await conn.db
        .update(sportsEvents)
        .set({ status: "finished", homeScore: upsetHome, awayScore: upsetAway })
        .where(eq(sportsEvents.id, ev1!.id));

      // 4. Trigger Self-Improvement Cron Audit via API
      const runRes = await app.inject({
        method: "POST",
        url: "/api/sports/football/predictions/learning/run",
        payload: {},
      });
      expect(runRes.statusCode).toBe(200);
      const runBody = runRes.json();
      expect(runBody.ok).toBe(true);
      expect(runBody.reviewedCount).toBeGreaterThanOrEqual(1);
      expect(runBody.playbookVersion).toBeGreaterThanOrEqual(1);

      // 5. Inspect GET /api/sports/football/predictions/learning
      const learnRes = await app.inject({
        method: "GET",
        url: "/api/sports/football/predictions/learning?league=PL",
      });
      expect(learnRes.statusCode).toBe(200);
      const learnBody = learnRes.json();
      expect(learnBody.playbook.matchesReviewed).toBeGreaterThanOrEqual(1);
      expect(learnBody.playbook.activeRules.length).toBeGreaterThan(0);
      expect(learnBody.userFollowedStats.totalLegs).toBeGreaterThanOrEqual(1);

      const ev1Pm = learnBody.postmortems.find((p: { eventId: string }) => p.eventId === ev1!.id);
      expect(ev1Pm).toBeTruthy();
      expect(ev1Pm.userBetsCount).toBeGreaterThanOrEqual(1);
      expect(ev1Pm.verdictSummaryKa).toMatch(/[\u10A0-\u10FF]/);
      expect(ev1Pm.lessonsLearned.length).toBeGreaterThan(0);

      // 6. Generate prediction for ev2 and verify Playbook & past lessons were injected!
      const gen2 = await app.inject({
        method: "POST",
        url: "/api/sports/football/predictions/generate",
        payload: { eventId: ev2!.id },
      });
      expect(gen2.statusCode).toBe(202);

      let pred2 = gen2.json().prediction;
      for (let i = 0; i < 40; i++) {
        const chk = await app.inject({
          method: "GET",
          url: `/api/sports/football/predictions/${ev2!.id}`,
        });
        pred2 = chk.json().prediction;
        if (pred2?.status === "completed" || pred2?.status === "failed") break;
        await new Promise((r) => setTimeout(r, 250));
      }
      expect(pred2.status).toBe("completed");
      expect(pred2.analysis.playbookVersion).toBeGreaterThanOrEqual(1);
      expect(pred2.analysis.lessonsAppliedCount).toBeGreaterThanOrEqual(1);
      expect(pred2.analysis.lessonsApplied.length).toBeGreaterThanOrEqual(1);
    } finally {
      if (createdBetId) {
        await conn.db.delete(sportsBetLegs).where(eq(sportsBetLegs.betId, createdBetId));
        await conn.db.delete(sportsBets).where(eq(sportsBets.id, createdBetId));
      }
      await conn.db.delete(sportsAiPostmortems).where(eq(sportsAiPostmortems.eventId, ev1!.id));
      await conn.db.delete(sportsAiPostmortems).where(eq(sportsAiPostmortems.eventId, ev2!.id));
      await conn.db.delete(sportsAiPredictions).where(eq(sportsAiPredictions.eventId, ev1!.id));
      await conn.db.delete(sportsAiPredictions).where(eq(sportsAiPredictions.eventId, ev2!.id));
      await conn.db.delete(sportsEvents).where(eq(sportsEvents.id, ev1!.id));
      await conn.db.delete(sportsEvents).where(eq(sportsEvents.id, ev2!.id));
    }
  }, 30_000);
});
