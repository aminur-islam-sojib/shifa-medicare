import { sql } from "drizzle-orm";
import { Router } from "express";
import { getPg } from "../db/postgres.js";
export function createHealthRouter(env) {
    const router = Router();
    router.get("/", async (_req, res) => {
        const memory = process.memoryUsage();
        let database = env.DATABASE_URL ? "connected" : "unconfigured";
        if (env.DATABASE_URL) {
            try {
                await getPg().execute(sql `select 1`);
            }
            catch {
                database = "disconnected";
            }
        }
        const healthy = database !== "disconnected";
        res.setHeader("Cache-Control", "no-store");
        res.status(healthy ? 200 : 503).json({
            status: healthy ? "healthy" : "degraded",
            service: "shifa-server",
            timestamp: new Date().toISOString(),
            uptimeSeconds: Math.floor(process.uptime()),
            database: {
                engine: "postgresql",
                status: database,
            },
            app: {
                env: env.NODE_ENV,
            },
            process: {
                pid: process.pid,
                platform: process.platform,
                nodeVersion: process.version,
            },
            memory: {
                rss: memory.rss,
                heapUsed: memory.heapUsed,
                heapTotal: memory.heapTotal,
            },
        });
    });
    return router;
}
//# sourceMappingURL=health.js.map