import { type NodePgDatabase, drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema.js";

export type CasinoDatabase = NodePgDatabase<typeof schema>;

export interface DbConnection {
  readonly db: CasinoDatabase;
  readonly pool: Pool;
  close(): Promise<void>;
}

export function createDbConnection(connectionString?: string): DbConnection {
  const url =
    connectionString ??
    process.env.DATABASE_URL ??
    "postgresql://casino:casino_dev_password@localhost:5439/neon_vault";

  const needsSsl =
    !url.includes("sslmode=disable") &&
    (url.includes("sslmode=require") ||
      url.includes("sslmode=verify-full") ||
      url.includes("flympg.net"));

  const pool = new Pool({
    connectionString: url,
    max: 20,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
    ...(needsSsl ? { ssl: { rejectUnauthorized: false } } : {}),
  });

  const db = drizzle(pool, { schema });

  return {
    db,
    pool,
    async close(): Promise<void> {
      await pool.end();
    },
  };
}

/**
 * Idempotent schema bootstrapper so local dev and integration tests work cleanly
 * on a fresh PostgreSQL instance without manual steps.
 */
export async function ensureSchema(pool: Pool): Promise<void> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS users (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      username varchar(32) NOT NULL UNIQUE,
      email varchar(255) UNIQUE,
      password_hash text,
      is_guest boolean NOT NULL DEFAULT false,
      created_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS sessions (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token_hash varchar(64) NOT NULL UNIQUE,
      expires_at timestamptz NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS sessions_user_id_idx ON sessions(user_id);

    CREATE TABLE IF NOT EXISTS wallets (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
      balance bigint NOT NULL DEFAULT 100000 CHECK (balance >= 0),
      last_faucet_at timestamptz,
      updated_at timestamptz NOT NULL DEFAULT now()
    );

    CREATE TABLE IF NOT EXISTS ledger_entries (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      wallet_id uuid NOT NULL REFERENCES wallets(id) ON DELETE CASCADE,
      user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type varchar(24) NOT NULL,
      amount bigint NOT NULL,
      balance_after bigint NOT NULL,
      round_id uuid,
      idempotency_key varchar(128) UNIQUE,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS ledger_user_created_idx ON ledger_entries(user_id, created_at DESC);

    CREATE TABLE IF NOT EXISTS seed_pairs (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      server_seed varchar(128) NOT NULL,
      server_seed_hash varchar(64) NOT NULL,
      client_seed varchar(128) NOT NULL,
      nonce integer NOT NULL DEFAULT 0,
      active boolean NOT NULL DEFAULT true,
      created_at timestamptz NOT NULL DEFAULT now(),
      revealed_at timestamptz
    );
    CREATE INDEX IF NOT EXISTS seed_pairs_user_active_idx ON seed_pairs(user_id, active);

    CREATE TABLE IF NOT EXISTS game_rounds (
      id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      game_slug varchar(32) NOT NULL,
      status varchar(16) NOT NULL,
      wager bigint NOT NULL,
      payout bigint NOT NULL DEFAULT 0,
      multiplier double precision NOT NULL DEFAULT 0,
      seed_pair_id uuid NOT NULL REFERENCES seed_pairs(id),
      nonce integer NOT NULL,
      config jsonb NOT NULL,
      server_state jsonb,
      public_state jsonb NOT NULL,
      idempotency_key varchar(128) UNIQUE,
      created_at timestamptz NOT NULL DEFAULT now(),
      settled_at timestamptz
    );
    CREATE INDEX IF NOT EXISTS rounds_user_game_status_idx ON game_rounds(user_id, game_slug, status);
    CREATE INDEX IF NOT EXISTS rounds_created_idx ON game_rounds(created_at DESC);
  `);
}
