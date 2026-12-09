import { createDbConnection, runMigrations } from "@casino/db";
import { buildApp } from "./app.js";
import { loadApiEnv } from "./env.js";

async function main(): Promise<void> {
  const env = loadApiEnv();
  const conn = createDbConnection(env.databaseUrl);

  if (env.autoMigrate) {
    await runMigrations(conn.db);
  }

  const app = await buildApp({
    db: conn.db,
    webOrigins: env.webOrigins,
    cookieSecure: env.cookieSecure,
    trustProxy: env.trustProxy,
    faucetCooldownSeconds: env.faucetCooldownSeconds,
    rateLimitMax: env.rateLimitMax,
    authRateLimitMax: env.authRateLimitMax,
    oddsApiKey: env.oddsApiKey,
    footballDataApiKey: env.footballDataApiKey,
    youtubeApiKey: env.youtubeApiKey,
    sportsSyncEnabled: env.sportsSyncEnabled,
    aiPredictorConfig: {
      openaiApiKey: env.openaiApiKey,
      model: env.openaiPredictionModel,
      embeddingModel: env.openaiEmbeddingModel,
      qdrantUrl: env.qdrantUrl,
      qdrantApiKey: env.qdrantApiKey,
      qdrantCollection: env.qdrantCollection,
      langsmithTracing: env.langsmithTracing,
      langsmithEndpoint: env.langsmithEndpoint,
      langsmithApiKey: env.langsmithApiKey,
      langsmithProject: env.langsmithProject,
    },
    logger: true,
  });

  let shuttingDown = false;
  const shutdown = async (signal: string, exitCode = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    app.log.info({ signal }, "Graceful shutdown initiated");

    const forceTimer = setTimeout(() => {
      app.log.error("Graceful shutdown timed out after 10s — forcing exit");
      process.exit(1);
    }, 10_000);
    forceTimer.unref();

    try {
      await app.close();
      await conn.close();
      app.log.info("HTTP, WebSockets, and PostgreSQL pool drained cleanly");
      process.exit(exitCode);
    } catch (err) {
      app.log.error(err, "Error during graceful shutdown");
      process.exit(1);
    }
  };

  process.on("SIGINT", () => void shutdown("SIGINT", 0));
  process.on("SIGTERM", () => void shutdown("SIGTERM", 0));
  process.on("uncaughtException", (err) => {
    app.log.fatal(err, "Uncaught exception");
    void shutdown("uncaughtException", 1);
  });
  process.on("unhandledRejection", (reason) => {
    app.log.fatal({ reason }, "Unhandled promise rejection");
    void shutdown("unhandledRejection", 1);
  });

  await app.listen({ port: env.apiPort, host: env.apiHost });
}

void main().catch((err) => {
  console.error("Failed to start Casino API:", err instanceof Error ? err.message : err);
  process.exit(1);
});
