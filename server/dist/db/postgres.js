import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import * as schema from "./schema/index.js";
let pool = null;
let dbInstance = null;
export function configurePostgres(env) {
    if (!env.DATABASE_URL)
        return;
    if (!pool) {
        pool = new Pool({
            connectionString: env.DATABASE_URL,
            max: 15,
            idleTimeoutMillis: 30_000,
        });
        dbInstance = drizzle(pool, { schema });
    }
}
export function getPg() {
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
    if (!pool)
        return;
    await pool.end();
    pool = null;
    dbInstance = null;
}
//# sourceMappingURL=postgres.js.map