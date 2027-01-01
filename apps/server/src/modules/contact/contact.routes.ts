import { Router } from "express";
import type { SendEmailOptions } from "../../lib/email.js";
import type { createAuthMiddleware } from "../../middleware/auth.js";
import { submitSupportTicket } from "./contact.service.js";

export interface ContactRouterOptions {
  auth: ReturnType<typeof createAuthMiddleware>;
  sendEmailFn?: (opts: SendEmailOptions) => Promise<unknown>;
}

export function createContactRouter({ auth, sendEmailFn }: ContactRouterOptions) {
  const router = Router();

  router.post("/", async (req, res) => {
    const user = await auth.resolveUser(req);
    if (!user) {
      res.status(401).json({
        success: false,
        message: "Please login first",
      });
      return;
    }

    try {
      const result = await submitSupportTicket({
        user,
        body: req.body || {},
        sendEmailFn,
      });
      res.status(200).json(result);
    } catch (error) {
      console.error(error);
      res.status(500).json({
        success: false,
        message: "Something went wrong. Please try again.",
      });
    }
  });

  return router;
}
