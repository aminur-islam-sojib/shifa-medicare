import { createApp } from "./app.js";
import { loadEnv } from "./config/env.js";
import { closePostgres } from "./db/postgres.js";
import { startBackgroundJobs } from "./jobs/scheduler.js";
const env = loadEnv();
const app = createApp({ env });
const jobsEnabled = env.BACKGROUND_JOBS_ENABLED ?? env.NODE_ENV !== "test";
const jobs = jobsEnabled && env.DATABASE_URL ? startBackgroundJobs() : null;
const host = process.env.HOST || "127.0.0.1";
const server = app.listen(env.PORT, host, () => {
    console.log(`[shifa-server] listening on http://${host}:${env.PORT} (${env.NODE_ENV})`);
});
for (const signal of ["SIGINT", "SIGTERM"]) {
    process.on(signal, () => {
        jobs?.stop();
        server.close(async () => {
            await closePostgres().catch(() => undefined);
            process.exit(0);
        });
    });
}
//# sourceMappingURL=index.js.map