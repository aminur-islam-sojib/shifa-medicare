import express, { type Express } from "express";
import type { Env } from "./config/env.js";
import { configureMongo } from "./db/mongo.js";
import type { SendEmailOptions } from "./lib/email.js";
import { createAuthMiddleware } from "./middleware/auth.js";
import { errorHandler, notFoundHandler } from "./middleware/error-handler.js";
import { createRateLimiter } from "./middleware/rate-limit.js";
import { createAuthRouter } from "./modules/auth/auth.routes.js";
import { createAppointmentsRouter } from "./modules/appointments/appointments.routes.js";
import { createBlogRouter } from "./modules/blog/blog.routes.js";
import { createContactRouter } from "./modules/contact/contact.routes.js";
import { createDoctorProfileRouter } from "./modules/doctors/doctor-profile.routes.js";
import { createDoctorsRouter } from "./modules/doctors/doctors.routes.js";
import { createSlotsRouter } from "./modules/doctors/slots.routes.js";
import {
  createProfileRouter,
  createUsersProfileRouter,
} from "./modules/user/user.routes.js";
import { createHealthRouter } from "./routes/health.js";

export interface AppDependencies {
  env: Env;
  sendEmailFn?: (opts: SendEmailOptions) => Promise<unknown>;
  registerRoutes?: (
    app: Express,
    auth: ReturnType<typeof createAuthMiddleware>,
  ) => void;
}

export function createApp({
  env,
  sendEmailFn,
  registerRoutes,
}: AppDependencies): Express {
  configureMongo(env);
  const app = express();
  const auth = createAuthMiddleware(env.NEXTAUTH_SECRET);

  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  // Basic rate limiting across /api
  app.use(
    "/api",
    createRateLimiter({
      windowMs: env.RATE_LIMIT_WINDOW_MS,
      maxRequests: env.RATE_LIMIT_MAX,
    }),
  );

  // CORS for direct browser calls when needed (Next.js rewrites are same-origin)
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && origin === env.CORS_ORIGIN) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Access-Control-Allow-Credentials", "true");
      res.setHeader(
        "Access-Control-Allow-Headers",
        "Content-Type, Authorization",
      );
      res.setHeader(
        "Access-Control-Allow-Methods",
        "GET, POST, PUT, PATCH, DELETE, OPTIONS",
      );
    }
    if (req.method === "OPTIONS") {
      res.status(204).end();
      return;
    }
    next();
  });

  app.use(express.json({ limit: "2mb" }));
  app.use(express.urlencoded({ extended: true }));

  app.use("/health", createHealthRouter(env));
  app.use("/api/health", createHealthRouter(env));
  app.use("/api/auth", createAuthRouter(sendEmailFn));
  app.use("/api/appointments", createAppointmentsRouter(auth));
  app.use("/api/blogs", createBlogRouter());
  app.use("/api/contact", createContactRouter({ auth, sendEmailFn }));
  app.use("/api/doctors", createDoctorsRouter(auth));
  app.use("/api/slots", createSlotsRouter());
  app.use("/api/doctor/profile", createDoctorProfileRouter(auth));
  app.use("/api/users/profile", createUsersProfileRouter(auth));
  app.use("/api/profile", createProfileRouter(auth));

  // Role-check probe route for Phase 1 smoke verification of 401/403/200
  app.get("/api/_server/me", auth.requireAuth, (req, res) => {
    res.status(200).json({ ok: true, user: req.user });
  });
  app.get(
    "/api/_server/admin-only",
    auth.requireRole("admin"),
    (req, res) => {
      res.status(200).json({ ok: true, user: req.user });
    },
  );

  if (registerRoutes) {
    registerRoutes(app, auth);
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
