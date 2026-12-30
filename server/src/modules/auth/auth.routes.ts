import { Router } from "express";
import type { SendEmailOptions } from "../../lib/email.js";
import {
  forgotPassword,
  loginWithCredentials,
  registerUser,
  resetPassword,
  verifyEmail,
} from "./auth.service.js";

export function createAuthRouter(
  sendEmailFn?: (opts: SendEmailOptions) => Promise<unknown>,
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

  return router;
}
