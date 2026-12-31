import { createApp } from "./app.js";
import { loadEnv } from "./config/env.js";
import { closeMongo } from "./db/mongo.js";
import { closePostgres } from "./db/postgres.js";

const env = loadEnv();
const app = createApp({ env });

const host = process.env.HOST || "127.0.0.1";
const server = app.listen(env.PORT, host, () => {
  console.log(
    `[shifa-server] listening on http://${host}:${env.PORT} (${env.NODE_ENV})`,
  );
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close(async () => {
      await Promise.all([
        closeMongo().catch(() => undefined),
        closePostgres().catch(() => undefined),
      ]);
      process.exit(0);
    });
  });
}
