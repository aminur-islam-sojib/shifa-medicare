import { createApp } from "./app.js";
import { loadEnv } from "./config/env.js";
import { closeMongo } from "./db/mongo.js";

const env = loadEnv();
const app = createApp({ env });

const server = app.listen(env.PORT, "127.0.0.1", () => {
  console.log(
    `[shifa-server] listening on http://127.0.0.1:${env.PORT} (${env.NODE_ENV})`,
  );
});

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => {
    server.close(async () => {
      await closeMongo().catch(() => undefined);
      process.exit(0);
    });
  });
}
