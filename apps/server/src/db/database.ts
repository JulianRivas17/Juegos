import { mkdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";

import { PGlite } from "@electric-sql/pglite";
import { sql } from "drizzle-orm";
import type { PgDatabase, PgQueryResultHKT } from "drizzle-orm/pg-core";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import { drizzle as drizzlePg } from "drizzle-orm/node-postgres";
import { migrate as migratePg } from "drizzle-orm/node-postgres/migrator";
import pg from "pg";

import * as schema from "./schema.js";

/** Either driver, or a transaction of either. */
export type Db = PgDatabase<PgQueryResultHKT, typeof schema>;

export interface Database {
  db: Db;
  ping(): Promise<void>;
  close(): Promise<void>;
}

export interface DatabaseSettings {
  /** PostgreSQL. Without it, PGlite is used. */
  databaseUrl?: string | undefined;
  /** A directory, or `memory://`. */
  pgliteDataDir: string;
  databaseTimeouts: {
    connectMs: number;
    queryMs: number;
    statementMs: number;
    lockMs: number;
  };
}

// Resolves to apps/server/drizzle from both `src` and `dist`.
const migrationsFolder = fileURLToPath(new URL("../../drizzle", import.meta.url));

export async function openDatabase(settings: DatabaseSettings): Promise<Database> {
  const opened = settings.databaseUrl
    ? await openPostgres(settings.databaseUrl, settings.databaseTimeouts)
    : await openPglite(settings.pgliteDataDir);
  return {
    ...opened,
    ping: async () => {
      await opened.db.execute(sql`select 1`);
    },
  };
}

async function openPostgres(url: string, timeouts: DatabaseSettings["databaseTimeouts"]) {
  // Migrations may rightly run long, so they get a pool without statement limits.
  const setup = new pg.Pool({
    connectionString: url,
    max: 1,
    connectionTimeoutMillis: timeouts.connectMs,
  });
  setup.on("error", () => {});
  try {
    await migratePg(drizzlePg(setup), { migrationsFolder });
  } finally {
    await setup.end();
  }
  const pool = new pg.Pool({
    connectionString: url,
    max: 10,
    connectionTimeoutMillis: timeouts.connectMs,
    query_timeout: timeouts.queryMs,
    statement_timeout: timeouts.statementMs,
    lock_timeout: timeouts.lockMs,
    idle_in_transaction_session_timeout: timeouts.queryMs,
  });
  // An idle client can fail; the next query reports it. Unhandled, it would crash.
  pool.on("error", () => {});
  const db = drizzlePg(pool, { schema });
  return { db: db as Db, close: () => pool.end() };
}

async function openPglite(dataDir: string) {
  if (!dataDir.startsWith("memory://")) await mkdir(dataDir, { recursive: true });
  const client = await PGlite.create(dataDir);
  const db = drizzlePglite(client, { schema });
  await migratePglite(db, { migrationsFolder });
  return { db: db as Db, close: () => client.close() };
}
