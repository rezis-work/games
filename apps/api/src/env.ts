import { z } from "zod";

const booleanString = z.union([z.boolean(), z.string()]).transform((val) => {
  if (typeof val === "boolean") return val;
  const normalized = val.trim().toLowerCase();
  if (normalized === "true" || normalized === "1") return true;
  if (normalized === "false" || normalized === "0" || normalized === "") return false;
  throw new Error(`Invalid boolean env value: "${val}"`);
});

const envSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    DATABASE_URL: z
      .string()
      .trim()
      .refine(
        (u) => u.startsWith("postgres://") || u.startsWith("postgresql://"),
        "DATABASE_URL must be a valid PostgreSQL connection string",
      )
      .optional(),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    API_HOST: z.string().trim().min(1).default("0.0.0.0"),
    WEB_ORIGIN: z.string().trim().min(1).default("http://localhost:3000"),
    COOKIE_SECURE: booleanString.optional(),
    TRUST_PROXY: booleanString.optional(),
    FAUCET_COOLDOWN_SECONDS: z.coerce.number().int().min(0).max(86_400).default(10),
    RATE_LIMIT_MAX: z.coerce.number().int().min(10).max(10_000).default(600),
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().min(1).max(1_000).default(20),
    AUTO_MIGRATE: booleanString.default(true),
    ODDS_API_KEY: z.string().trim().optional(),
    FOOTBALL_DATA_API_KEY: z.string().trim().optional(),
    YOUTUBE_API_KEY: z.string().trim().optional(),
    SPORTS_SYNC_ENABLED: booleanString.optional(),
    OPENAI_API_KEY: z.string().trim().optional(),
    OPENAI_PREDICTION_MODEL: z.string().trim().default("gpt-6-luna"),
    OPENAI_EMBEDDING_MODEL: z.string().trim().default("text-embedding-3-small"),
    QDRANT_URL: z.string().trim().default("http://localhost:6333"),
    QDRANT_API_KEY: z.string().trim().optional(),
    QDRANT_COLLECTION: z.string().trim().default("neon_vault_pl_intel"),
    LANGCHAIN_TRACING_V2: booleanString.optional(),
    LANGCHAIN_ENDPOINT: z.string().trim().optional(),
    LANGCHAIN_API_KEY: z.string().trim().optional(),
    LANGCHAIN_PROJECT: z.string().trim().default("neon-vault-pl-predictor"),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === "production" && !data.DATABASE_URL) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["DATABASE_URL"],
        message: "DATABASE_URL is strictly required when NODE_ENV=production",
      });
    }
  });

export interface ApiEnv {
  readonly nodeEnv: "development" | "test" | "production";
  readonly databaseUrl: string;
  readonly apiPort: number;
  readonly apiHost: string;
  readonly webOrigins: readonly string[];
  readonly cookieSecure: boolean;
  readonly trustProxy: boolean;
  readonly faucetCooldownSeconds: number;
  readonly rateLimitMax: number;
  readonly authRateLimitMax: number;
  readonly autoMigrate: boolean;
  readonly oddsApiKey?: string;
  readonly footballDataApiKey?: string;
  readonly youtubeApiKey?: string;
  readonly sportsSyncEnabled: boolean;
  readonly openaiApiKey?: string;
  readonly openaiPredictionModel: string;
  readonly openaiEmbeddingModel: string;
  readonly qdrantUrl: string;
  readonly qdrantApiKey?: string;
  readonly qdrantCollection: string;
  readonly langsmithTracing: boolean;
  readonly langsmithEndpoint?: string;
  readonly langsmithApiKey?: string;
  readonly langsmithProject: string;
}

export function loadApiEnv(source: Record<string, string | undefined> = process.env): ApiEnv {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `  - ${i.path.join(".") || "env"}: ${i.message}`)
      .join("\n");
    throw new Error(`Invalid API environment configuration:\n${details}`);
  }

  const d = parsed.data;
  const isProd = d.NODE_ENV === "production";
  const webOrigins = d.WEB_ORIGIN.split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  if (webOrigins.length === 0) {
    throw new Error("WEB_ORIGIN must contain at least one valid origin URL");
  }

  return {
    nodeEnv: d.NODE_ENV,
    databaseUrl:
      d.DATABASE_URL ?? "postgresql://casino:casino_dev_password@localhost:5439/neon_vault",
    apiPort: d.API_PORT,
    apiHost: d.API_HOST,
    webOrigins,
    cookieSecure: d.COOKIE_SECURE ?? isProd,
    trustProxy: d.TRUST_PROXY ?? isProd,
    faucetCooldownSeconds: d.FAUCET_COOLDOWN_SECONDS,
    rateLimitMax: d.RATE_LIMIT_MAX,
    authRateLimitMax: d.AUTH_RATE_LIMIT_MAX,
    autoMigrate: d.AUTO_MIGRATE,
    oddsApiKey: d.ODDS_API_KEY || undefined,
    footballDataApiKey: d.FOOTBALL_DATA_API_KEY || undefined,
    youtubeApiKey: d.YOUTUBE_API_KEY || undefined,
    sportsSyncEnabled: d.SPORTS_SYNC_ENABLED ?? d.NODE_ENV !== "test",
    openaiApiKey: d.OPENAI_API_KEY || undefined,
    openaiPredictionModel: d.OPENAI_PREDICTION_MODEL || "gpt-6-luna",
    openaiEmbeddingModel: d.OPENAI_EMBEDDING_MODEL || "text-embedding-3-small",
    qdrantUrl: d.QDRANT_URL || "http://localhost:6333",
    qdrantApiKey: d.QDRANT_API_KEY || undefined,
    qdrantCollection: d.QDRANT_COLLECTION || "neon_vault_pl_intel",
    langsmithTracing: d.LANGCHAIN_TRACING_V2 ?? Boolean(d.LANGCHAIN_API_KEY),
    langsmithEndpoint: d.LANGCHAIN_ENDPOINT || "https://eu.api.smith.langchain.com",
    langsmithApiKey: d.LANGCHAIN_API_KEY || undefined,
    langsmithProject: d.LANGCHAIN_PROJECT || "neon-vault-pl-predictor",
  };
}
