import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { MongoClient } from "mongodb";
import { loadEnv } from "../../server/src/config/env.js";
import { createApp } from "../../server/src/app.js";
import { closeMongo } from "../../server/src/db/mongo.js";

const MONGO_URI = process.env.TEST_MONGO_URI || "mongodb://127.0.0.1:27018";
const DB_NAME = process.env.TEST_DB_NAME || "shifa_test";

if (!DB_NAME.toLowerCase().includes("test")) {
  throw new Error(`Refusing to run tests against non-test DB: ${DB_NAME}`);
}

describe("Phase 2: auth module (Express + MongoDB)", () => {
  let server: Server;
  let baseUrl: string;
  let mongo: MongoClient;
  const sentEmails: Array<{ to: string; subject: string; html: string }> = [];

  beforeAll(async () => {
    mongo = new MongoClient(MONGO_URI);
    await mongo.connect();
    const db = mongo.db(DB_NAME);
    await Promise.all([
      db.collection("users").deleteMany({}),
      db.collection("emailVerifications").deleteMany({}),
    ]);

    const app = createApp({
      env: loadEnv({
        NODE_ENV: "test",
        PORT: "4000",
        NEXTAUTH_SECRET: "phase2-auth-test-secret",
        MONGO_URI,
        DB_NAME,
      }),
      sendEmailFn: async (opts) => {
        sentEmails.push(opts);
      },
    });

    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", () => resolve());
    });
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }
    await closeMongo();
    await mongo?.close();
  });

  it("registers a user, rejects duplicate, and verifies OTP", async () => {
    const res = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        fullName: "Auth Tester",
        email: "auth@test.local",
        password: "Password123!",
        role: "patient",
      }),
    });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.requiresVerification).toBe(true);

    const dup = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        fullName: "Auth Tester",
        email: "auth@test.local",
        password: "Password123!",
      }),
    });
    expect(dup.status).toBe(400);

    const otpEmail = sentEmails.find((e) => e.subject === "Verify your email");
    const otpMatch = otpEmail?.html.match(/\b(\d{6})\b/);
    expect(otpMatch?.[1]).toBeTruthy();

    const verifyRes = await fetch(`${baseUrl}/api/auth/verify-email`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "auth@test.local",
        otp: otpMatch![1],
      }),
    });
    expect(verifyRes.status).toBe(200);
    expect((await verifyRes.json()).verified).toBe(true);
  });

  it("logs in with valid password and rejects invalid password", async () => {
    const bad = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "auth@test.local", password: "wrong" }),
    });
    expect(bad.status).toBe(401);

    const ok = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "auth@test.local",
        password: "Password123!",
      }),
    });
    expect(ok.status).toBe(200);
    expect((await ok.json()).message).toBe("Login successful");
  });

  it("resets password via forgot-password token", async () => {
    const forgot = await fetch(`${baseUrl}/api/auth/forgot-password`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: "auth@test.local" }),
    });
    expect(forgot.status).toBe(200);

    const resetEmail = sentEmails.find(
      (e) => e.subject === "Reset Your Password",
    );
    const tokenMatch = resetEmail?.html.match(/token=([a-f0-9]{64})/);
    expect(tokenMatch?.[1]).toBeTruthy();

    const reset = await fetch(`${baseUrl}/api/auth/reset-password`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        token: tokenMatch![1],
        newPassword: "NewPassword456!",
      }),
    });
    expect(reset.status).toBe(200);

    const loginNew = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        email: "auth@test.local",
        password: "NewPassword456!",
      }),
    });
    expect(loginNew.status).toBe(200);
  });

  it("POST /api/auth/google-login returns 410 deprecated", async () => {
    const res = await fetch(`${baseUrl}/api/auth/google-login`, {
      method: "POST",
    });
    expect(res.status).toBe(410);
  });
});
