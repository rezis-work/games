import {
  type CasinoDatabase,
  type SportsAiPredictionRow,
  type SportsEventRow,
  and,
  asc,
  desc,
  eq,
  inArray,
  isNull,
  sportsAiPredictions,
  sportsEvents,
} from "@casino/db";
import type { FastifyBaseLogger } from "fastify";
import type { LiveBetHub } from "../../ws.js";
import { type FootballMarket, type FootballSelection, evaluateLegOutcome } from "../engine.js";
import { formatPickLabelKa, runPremierLeaguePredictionGraph } from "./graph.js";
import {
  AI_SUPPORTED_LEAGUES,
  type AiPredictorConfig,
  type AiSupportedLeague,
  type PredictionAnalysisDossier,
  type PredictionStage,
  type PredictionStatus,
  type SportsAiPredictionView,
  isAiSupportedLeague,
} from "./types.js";

const FRESH_PREDICTION_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours before auto-stale
const MAX_CONCURRENCY = 2;
const JOB_TIMEOUT_MS = 120_000; // 2 minute hard deadline per attempt
const STALE_JOB_MS = 120_000; // auto-recover jobs with no heartbeat for > 2 minutes
const FORCE_RETRY_COOLDOWN_MS = 20_000; // allow manual force-retry if running > 20s
const WATCHDOG_INTERVAL_MS = 30_000;
const MAX_AUTO_RETRIES = 2;

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`${label} timed out after ${Math.round(ms / 1000)}s`));
    }, ms);
    timer.unref();
    promise.then(
      (val) => {
        clearTimeout(timer);
        resolve(val);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export function toPredictionView(
  pred: SportsAiPredictionRow,
  ev: SportsEventRow,
  nowMs = Date.now(),
): SportsAiPredictionView {
  const analysis = (pred.analysisJson as PredictionAnalysisDossier | null) ?? null;
  const homeShort = ev.homeShortName ?? ev.homeTeam;
  const awayShort = ev.awayShortName ?? ev.awayTeam;
  const recommendedMarket = (pred.recommendedMarket as FootballMarket | null) ?? null;
  const recommendedSelection = (pred.recommendedSelection as FootballSelection | null) ?? null;
  const recommendedLabelKa =
    analysis?.ka?.recommendedLabel ??
    (recommendedMarket && recommendedSelection
      ? formatPickLabelKa(recommendedMarket, recommendedSelection, homeShort, awayShort)
      : null);

  return {
    id: pred.id,
    eventId: pred.eventId,
    leagueCode: ev.leagueCode,
    leagueName: ev.leagueName,
    homeTeam: ev.homeTeam,
    awayTeam: ev.awayTeam,
    homeShortName: homeShort,
    awayShortName: awayShort,
    homeCrest: ev.homeCrest,
    awayCrest: ev.awayCrest,
    commenceTime: ev.commenceTime.toISOString(),
    eventStatus: ev.status,
    homeScore: ev.homeScore,
    awayScore: ev.awayScore,
    canBet: ev.status === "upcoming" && ev.commenceTime.getTime() > nowMs,
    status: (pred.status as PredictionStatus) ?? "queued",
    stage: (pred.stage as PredictionStage) ?? "queued",
    progress: pred.progress,
    model: pred.model,
    recommendedMarket,
    recommendedSelection,
    recommendedLabel: pred.recommendedLabel ?? null,
    recommendedLabelKa,
    recommendedOdds: pred.recommendedOdds ?? null,
    predictedOutcome: (pred.predictedOutcome as "home" | "draw" | "away" | null) ?? null,
    predictedHomeGoals: pred.predictedHomeGoals ?? null,
    predictedAwayGoals: pred.predictedAwayGoals ?? null,
    homeWinProb: pred.homeWinProb ?? null,
    drawProb: pred.drawProb ?? null,
    awayWinProb: pred.awayWinProb ?? null,
    confidence: pred.confidence ?? null,
    valueEdgePct: pred.valueEdgePct ?? null,
    riskLevel: (pred.riskLevel as "low" | "medium" | "high" | null) ?? null,
    headline: pred.headline ?? null,
    headlineKa: analysis?.ka?.headline ?? null,
    analysis,
    actualOutcome: (pred.actualOutcome as "home" | "draw" | "away" | null) ?? null,
    outcomeCorrect: pred.outcomeCorrect ?? null,
    exactScoreCorrect: pred.exactScoreCorrect ?? null,
    pickWon: pred.pickWon ?? null,
    errorMessage: pred.errorMessage ?? null,
    startedAt: pred.startedAt ? pred.startedAt.toISOString() : null,
    completedAt: pred.completedAt ? pred.completedAt.toISOString() : null,
    updatedAt: pred.updatedAt.toISOString(),
  };
}

/** Evaluates completed Premier League predictions against finished match scores */
export async function evaluateFinishedPredictions(db: CasinoDatabase): Promise<number> {
  const rows = await db
    .select({
      pred: sportsAiPredictions,
      event: sportsEvents,
    })
    .from(sportsAiPredictions)
    .innerJoin(sportsEvents, eq(sportsAiPredictions.eventId, sportsEvents.id))
    .where(
      and(
        eq(sportsAiPredictions.status, "completed"),
        isNull(sportsAiPredictions.outcomeCorrect),
        eq(sportsEvents.status, "finished"),
      ),
    )
    .limit(100);

  let evaluated = 0;
  for (const { pred, event } of rows) {
    if (event.homeScore === null || event.awayScore === null) continue;
    const actualOutcome: "home" | "draw" | "away" =
      event.homeScore > event.awayScore
        ? "home"
        : event.awayScore > event.homeScore
          ? "away"
          : "draw";

    const outcomeCorrect = pred.predictedOutcome === actualOutcome;
    const exactScoreCorrect =
      pred.predictedHomeGoals === event.homeScore && pred.predictedAwayGoals === event.awayScore;

    let pickWon: boolean | null = null;
    if (pred.recommendedMarket && pred.recommendedSelection) {
      const legResult = evaluateLegOutcome(
        {
          market: pred.recommendedMarket,
          selection: pred.recommendedSelection,
          line: null,
        },
        event,
      );
      if (legResult === "won") pickWon = true;
      else if (legResult === "lost") pickWon = false;
    }

    await db
      .update(sportsAiPredictions)
      .set({
        actualOutcome,
        outcomeCorrect,
        exactScoreCorrect,
        pickWon,
        updatedAt: new Date(),
      })
      .where(eq(sportsAiPredictions.id, pred.id));
    evaluated++;
  }

  return evaluated;
}

export class PredictionJobQueue {
  private readonly pendingEventIds: string[] = [];
  private readonly activeEventIds = new Set<string>();
  private readonly retryCounts = new Map<string, number>();
  private watchdogTimer: ReturnType<typeof setInterval> | null = null;
  private stopped = false;

  constructor(
    private readonly db: CasinoDatabase,
    private readonly config: AiPredictorConfig,
    private readonly hub: LiveBetHub,
    private readonly logger?: FastifyBaseLogger,
  ) {}

  getConfig(): AiPredictorConfig {
    return this.config;
  }

  /** Starts periodic stale-job watchdog + immediately recovers orphaned jobs from restarts/deploys */
  startWatchdog(): void {
    if (this.watchdogTimer || this.stopped) return;
    this.watchdogTimer = setInterval(() => {
      void this.reapStaleJobs().catch((err) => {
        this.logger?.warn({ err }, "AI prediction stale-job watchdog pass failed");
      });
    }, WATCHDOG_INTERVAL_MS);
    this.watchdogTimer.unref();
  }

  /** Re-enqueue any interrupted jobs left in queued/processing state after a server restart or deploy */
  async recoverOrphanedJobs(): Promise<number> {
    const stale = await this.db
      .select({ id: sportsAiPredictions.id, eventId: sportsAiPredictions.eventId })
      .from(sportsAiPredictions)
      .where(inArray(sportsAiPredictions.status, ["queued", "processing"]))
      .limit(20);

    const now = new Date();
    for (const row of stale) {
      if (!this.activeEventIds.has(row.eventId) && !this.pendingEventIds.includes(row.eventId)) {
        await this.db
          .update(sportsAiPredictions)
          .set({
            status: "queued",
            stage: "queued",
            progress: 5,
            errorMessage: null,
            updatedAt: now,
          })
          .where(eq(sportsAiPredictions.id, row.id));
        this.pendingEventIds.push(row.eventId);
        this.broadcastUpdate({
          predictionId: row.id,
          eventId: row.eventId,
          status: "queued",
          stage: "queued",
          progress: 5,
        });
      }
    }
    this.pump();
    return stale.length;
  }

  /** Detects jobs stuck in queued/processing beyond STALE_JOB_MS and auto-retries or marks failed */
  async reapStaleJobs(): Promise<number> {
    if (this.stopped) return 0;
    const rows = await this.db
      .select()
      .from(sportsAiPredictions)
      .where(inArray(sportsAiPredictions.status, ["queued", "processing"]))
      .limit(20);

    const nowMs = Date.now();
    let reaped = 0;

    for (const row of rows) {
      const ageMs = nowMs - row.updatedAt.getTime();
      if (ageMs < STALE_JOB_MS) continue;

      const attempts = (this.retryCounts.get(row.eventId) ?? 0) + 1;
      this.activeEventIds.delete(row.eventId);

      if (attempts <= MAX_AUTO_RETRIES) {
        this.retryCounts.set(row.eventId, attempts);
        this.logger?.warn(
          { eventId: row.eventId, stage: row.stage, ageMs, attempt: attempts },
          "Auto-retrying stale AI prediction job",
        );
        await this.db
          .update(sportsAiPredictions)
          .set({
            status: "queued",
            stage: "queued",
            progress: 5,
            errorMessage: null,
            updatedAt: new Date(),
          })
          .where(eq(sportsAiPredictions.id, row.id));

        this.broadcastUpdate({
          predictionId: row.id,
          eventId: row.eventId,
          status: "queued",
          stage: "queued",
          progress: 5,
        });

        if (!this.pendingEventIds.includes(row.eventId)) {
          this.pendingEventIds.push(row.eventId);
        }
        reaped++;
      } else {
        this.retryCounts.delete(row.eventId);
        const msg = "AI prediction timed out after automatic retries — click Retry to run again.";
        await this.db
          .update(sportsAiPredictions)
          .set({
            status: "failed",
            stage: "failed",
            progress: 100,
            errorMessage: msg,
            updatedAt: new Date(),
          })
          .where(eq(sportsAiPredictions.id, row.id));
        this.broadcastUpdate({
          predictionId: row.id,
          eventId: row.eventId,
          status: "failed",
          stage: "failed",
          progress: 100,
          errorMessage: msg,
        });
        reaped++;
      }
    }

    if (reaped > 0) this.pump();
    return reaped;
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.watchdogTimer) {
      clearInterval(this.watchdogTimer);
      this.watchdogTimer = null;
    }
    this.pendingEventIds.length = 0;

    // Gracefully hand off any in-flight jobs back to "queued" so the incoming deploy container resumes them immediately
    const inflight = Array.from(this.activeEventIds);
    if (inflight.length > 0) {
      await this.db
        .update(sportsAiPredictions)
        .set({
          status: "queued",
          stage: "queued",
          progress: 5,
          updatedAt: new Date(),
        })
        .where(
          and(
            inArray(sportsAiPredictions.eventId, inflight),
            eq(sportsAiPredictions.status, "processing"),
          ),
        )
        .catch(() => {});
    }
  }

  private broadcastUpdate(payload: {
    predictionId: string;
    eventId: string;
    status: PredictionStatus;
    stage: PredictionStage;
    progress: number;
    errorMessage?: string | null;
  }): void {
    this.hub.broadcastAll({
      type: "sports:prediction",
      ...payload,
    });
  }

  async enqueueEvent(
    eventId: string,
    options?: { requestedByUserId?: string | null; force?: boolean },
  ): Promise<{
    readonly view: SportsAiPredictionView;
    readonly alreadyRunning: boolean;
    readonly reusedFresh: boolean;
  }> {
    const [event] = await this.db
      .select()
      .from(sportsEvents)
      .where(eq(sportsEvents.id, eventId))
      .limit(1);

    if (!event) {
      const err = new Error("Match not found") as Error & { statusCode?: number };
      err.statusCode = 404;
      throw err;
    }

    if (!isAiSupportedLeague(event.leagueCode)) {
      const err = new Error(
        "AI Match Predictor currently supports Premier League and UEFA Champions League fixtures",
      ) as Error & { statusCode?: number };
      err.statusCode = 400;
      throw err;
    }

    const [existing] = await this.db
      .select()
      .from(sportsAiPredictions)
      .where(eq(sportsAiPredictions.eventId, eventId))
      .limit(1);

    if (existing && (existing.status === "queued" || existing.status === "processing")) {
      const ageMs = Date.now() - existing.updatedAt.getTime();
      const canForceRestart =
        ageMs >= STALE_JOB_MS || (Boolean(options?.force) && ageMs >= FORCE_RETRY_COOLDOWN_MS);

      if (!canForceRestart) {
        // Ensure it is scheduled in memory
        if (!this.activeEventIds.has(eventId) && !this.pendingEventIds.includes(eventId)) {
          this.pendingEventIds.push(eventId);
          this.pump();
        }
        return {
          view: toPredictionView(existing, event),
          alreadyRunning: true,
          reusedFresh: false,
        };
      }

      // Job is stale or user explicitly requested force retry — reset cleanly and re-run
      this.activeEventIds.delete(eventId);
      this.retryCounts.delete(eventId);
    }

    const isFresh =
      existing &&
      existing.status === "completed" &&
      existing.completedAt &&
      Date.now() - existing.completedAt.getTime() < FRESH_PREDICTION_TTL_MS;

    if (isFresh && !options?.force) {
      return {
        view: toPredictionView(existing, event),
        alreadyRunning: false,
        reusedFresh: true,
      };
    }

    const now = new Date();
    const [upserted] = await this.db
      .insert(sportsAiPredictions)
      .values({
        eventId,
        leagueCode: event.leagueCode,
        status: "queued",
        stage: "queued",
        progress: 5,
        model: this.config.model,
        requestedByUserId: options?.requestedByUserId ?? null,
        errorMessage: null,
        startedAt: null,
        completedAt: null,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: sportsAiPredictions.eventId,
        set: {
          leagueCode: event.leagueCode,
          status: "queued",
          stage: "queued",
          progress: 5,
          model: this.config.model,
          requestedByUserId: options?.requestedByUserId ?? null,
          errorMessage: null,
          startedAt: null,
          updatedAt: now,
        },
      })
      .returning();

    this.broadcastUpdate({
      predictionId: upserted!.id,
      eventId,
      status: "queued",
      stage: "queued",
      progress: 5,
    });

    if (!this.activeEventIds.has(eventId) && !this.pendingEventIds.includes(eventId)) {
      this.pendingEventIds.push(eventId);
    }
    this.pump();

    return {
      view: toPredictionView(upserted!, event),
      alreadyRunning: false,
      reusedFresh: false,
    };
  }

  async enqueueUpcomingSupportedMatches(options?: {
    league?: "ALL" | AiSupportedLeague;
    requestedByUserId?: string | null;
    force?: boolean;
    limit?: number;
  }): Promise<{
    readonly queuedCount: number;
    readonly skippedCount: number;
    readonly predictions: SportsAiPredictionView[];
  }> {
    const limit = Math.max(1, Math.min(16, options?.limit ?? 10));
    const targetLeagues: AiSupportedLeague[] =
      options?.league === "PL" || options?.league === "CL"
        ? [options.league]
        : [...AI_SUPPORTED_LEAGUES];

    const events = await this.db
      .select()
      .from(sportsEvents)
      .where(
        and(
          inArray(sportsEvents.leagueCode, targetLeagues),
          inArray(sportsEvents.status, ["upcoming", "live"]),
        ),
      )
      .orderBy(asc(sportsEvents.commenceTime))
      .limit(limit);

    // If no upcoming/live fixtures exist yet, allow analyzing the latest fixtures
    const targetEvents =
      events.length > 0
        ? events
        : await this.db
            .select()
            .from(sportsEvents)
            .where(inArray(sportsEvents.leagueCode, targetLeagues))
            .orderBy(desc(sportsEvents.commenceTime))
            .limit(Math.min(limit, 6));

    let queuedCount = 0;
    let skippedCount = 0;
    const predictions: SportsAiPredictionView[] = [];

    for (const ev of targetEvents) {
      const res = await this.enqueueEvent(ev.id, {
        requestedByUserId: options?.requestedByUserId,
        force: options?.force,
      });
      predictions.push(res.view);
      if (res.reusedFresh) skippedCount++;
      else queuedCount++;
    }

    return { queuedCount, skippedCount, predictions };
  }

  /** Backwards-compatible alias */
  async enqueueUpcomingPremierLeague(options?: {
    league?: "ALL" | AiSupportedLeague;
    requestedByUserId?: string | null;
    force?: boolean;
    limit?: number;
  }) {
    return this.enqueueUpcomingSupportedMatches(options);
  }

  private pump(): void {
    if (this.stopped) return;
    while (this.activeEventIds.size < MAX_CONCURRENCY && this.pendingEventIds.length > 0) {
      const nextEventId = this.pendingEventIds.shift();
      if (!nextEventId || this.activeEventIds.has(nextEventId)) continue;
      this.activeEventIds.add(nextEventId);
      void this.runJob(nextEventId).finally(() => {
        this.activeEventIds.delete(nextEventId);
        this.pump();
      });
    }
  }

  private async runJob(eventId: string): Promise<void> {
    const [event] = await this.db
      .select()
      .from(sportsEvents)
      .where(eq(sportsEvents.id, eventId))
      .limit(1);

    const [predRow] = await this.db
      .select()
      .from(sportsAiPredictions)
      .where(eq(sportsAiPredictions.eventId, eventId))
      .limit(1);

    if (!event || !predRow) return;

    const updateProgress = async (stage: PredictionStage, progress: number) => {
      await this.db
        .update(sportsAiPredictions)
        .set({
          status: "processing",
          stage,
          progress,
          updatedAt: new Date(),
        })
        .where(eq(sportsAiPredictions.id, predRow.id));

      this.broadcastUpdate({
        predictionId: predRow.id,
        eventId,
        status: "processing",
        stage,
        progress,
      });
    };

    try {
      await this.db
        .update(sportsAiPredictions)
        .set({
          status: "processing",
          stage: "gathering_data",
          progress: 12,
          startedAt: new Date(),
          errorMessage: null,
          updatedAt: new Date(),
        })
        .where(eq(sportsAiPredictions.id, predRow.id));

      this.broadcastUpdate({
        predictionId: predRow.id,
        eventId,
        status: "processing",
        stage: "gathering_data",
        progress: 12,
      });

      const result = await withTimeout(
        runPremierLeaguePredictionGraph({
          db: this.db,
          event,
          config: this.config,
          onProgress: updateProgress,
          logger: this.logger,
        }),
        JOB_TIMEOUT_MS,
        `AI prediction for ${event.homeShortName ?? event.homeTeam} vs ${event.awayShortName ?? event.awayTeam}`,
      );

      this.retryCounts.delete(eventId);
      const now = new Date();
      await this.db
        .update(sportsAiPredictions)
        .set({
          status: "completed",
          stage: "completed",
          progress: 100,
          model: this.config.model,
          recommendedMarket: result.recommendedMarket,
          recommendedSelection: result.recommendedSelection,
          recommendedLabel: result.recommendedLabel,
          recommendedOdds: result.recommendedOdds,
          predictedOutcome: result.predictedOutcome,
          predictedHomeGoals: result.predictedHomeGoals,
          predictedAwayGoals: result.predictedAwayGoals,
          homeWinProb: result.homeWinProb,
          drawProb: result.drawProb,
          awayWinProb: result.awayWinProb,
          confidence: result.confidence,
          valueEdgePct: result.valueEdgePct,
          riskLevel: result.riskLevel,
          headline: result.headline,
          analysisJson: result.analysis,
          errorMessage: null,
          completedAt: now,
          updatedAt: now,
        })
        .where(eq(sportsAiPredictions.id, predRow.id));

      // If match is already finished, evaluate outcome accuracy immediately
      if (event.status === "finished") {
        await evaluateFinishedPredictions(this.db);
      }

      this.broadcastUpdate({
        predictionId: predRow.id,
        eventId,
        status: "completed",
        stage: "completed",
        progress: 100,
      });
    } catch (err) {
      if (this.stopped) return;
      const message = err instanceof Error ? err.message : "AI prediction failed unexpectedly";
      const attempts = (this.retryCounts.get(eventId) ?? 0) + 1;

      // Auto-retry once on transient timeout / network hiccup before marking failed
      if (attempts <= 1) {
        this.retryCounts.set(eventId, attempts);
        this.logger?.warn(
          { err, eventId, attempt: attempts },
          "AI prediction attempt failed — scheduling automatic retry",
        );
        await this.db
          .update(sportsAiPredictions)
          .set({
            status: "queued",
            stage: "queued",
            progress: 5,
            errorMessage: null,
            updatedAt: new Date(),
          })
          .where(eq(sportsAiPredictions.id, predRow.id));

        this.broadcastUpdate({
          predictionId: predRow.id,
          eventId,
          status: "queued",
          stage: "queued",
          progress: 5,
        });

        setTimeout(() => {
          if (!this.stopped && !this.pendingEventIds.includes(eventId)) {
            this.pendingEventIds.push(eventId);
            this.pump();
          }
        }, 2_000).unref();
        return;
      }

      this.retryCounts.delete(eventId);
      this.logger?.error({ err, eventId }, "AI prediction job failed after retry");

      await this.db
        .update(sportsAiPredictions)
        .set({
          status: "failed",
          stage: "failed",
          progress: 100,
          errorMessage: message.slice(0, 500),
          updatedAt: new Date(),
        })
        .where(eq(sportsAiPredictions.id, predRow.id));

      this.broadcastUpdate({
        predictionId: predRow.id,
        eventId,
        status: "failed",
        stage: "failed",
        progress: 100,
        errorMessage: message.slice(0, 240),
      });
    }
  }
}
