import fs from "node:fs";
import path from "node:path";
import { createDbConnection, desc, eq, sportsEvents } from "@casino/db";
import { Client } from "langsmith";
import { evaluate } from "langsmith/evaluation";
import { loadApiEnv } from "../../env.js";
import { runPremierLeaguePredictionGraph } from "./graph.js";
import type { AiPredictorConfig } from "./types.js";

function loadRootEnv(): void {
  const candidates = [
    path.resolve(process.cwd(), ".env"),
    path.resolve(process.cwd(), "../../.env"),
  ];
  for (const file of candidates) {
    if (!fs.existsSync(file)) continue;
    for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      const m = line.match(/^([A-Za-z0-9_]+)=(.*)$/);
      if (m?.[1] && process.env[m[1]] === undefined) {
        process.env[m[1]] = m[2] ?? "";
      }
    }
    break;
  }
}

async function main(): Promise<void> {
  loadRootEnv();
  const env = loadApiEnv();

  if (!env.openaiApiKey) {
    throw new Error("OPENAI_API_KEY is required to run LangSmith Premier League evaluations");
  }
  if (!env.langsmithApiKey) {
    throw new Error("LANGCHAIN_API_KEY is required to run LangSmith evaluations");
  }

  const endpoint = env.langsmithEndpoint || "https://eu.api.smith.langchain.com";
  process.env.LANGCHAIN_TRACING_V2 = "true";
  process.env.LANGSMITH_TRACING = "true";
  process.env.LANGCHAIN_ENDPOINT = endpoint;
  process.env.LANGSMITH_ENDPOINT = endpoint;
  process.env.LANGCHAIN_API_KEY = env.langsmithApiKey;
  process.env.LANGSMITH_API_KEY = env.langsmithApiKey;
  process.env.LANGCHAIN_PROJECT = env.langsmithProject;
  process.env.LANGSMITH_PROJECT = env.langsmithProject;

  const config: AiPredictorConfig = {
    openaiApiKey: env.openaiApiKey,
    model: env.openaiPredictionModel,
    embeddingModel: env.openaiEmbeddingModel,
    qdrantUrl: env.qdrantUrl,
    qdrantApiKey: env.qdrantApiKey,
    qdrantCollection: env.qdrantCollection,
    langsmithTracing: true,
    langsmithEndpoint: endpoint,
    langsmithApiKey: env.langsmithApiKey,
    langsmithProject: env.langsmithProject,
  };

  const conn = createDbConnection(env.databaseUrl);
  const client = new Client({
    apiUrl: endpoint,
    apiKey: env.langsmithApiKey,
  });

  try {
    const sampleEvents = await conn.db
      .select()
      .from(sportsEvents)
      .where(eq(sportsEvents.leagueCode, "PL"))
      .orderBy(desc(sportsEvents.commenceTime))
      .limit(3);

    if (sampleEvents.length === 0) {
      throw new Error("No Premier League events in database to evaluate against");
    }

    const datasetName = "neon-vault-pl-predictor-eval-v1";
    let dataset = null;
    for await (const ds of client.listDatasets({ datasetName })) {
      dataset = ds;
      break;
    }

    if (!dataset) {
      dataset = await client.createDataset(datasetName, {
        description:
          "Premier League AI Match Predictor evaluation suite (GPT-6 Luna + LangGraph + Qdrant RAG)",
      });
      for (const ev of sampleEvents) {
        await client.createExample(
          {
            eventId: ev.id,
            homeTeam: ev.homeTeam,
            awayTeam: ev.awayTeam,
          },
          {
            expectedLeague: "PL",
            minKeyFactors: 3,
            minSecondaryPicks: 2,
          },
          { datasetId: dataset.id },
        );
      }
    }

    const eventMap = new Map(sampleEvents.map((e) => [e.id, e]));

    const target = async (inputs: Record<string, unknown>) => {
      const evId = String(inputs.eventId ?? "");
      const ev = eventMap.get(evId) ?? sampleEvents[0]!;
      const result = await runPremierLeaguePredictionGraph({
        db: conn.db,
        event: ev,
        config,
      });
      return {
        homeWinProb: result.homeWinProb,
        drawProb: result.drawProb,
        awayWinProb: result.awayWinProb,
        predictedOutcome: result.predictedOutcome,
        predictedHomeGoals: result.predictedHomeGoals,
        predictedAwayGoals: result.predictedAwayGoals,
        recommendedMarket: result.recommendedMarket,
        recommendedSelection: result.recommendedSelection,
        recommendedOdds: result.recommendedOdds,
        valueEdgePct: result.valueEdgePct,
        confidence: result.confidence,
        riskLevel: result.riskLevel,
        headline: result.headline,
        ragDocsUsed: result.analysis.ragDocsUsed,
        retrievalMode: result.analysis.retrievalMode,
        keyFactorsCount: result.analysis.keyFactors.length,
        secondaryPicksCount: result.analysis.secondaryPicks.length,
        riskWarningsCount: result.analysis.riskWarnings.length,
      };
    };

    const evaluators = [
      ({ outputs }: { outputs: Record<string, unknown> }) => {
        const sum =
          Number(outputs.homeWinProb ?? 0) +
          Number(outputs.drawProb ?? 0) +
          Number(outputs.awayWinProb ?? 0);
        return {
          key: "probabilities_sum_to_100",
          score: sum === 100 ? 1 : 0,
          comment: `Sum = ${sum}`,
        };
      },
      ({ outputs }: { outputs: Record<string, unknown> }) => {
        const hg = Number(outputs.predictedHomeGoals ?? -1);
        const ag = Number(outputs.predictedAwayGoals ?? -1);
        const expectedOutcome = hg > ag ? "home" : ag > hg ? "away" : "draw";
        const ok = outputs.predictedOutcome === expectedOutcome;
        return {
          key: "score_outcome_consistency",
          score: ok ? 1 : 0,
          comment: `Score ${hg}-${ag} vs outcome ${String(outputs.predictedOutcome)}`,
        };
      },
      ({ outputs }: { outputs: Record<string, unknown> }) => {
        const odds = Number(outputs.recommendedOdds ?? 0);
        const ok =
          Boolean(outputs.recommendedMarket) &&
          Boolean(outputs.recommendedSelection) &&
          odds > 1.01 &&
          Number.isFinite(Number(outputs.valueEdgePct));
        return {
          key: "valid_bettable_market",
          score: ok ? 1 : 0,
          comment: `${String(outputs.recommendedMarket)}:${String(outputs.recommendedSelection)} @ ${odds}`,
        };
      },
      ({ outputs }: { outputs: Record<string, unknown> }) => {
        const ragDocs = Number(outputs.ragDocsUsed ?? 0);
        const kf = Number(outputs.keyFactorsCount ?? 0);
        const rw = Number(outputs.riskWarningsCount ?? 0);
        const score = (ragDocs > 0 ? 0.5 : 0) + (kf >= 3 ? 0.3 : 0) + (rw >= 1 ? 0.2 : 0);
        return {
          key: "rag_and_reasoning_depth",
          score,
          comment: `RAG docs=${ragDocs} (${String(outputs.retrievalMode)}), factors=${kf}, warnings=${rw}`,
        };
      },
      ({ outputs }: { outputs: Record<string, unknown> }) => {
        const conf = Number(outputs.confidence ?? 0);
        const ok = conf >= 38 && conf <= 94;
        return {
          key: "confidence_calibration",
          score: ok ? 1 : 0,
          comment: `Confidence=${conf}% (${String(outputs.riskLevel)})`,
        };
      },
    ];

    console.log(
      `Running LangSmith evaluation on dataset "${datasetName}" with model ${config.model}...`,
    );
    const experiment = await evaluate(target, {
      data: datasetName,
      evaluators,
      experimentPrefix: `pl-luna-${config.model}`,
      client,
      maxConcurrency: 2,
    });

    console.log("LangSmith evaluation completed:", experiment.experimentName);
  } finally {
    await conn.close();
  }
}

void main().catch((err) => {
  console.error("LangSmith evaluation failed:", err);
  process.exit(1);
});
