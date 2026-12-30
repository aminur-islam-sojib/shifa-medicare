import { Router } from "express";
import type { Env } from "../config/env.js";

export function createHealthRouter(env: Env) {
  const router = Router();

  router.get("/", (_req, res) => {
    const memory = process.memoryUsage();
    res.setHeader("Cache-Control", "no-store");
    res.status(200).json({
      status: "healthy",
      service: "shifa-server",
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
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
