import crypto from "node:crypto";
import { Router, type NextFunction, type Request, type Response } from "express";
import type { SendEmailOptions } from "../../lib/email.js";
import {
  forgotPassword,
  internalCredentialsLogin,
  internalEnsureOAuthUser,
  internalFindUserByEmail,
  loginWithCredentials,
  registerUser,
  resetPassword,
  verifyEmail,
} from "./auth.service.js";

function verifyInternalSecret(expectedSecret: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    const provided = String(req.headers["x-internal-secret"] || "");
    const left = Buffer.from(provided);
    const right = Buffer.from(expectedSecret);
    if (!provided || left.length !== right.length || !crypto.timingSafeEqual(left, right)) {
      res.status(401).json({ error: "Unauthorized" });
      return;
    }
    next();
  };
}

export function createAuthRouter(
  sendEmailFn?: (opts: SendEmailOptions) => Promise<unknown>,
  internalSecret?: string,
) {
  const router = Router();

  router.post("/register", async (req, res) => {
    const result = await registerUser(req.body, sendEmailFn);
    res.status(result.status).json(result.body);
  });

  router.post("/login", async (req, res) => {
    const result = await loginWithCredentials(req.body);
    res.status(result.status).json(result.body);
  });

  router.post("/verify-email", async (req, res) => {
    const result = await verifyEmail(req.body);
    res.status(result.status).json(result.body);
  });

  router.post("/forgot-password", async (req, res) => {
    const result = await forgotPassword(req.body, sendEmailFn);
    res.status(result.status).json(result.body);
  });

  router.post("/reset-password", async (req, res) => {
    const result = await resetPassword(req.body);
    res.status(result.status).json(result.body);
  });

  router.post("/google-login", (_req, res) => {
    res.status(410).json({
      error:
        "This endpoint is deprecated. All authentication must flow through NextAuth handlers.",
    });
  });

  if (internalSecret) {
    const requireInternal = verifyInternalSecret(internalSecret);

    router.post("/internal/credentials", requireInternal, async (req, res) => {
      const result = await internalCredentialsLogin(req.body);
      res.status(result.status).json(result.body);
    });

    router.post("/internal/user-by-email", requireInternal, async (req, res) => {
      const result = await internalFindUserByEmail(req.body);
      res.status(result.status).json(result.body);
    });

    router.post("/internal/oauth-user", requireInternal, async (req, res) => {
      const result = await internalEnsureOAuthUser(req.body);
      res.status(result.status).json(result.body);
    });
  }

  return router;
}
