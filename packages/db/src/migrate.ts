import path from "node:path";
import { fileURLToPath } from "node:url";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { type CasinoDatabase, createDbConnection } from "./client.js";

const currentDir = path.dirname(fileURLToPath(import.meta.url));
/** Resolves `packages/db/drizzle` whether running from `src/` or compiled `dist/` */
export const DEFAULT_MIGRATIONS_FOLDER = path.resolve(currentDir, "../drizzle");

export async function runMigrations(
  db: CasinoDatabase,
  migrationsFolder = DEFAULT_MIGRATIONS_FOLDER,
): Promise<void> {
  await migrate(db, { migrationsFolder });
}

// Allow direct CLI invocation: `node dist/migrate.js`
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const conn = createDbConnection(process.env.DATABASE_URL);
  runMigrations(conn.db)
    .then(async () => {
      console.log("Database migrations applied successfully.");
      await conn.close();
      process.exit(0);
    })
    .catch(async (err) => {
      console.error("Database migration failed:", err);
      await conn.close();
      process.exit(1);
    });
}
