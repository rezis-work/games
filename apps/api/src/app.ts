import { type CasinoDatabase, desc, eq, gameRounds, sql, users } from "@casino/db";
import cookie from "@fastify/cookie";
import cors from "@fastify/cors";
import helmet from "@fastify/helmet";
import rateLimit from "@fastify/rate-limit";
import websocket from "@fastify/websocket";
import Fastify, { type FastifyInstance } from "fastify";
import { ImpostorRoomManager } from "./amongUs/manager.js";
import { createCasinoGameRegistry } from "./registry.js";
import { registerImpostorRoutes } from "./routes/amongUs.js";
import { registerAuthRoutes } from "./routes/auth.js";
import { registerBackgammonRoutes } from "./routes/backgammon.js";
import { registerBilliardsRoutes } from "./routes/billiards.js";
import { registerBuraRoutes } from "./routes/bura.js";
import { registerMatchChatRoutes } from "./routes/chat.js";
import { registerCheckersRoutes } from "./routes/checkers.js";
import { registerChessRoutes } from "./routes/chess.js";
import { registerDominoRoutes } from "./routes/domino.js";
import { registerDurakRoutes } from "./routes/durak.js";
import { registerFairnessRoutes } from "./routes/fairness.js";
import { registerFeudRoutes } from "./routes/feud.js";
import { registerFriendRoutes } from "./routes/friends.js";
import { registerGameRoutes } from "./routes/games.js";
import { registerJokerRoutes } from "./routes/joker.js";
import { registerPlayLinkRoutes } from "./routes/playLinks.js";
import { registerSportsRoutes } from "./routes/sports.js";
import { registerSportsAiRoutes } from "./routes/sportsAi.js";
import { registerWalletRoutes } from "./routes/wallet.js";
import { registerWordBattleRoutes } from "./routes/wordBattle.js";
import { PredictionJobQueue } from "./sports/ai/queue.js";
import { SelfImprovementCronWorker } from "./sports/ai/selfImprove.js";
import type { AiPredictorConfig } from "./sports/ai/types.js";
import { startSportsSyncWorker } from "./sports/sync.js";
import { LiveBetHub, registerWebSocketRoutes } from "./ws.js";

export interface BuildAppOptions {
  db: CasinoDatabase;
  webOrigins?: readonly string[];
  cookieSecure?: boolean;
  trustProxy?: boolean;
  faucetCooldownSeconds?: number;
  rateLimitMax?: number;
  authRateLimitMax?: number;
  oddsApiKey?: string;
  footballDataApiKey?: string;
  youtubeApiKey?: string;
  sportsSyncEnabled?: boolean;
  aiPredictorConfig?: AiPredictorConfig;
  logger?: boolean;
}

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const app = Fastify({
    logger: options.logger ?? false,
    bodyLimit: 64 * 1024, // 64 KiB max payload
    trustProxy: options.trustProxy ?? false,
  });

  await app.register(helmet, {
    contentSecurityPolicy: false,
    crossOriginResourcePolicy: { policy: "same-site" },
  });

  await app.register(rateLimit, {
    max: options.rateLimitMax ?? 600,
    timeWindow: "1 minute",
    errorResponseBuilder: (_req, context) => ({
      statusCode: 429,
      error: `Rate limit exceeded — retry in ${Math.ceil(context.ttl / 1000)}s`,
    }),
  });

  await app.register(cors, {
    origin: options.webOrigins && options.webOrigins.length > 0 ? [...options.webOrigins] : true,
    credentials: true,
  });
  await app.register(cookie);
  await app.register(websocket);

  // Never leak raw SQL or internal stack traces in production responses
  app.setErrorHandler((err, _request, reply) => {
    const statusCode =
      typeof (err as { statusCode?: unknown }).statusCode === "number"
        ? (err as { statusCode: number }).statusCode
        : 500;

    if (statusCode >= 500) {
      app.log.error(err);
      return reply.code(statusCode).send({ error: "Internal server error" });
    }
    return reply.code(statusCode).send({
      error: err instanceof Error ? err.message : "Request failed",
    });
  });

  const registry = createCasinoGameRegistry();
  const hub = new LiveBetHub();

  const sportsSyncConfig = {
    oddsApiKey: options.oddsApiKey,
    footballDataApiKey: options.footballDataApiKey,
    youtubeApiKey: options.youtubeApiKey,
    enabled: options.sportsSyncEnabled ?? false,
    logger: app.log,
  };
  const sportsWorker = startSportsSyncWorker(options.db, sportsSyncConfig, hub);
  const aiPredictorConfig: AiPredictorConfig = options.aiPredictorConfig ?? {
    openaiApiKey: undefined,
    model: "gpt-6-luna",
    embeddingModel: "text-embedding-3-small",
    qdrantUrl: "http://localhost:6333",
    qdrantCollection: "neon_vault_pl_intel",
    langsmithTracing: false,
    langsmithProject: "neon-vault-pl-predictor",
  };
  const predictionQueue = new PredictionJobQueue(options.db, aiPredictorConfig, hub, app.log);
  const selfImprovementWorker = new SelfImprovementCronWorker(
    options.db,
    aiPredictorConfig,
    hub,
    app.log,
  );
  if (options.sportsSyncEnabled) {
    predictionQueue.startWatchdog();
    selfImprovementWorker.start();
    void predictionQueue.recoverOrphanedJobs().catch((err) => {
      app.log.warn({ err }, "Could not recover orphaned AI prediction jobs");
    });
  }
  const impostorManager = new ImpostorRoomManager(options.db, hub);

  app.addHook("onClose", async () => {
    impostorManager.destroy();
    selfImprovementWorker.stop();
    await predictionQueue.stop();
    sportsWorker.stop();
    hub.closeAll();
  });

  // Warm recent live-bet buffer from PostgreSQL
  const recentRows = await options.db
    .select({
      roundId: gameRounds.id,
      username: users.username,
      gameSlug: gameRounds.gameSlug,
      wager: gameRounds.wager,
      payout: gameRounds.payout,
      multiplier: gameRounds.multiplier,
      status: gameRounds.status,
      createdAt: gameRounds.createdAt,
    })
    .from(gameRounds)
    .innerJoin(users, eq(gameRounds.userId, users.id))
    .orderBy(desc(gameRounds.createdAt))
    .limit(20);

  hub.seedRecent(
    recentRows
      .filter((r) => r.status !== "active")
      .map((r) => ({ ...r, createdAt: r.createdAt.toISOString() })),
  );

  app.get("/api/health", async (_request, reply) => {
    try {
      await options.db.execute(sql`SELECT 1`);
      return reply.send({
        status: "ok",
        db: "connected",
        games: registry.listManifests().length,
        timestamp: new Date().toISOString(),
      });
    } catch {
      return reply.code(503).send({
        status: "degraded",
        db: "disconnected",
        timestamp: new Date().toISOString(),
      });
    }
  });

  registerAuthRoutes(app, options.db, {
    cookieSecure: options.cookieSecure ?? false,
    authRateLimitMax: options.authRateLimitMax ?? 20,
  });
  registerWalletRoutes(app, options.db, {
    faucetCooldownSeconds: options.faucetCooldownSeconds ?? 10,
  });
  registerFairnessRoutes(app, options.db, registry);
  registerGameRoutes(app, options.db, registry, hub);
  registerFriendRoutes(app, options.db, hub);
  registerBackgammonRoutes(app, options.db, hub);
  registerBilliardsRoutes(app, options.db, hub);
  registerBuraRoutes(app, options.db, hub);
  registerCheckersRoutes(app, options.db, hub);
  registerChessRoutes(app, options.db, hub);
  registerDominoRoutes(app, options.db, hub);
  registerDurakRoutes(app, options.db, hub);
  registerFeudRoutes(app, options.db, hub);
  registerWordBattleRoutes(app, options.db, hub);
  registerJokerRoutes(app, options.db, hub);
  registerPlayLinkRoutes(app, options.db, hub);
  registerMatchChatRoutes(app, options.db, hub);
  registerSportsRoutes(app, options.db, hub, sportsSyncConfig);
  registerSportsAiRoutes(app, options.db, predictionQueue, selfImprovementWorker);
  registerImpostorRoutes(app, options.db, impostorManager);
  registerWebSocketRoutes(app, hub, options.db);

  return app;
}
