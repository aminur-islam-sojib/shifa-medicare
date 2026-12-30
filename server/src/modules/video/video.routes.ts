import { Router, type Response } from "express";
import type { createAuthMiddleware } from "../../middleware/auth.js";
import type { Env } from "../../config/env.js";
import { HttpError } from "../../middleware/error-handler.js";
import {
  createVideoToken,
  handleStreamWebhookEvent,
  markNoShowAppointments,
  validateStreamWebhookSignature,
} from "./video.service.js";
import {
  generateVideoToken,
  getStreamApiKey,
  getStreamServerClient,
} from "./stream.js";

const DEMO_CALL_ID = "demo_consultation_test";

export function createVideoRouter(
  auth: ReturnType<typeof createAuthMiddleware>,
  env: Env,
) {
  const router = Router();

  router.post("/token", auth.requireAuth, async (req, res) => {
    try {
      const appointmentId =
        typeof req.body?.appointmentId === "string"
          ? req.body.appointmentId
          : "";
      const result = await createVideoToken(env, req.user!, appointmentId);
      res.status(200).json(result);
    } catch (error) {
      if (error instanceof HttpError) {
        res.status(error.status).json({ error: error.message });
        return;
      }
      console.error("POST /api/video/token failed:", error);
      res.status(500).json({
        error:
          env.NODE_ENV !== "production" && error instanceof Error
            ? error.message
            : "Internal server error",
      });
    }
  });

  router.post("/no-show", async (req, res) => {
    try {
      if (!env.CRON_SECRET) {
        res.status(500).json({ error: "CRON_SECRET is not configured" });
        return;
      }
      if (req.headers.authorization !== `Bearer ${env.CRON_SECRET}`) {
        res.status(401).json({ error: "Unauthorized" });
        return;
      }
      const updated = await markNoShowAppointments();
      res.status(200).json({ ok: true, updated });
    } catch (error) {
      console.error("POST /api/video/no-show failed:", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  router.post("/webhook", async (req, res) => {
    try {
      const rawBody = Buffer.isBuffer(req.body)
        ? req.body.toString("utf8")
        : typeof req.body === "string"
          ? req.body
          : JSON.stringify(req.body || {});
      const signature =
        (req.headers["x-signature"] as string | undefined) ||
        (req.headers["stream-signature"] as string | undefined) ||
        (req.headers["x-stream-signature"] as string | undefined) ||
        (req.headers["x-signature-256"] as string | undefined) ||
        null;
      if (!validateStreamWebhookSignature(env, rawBody, signature)) {
        res.status(401).json({ error: "Invalid signature" });
        return;
      }
      const event = JSON.parse(rawBody);
      const result = await handleStreamWebhookEvent(event);
      res.status(200).json({ ok: true, result });
    } catch (error) {
      console.error("POST /api/video/webhook failed:", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  router.post("/demo", auth.requireAuth, async (req, res) => {
    try {
      const action =
        typeof req.body?.action === "string" ? req.body.action : "";
      if (action === "init") {
        const streamClient = getStreamServerClient(env) as any;
        const call = streamClient.video.call("default", DEMO_CALL_ID);
        try {
          await call.getOrCreate({
            data: {
              created_by_id: req.user!.id,
              members: [{ user_id: req.user!.id }],
              custom: { demo: true, createdAt: new Date().toISOString() },
            },
          });
        } catch (error) {
          console.log(
            "Demo call already exists or error creating:",
            error instanceof Error ? error.message : String(error),
          );
        }
        res.status(200).json({
          callId: DEMO_CALL_ID,
          message: "Demo call initialized",
        });
        return;
      }
      if (action === "join") {
        res.status(200).json({
          apiKey: getStreamApiKey(env),
          token: generateVideoToken(env, req.user!.id),
          callId: DEMO_CALL_ID,
          userId: req.user!.id,
          userName: req.user!.name,
          userRole: req.user!.role,
        });
        return;
      }
      res.status(400).json({ error: "Invalid action" });
    } catch (error) {
      console.error("POST /api/video/demo failed:", error);
      res.status(500).json({ error: "Internal server error" });
    }
  });

  router.get("/demo", auth.requireAuth, async (req, res) => {
    res.status(200).json({
      callId: DEMO_CALL_ID,
      user: {
        id: req.user!.id,
        name: req.user!.name,
        role: req.user!.role,
      },
    });
  });

  return router;
}
