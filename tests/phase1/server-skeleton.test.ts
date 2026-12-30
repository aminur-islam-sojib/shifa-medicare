import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { encode } from "next-auth/jwt";
import { z } from "zod";
import { loadEnv } from "../../server/src/config/env.js";
import { createApp } from "../../server/src/app.js";
import { HttpError } from "../../server/src/middleware/error-handler.js";

const TEST_SECRET = "phase1-test-nextauth-secret";

async function makeCookie(
  payload: {
    id: string;
    email: string;
    name: string;
    role: "patient" | "doctor" | "admin" | "ambulance_provider";
  },
  secret = TEST_SECRET,
) {
  const token = await encode({ token: payload, secret });
  return `next-auth.session-token=${token}`;
}

describe("Phase 1 server skeleton", () => {
  let server: Server;
  let baseUrl: string;

  beforeAll(async () => {
    const env = loadEnv({
      NODE_ENV: "test",
      PORT: "4000",
      NEXTAUTH_SECRET: TEST_SECRET,
      RATE_LIMIT_WINDOW_MS: "60000",
      RATE_LIMIT_MAX: "50",
    });

    const app = createApp({
      env,
      registerRoutes(appInstance) {
        appInstance.get("/api/_test/http-error", () => {
          throw new HttpError(418, "Teapot");
        });
        appInstance.post("/api/_test/zod-error", (req) => {
          z.object({ email: z.string().email() }).parse(req.body);
        });
        appInstance.get("/api/_test/crash", () => {
          throw new Error("boom");
        });
      },
    });

    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", () => resolve());
    });
    const addr = server.address() as AddressInfo;
    baseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    if (!server) return;
    await new Promise<void>((resolve, reject) => {
      server.close((err) => (err ? reject(err) : resolve()));
    });
  });

  it("loadEnv rejects missing NEXTAUTH_SECRET", () => {
    expect(() => loadEnv({ NODE_ENV: "test" })).toThrow(/NEXTAUTH_SECRET/);
  });

  it("GET /health and /api/health return 200 healthy", async () => {
    for (const path of ["/health", "/api/health"]) {
      const res = await fetch(`${baseUrl}${path}`);
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.status).toBe("healthy");
      expect(body.service).toBe("shifa-server");
    }
  });

  it("GET /api/_server/me returns 401 without session cookie", async () => {
    const res = await fetch(`${baseUrl}/api/_server/me`);
    expect(res.status).toBe(401);
  });

  it("GET /api/_server/me returns 401 with cookie signed by wrong secret", async () => {
    const cookie = await makeCookie(
      {
        id: "user-1",
        email: "patient@test.local",
        name: "Patient",
        role: "patient",
      },
      "wrong-secret",
    );
    const res = await fetch(`${baseUrl}/api/_server/me`, {
      headers: { cookie },
    });
    expect(res.status).toBe(401);
  });

  it("GET /api/_server/me returns 200 with valid NextAuth v4 session cookie", async () => {
    const cookie = await makeCookie({
      id: "user-1",
      email: "patient@test.local",
      name: "Patient",
      role: "patient",
    });
    const res = await fetch(`${baseUrl}/api/_server/me`, {
      headers: { cookie },
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.user.id).toBe("user-1");
    expect(body.user.role).toBe("patient");
  });

  it("GET /api/_server/admin-only returns 401 unauth, 403 patient, 200 admin", async () => {
    const unauth = await fetch(`${baseUrl}/api/_server/admin-only`);
    expect(unauth.status).toBe(401);

    const patientCookie = await makeCookie({
      id: "user-1",
      email: "patient@test.local",
      name: "Patient",
      role: "patient",
    });
    const forbidden = await fetch(`${baseUrl}/api/_server/admin-only`, {
      headers: { cookie: patientCookie },
    });
    expect(forbidden.status).toBe(403);

    const adminCookie = await makeCookie({
      id: "admin-1",
      email: "admin@test.local",
      name: "Admin",
      role: "admin",
    });
    const ok = await fetch(`${baseUrl}/api/_server/admin-only`, {
      headers: { cookie: adminCookie },
    });
    expect(ok.status).toBe(200);
    const body = await ok.json();
    expect(body.user.role).toBe("admin");
  });

  it("central error handler formats HttpError, ZodError, and unexpected errors", async () => {
    const teapot = await fetch(`${baseUrl}/api/_test/http-error`);
    expect(teapot.status).toBe(418);
    expect(await teapot.json()).toEqual({ error: "Teapot" });

    const invalid = await fetch(`${baseUrl}/api/_test/zod-error`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "bad" }),
    });
    expect(invalid.status).toBe(400);
    const invalidBody = await invalid.json();
    expect(invalidBody.error).toBe("Validation failed");

    const crash = await fetch(`${baseUrl}/api/_test/crash`);
    expect(crash.status).toBe(500);
    expect(await crash.json()).toEqual({ error: "Internal server error" });
  });

  it("rate limiter returns 429 once limit is exceeded", async () => {
    const limitedApp = createApp({
      env: loadEnv({
        NODE_ENV: "test",
        PORT: "4000",
        NEXTAUTH_SECRET: TEST_SECRET,
        RATE_LIMIT_WINDOW_MS: "60000",
        RATE_LIMIT_MAX: "2",
      }),
    });

    const limitedServer = await new Promise<Server>((resolve) => {
      const s = limitedApp.listen(0, "127.0.0.1", () => resolve(s));
    });
    const url = `http://127.0.0.1:${(limitedServer.address() as AddressInfo).port}`;

    try {
      expect((await fetch(`${url}/api/health`)).status).toBe(200);
      expect((await fetch(`${url}/api/health`)).status).toBe(200);
      const blocked = await fetch(`${url}/api/health`);
      expect(blocked.status).toBe(429);
      expect(blocked.headers.get("retry-after")).toBeTruthy();
    } finally {
      await new Promise<void>((resolve, reject) => {
        limitedServer.close((err) => (err ? reject(err) : resolve()));
      });
    }
  });
});
