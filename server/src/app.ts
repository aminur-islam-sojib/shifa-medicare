import express, { type Express } from "express";
import type { Env } from "./config/env.js";
import { configurePostgres } from "./db/postgres.js";
import type { SendEmailOptions } from "./lib/email.js";
import { createAuthMiddleware } from "./middleware/auth.js";
import { errorHandler, notFoundHandler } from "./middleware/error-handler.js";
import { createRateLimiter } from "./middleware/rate-limit.js";
import { createAuthRouter } from "./modules/auth/auth.routes.js";
import { createAppointmentsRouter } from "./modules/appointments/appointments.routes.js";
import { createPaymentRouter } from "./modules/payment/payment.routes.js";
import { createVideoRouter } from "./modules/video/video.routes.js";
import {
  createAmbulanceRouter,
  createAdminAmbulanceRouter,
} from "./modules/ambulance/ambulance.routes.js";
import { createDoctorReportsRouter } from "./modules/doctor-reports/doctor-reports.routes.js";
import { createAdminRouter } from "./modules/admin/admin.routes.js";
import { createBlogRouter } from "./modules/blog/blog.routes.js";
import { createChatRouter } from "./modules/chat/chat.routes.js";
import { createContactRouter } from "./modules/contact/contact.routes.js";
import { createGeocodeRouter } from "./modules/geocode/geocode.routes.js";
import { createHospitalsRouter } from "./modules/hospitals/hospitals.routes.js";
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

const RATE_LIMIT_SKIP_PATHS = new Set([
  "/health",
  "/payment/ipn",
  "/video/webhook",
]);

function parseAllowedOrigins(raw: string): Set<string> {
  return new Set(
    raw
      .split(",")
      .map((item) => item.trim())
      .filter(Boolean),
  );
}

export function createApp({
  env,
  sendEmailFn,
  registerRoutes,
}: AppDependencies): Express {
  configurePostgres(env);
  const app = express();
  const auth = createAuthMiddleware(env.NEXTAUTH_SECRET);
  const allowedOrigins = parseAllowedOrigins(env.CORS_ORIGIN);

  app.disable("x-powered-by");
  app.set("trust proxy", 1);

  // Scoped rate limiting across /api (health probes & signed webhooks excluded)
  app.use(
    "/api",
    createRateLimiter({
      windowMs: env.RATE_LIMIT_WINDOW_MS,
      maxRequests: env.RATE_LIMIT_MAX,
      skip: (req) => RATE_LIMIT_SKIP_PATHS.has(req.path),
    }),
  );

  app.use("/api/video/webhook", express.raw({ type: "*/*", limit: "1mb" }));

  // Configurable multi-origin CORS for direct browser calls
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader("Access-Control-Allow-Origin", origin);
      res.setHeader("Vary", "Origin");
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
  app.use(
    "/api/auth",
    createAuthRouter(sendEmailFn, env.INTERNAL_API_SECRET || env.NEXTAUTH_SECRET),
  );
  app.use("/api/appointments", createAppointmentsRouter(auth));
  app.use("/api/payment", createPaymentRouter(auth, env));
  app.use("/api/video", createVideoRouter(auth, env));
  app.use("/api/ambulance", createAmbulanceRouter(auth));
  app.use("/api/admin/ambulance", createAdminAmbulanceRouter(auth));
  app.use("/api/doctor/reports", createDoctorReportsRouter(auth));
  app.use("/api/admin", createAdminRouter(auth));
  app.use("/api/blogs", createBlogRouter());
  app.use("/api/chat", createChatRouter(env));
  app.use("/api/contact", createContactRouter({ auth, sendEmailFn }));
  app.use("/api/geocode", createGeocodeRouter(env));
  app.use("/api/hospitals", createHospitalsRouter(env));
  app.use("/api/doctors", createDoctorsRouter(auth));
  app.use("/api/slots", createSlotsRouter());
  app.use("/api/doctor/profile", createDoctorProfileRouter(auth));
  app.use("/api/users/profile", createUsersProfileRouter(auth));
  app.use("/api/profile", createProfileRouter(auth));

  if (registerRoutes) {
    registerRoutes(app, auth);
  }

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
