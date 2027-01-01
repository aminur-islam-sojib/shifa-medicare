import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import type { Env } from "../config/env.js";
import * as schema from "./schema/index.js";

let pool: Pool | null = null;
let dbInstance: NodePgDatabase<typeof schema> | null = null;

export function configurePostgres(env: Pick<Env, "DATABASE_URL">) {
  if (!env.DATABASE_URL) return;
  if (!pool) {
    pool = new Pool({
      connectionString: env.DATABASE_URL,
      max: 15,
      idleTimeoutMillis: 30_000,
    });
    dbInstance = drizzle(pool, { schema });
  }
}

export function getPg(): NodePgDatabase<typeof schema> {
  if (!dbInstance) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) {
      throw new Error("DATABASE_URL is not configured");
    }
    pool = new Pool({
      connectionString,
      max: 15,
      idleTimeoutMillis: 30_000,
    });
    dbInstance = drizzle(pool, { schema });
  }
  return dbInstance;
}

export async function closePostgres() {
  if (!pool) return;
  await pool.end();
  pool = null;
  dbInstance = null;
}
