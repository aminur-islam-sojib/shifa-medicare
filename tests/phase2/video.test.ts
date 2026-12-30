import crypto from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { MongoClient, ObjectId } from "mongodb";
import { encode } from "next-auth/jwt";
import { loadEnv } from "../../server/src/config/env.js";
import { createApp } from "../../server/src/app.js";
import { closeMongo } from "../../server/src/db/mongo.js";

const MONGO_URI = process.env.TEST_MONGO_URI || "mongodb://127.0.0.1:27018";
const DB_NAME = process.env.TEST_DB_NAME || "shifa_test";
const SECRET = "phase2-video-test-secret";
const WEBHOOK_SECRET = "phase2-stream-webhook-secret";
const CRON_SECRET = "phase2-cron-secret";

if (!DB_NAME.toLowerCase().includes("test")) {
  throw new Error(`Refusing to run tests against non-test DB: ${DB_NAME}`);
}

describe("Phase 2: video module (Express + MongoDB)", () => {
  let server: Server;
  let baseUrl: string;
  let mongo: MongoClient;
  let patientCookie = "";
  const patientId = new ObjectId();
  const doctorId = new ObjectId();
  const appointmentId = new ObjectId();

  beforeAll(async () => {
    mongo = new MongoClient(MONGO_URI);
    await mongo.connect();
    const db = mongo.db(DB_NAME);
    await Promise.all([
      db.collection("appointments").deleteMany({}),
      db.collection("users").deleteMany({}),
      db.collection("doctors").deleteMany({}),
    ]);
    await db.collection("users").insertMany([
      {
        _id: patientId,
        fullName: "Jane Patient",
        email: "jane@test.local",
        role: "patient",
      },
      {
        fullName: "Dr. Alice",
        email: "alice@test.local",
        role: "doctor",
        doctorId,
      },
    ]);
    await db.collection("doctors").insertOne({
      _id: doctorId,
      fullName: "Dr. Alice",
      email: "alice@test.local",
    });
    await db.collection("appointments").insertOne({
      _id: appointmentId,
      appointmentId: "SHF-TEST-VIDEO",
      patient: patientId,
      doctor: doctorId,
      appointmentDate: new Date(Date.now() - 30 * 60 * 1000),
      status: "Confirmed",
      paymentStatus: "paid",
      consultationType: "video",
      videoSession: { provider: "stream", callId: "consultation_test" },
      auditTrail: [],
    });

    const app = createApp({
      env: loadEnv({
        NODE_ENV: "test",
        PORT: "4000",
        NEXTAUTH_SECRET: SECRET,
        MONGO_URI,
        DB_NAME,
        STREAM_API_KEY: "test-api-key",
        STREAM_SECRET: "test-stream-secret",
        STREAM_WEBHOOK_SECRET: WEBHOOK_SECRET,
        CRON_SECRET,
      }),
    });
    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", () => resolve());
    });
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    patientCookie = `next-auth.session-token=${await encode({
      token: {
        id: patientId.toString(),
        email: "jane@test.local",
        name: "Jane Patient",
        role: "patient",
      },
      secret: SECRET,
    })}`;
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

  it("requires auth for token and accepts demo auth checks", async () => {
    const unauth = await fetch(`${baseUrl}/api/video/token`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ appointmentId: appointmentId.toString() }),
    });
    expect(unAuthStatus(unauth)).toBe(401);

    const demo = await fetch(`${baseUrl}/api/video/demo`, {
      method: "GET",
      headers: { cookie: patientCookie },
    });
    expect(demo.status).toBe(200);
  });

  it("rejects bad webhook signatures and accepts a valid recording event", async () => {
    const raw = JSON.stringify({
      type: "call.recording_ready",
      call: { id: "consultation_test" },
      recording: { url: "https://example.test/recording.mp4" },
    });
    const bad = await fetch(`${baseUrl}/api/video/webhook`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-signature": "bad",
      },
      body: raw,
    });
    expect(bad.status).toBe(401);

    const signature = crypto
      .createHmac("sha256", WEBHOOK_SECRET)
      .update(raw)
      .digest("hex");
    const good = await fetch(`${baseUrl}/api/video/webhook`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-signature": signature,
      },
      body: raw,
    });
    expect(good.status).toBe(200);
  });

  it("enforces cron authorization and marks no-show appointments", async () => {
    const unauth = await fetch(`${baseUrl}/api/video/no-show`, {
      method: "POST",
    });
    expect(unauth.status).toBe(401);

    const result = await fetch(`${baseUrl}/api/video/no-show`, {
      method: "POST",
      headers: { authorization: `Bearer ${CRON_SECRET}` },
    });
    expect(result.status).toBe(200);
    const body = await result.json();
    expect(body.updated).toBeGreaterThanOrEqual(1);
  });
});

function unAuthStatus(response: Response) {
  return response.status;
}
