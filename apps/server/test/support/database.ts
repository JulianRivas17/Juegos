/** An isolated database per caller: PostgreSQL when TEST_DATABASE_URL is set, else PGlite. */
import { randomBytes } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import pg from "pg";

export interface TestDatabase {
  env: Record<string, string>;
  drop(): Promise<void>;
}

/** `persistent` keeps the data across a server restart. */
export async function testDatabase({ persistent = false } = {}): Promise<TestDatabase> {
  const url = process.env["TEST_DATABASE_URL"];
  if (url) {
    const name = `bgp_test_${randomBytes(8).toString("hex")}`;
    await admin(url, `create database ${name}`);
    const own = new URL(url);
    own.pathname = `/${name}`;
    return {
      env: { DATABASE_URL: own.toString() },
      drop: () => admin(url, `drop database ${name} with (force)`),
    };
  }
  if (!persistent) return { env: { PGLITE_DATA_DIR: "memory://" }, drop: async () => {} };
  const directory = await mkdtemp(join(tmpdir(), "bgp-test-"));
  return {
    env: { PGLITE_DATA_DIR: directory },
    drop: () => rm(directory, { recursive: true, force: true, maxRetries: 5 }),
  };
}

async function admin(connectionString: string, statement: string): Promise<void> {
  const client = new pg.Client({ connectionString });
  await client.connect();
  try {
    await client.query(statement);
  } finally {
    await client.end();
  }
}
