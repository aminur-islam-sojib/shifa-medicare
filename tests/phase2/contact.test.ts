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
const SECRET = "phase2-contact-test-secret";

if (!DB_NAME.toLowerCase().includes("test")) {
  throw new Error(`Refusing to run tests against non-test DB: ${DB_NAME}`);
}

describe("Phase 2: contact module (Express + MongoDB)", () => {
  let server: Server;
  let baseUrl: string;
  let mongo: MongoClient;
  const userId = new ObjectId();
  const sentEmails: Array<{ to: string; subject: string }> = [];
  let cookie = "";

  beforeAll(async () => {
    mongo = new MongoClient(MONGO_URI);
    await mongo.connect();
    await mongo.db(DB_NAME).collection("SupportTickets").deleteMany({});

    const env = loadEnv({
      NODE_ENV: "test",
      PORT: "4000",
      NEXTAUTH_SECRET: SECRET,
      MONGO_URI,
      DB_NAME,
    });

    const app = createApp({
      env,
      sendEmailFn: async (opts) => {
        sentEmails.push({ to: opts.to, subject: opts.subject });
      },
    });

    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", () => resolve());
    });
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;

    const token = await encode({
      token: {
        id: userId.toString(),
        email: "patient@test.local",
        name: "Test Patient",
        role: "patient",
      },
      secret: SECRET,
    });
    cookie = `next-auth.session-token=${token}`;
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

  it("POST /api/contact returns 401 with legacy shape when unauthenticated", async () => {
    const res = await fetch(`${baseUrl}/api/contact`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ subject: "Help", message: "Test" }),
    });
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({
      success: false,
      message: "Please login first",
    });
  });

  it("POST /api/contact inserts SupportTicket and sends confirmation email", async () => {
    const res = await fetch(`${baseUrl}/api/contact`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie,
      },
      body: JSON.stringify({
        name: "Test Patient",
        email: "patient@test.local",
        role: "patient",
        subject: "Billing question",
        message: "Need invoice copy",
      }),
    });

    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.ticketId).toMatch(/^SHIFA-\d{6}$/);

    const saved = await mongo
      .db(DB_NAME)
      .collection("SupportTickets")
      .findOne({ ticketId: body.ticketId });
    expect(saved).toBeTruthy();
    expect(saved?.userId.toString()).toBe(userId.toString());
    expect(saved?.status).toBe("open");
    expect(saved?.priority).toBe("normal");
    expect(sentEmails.length).toBeGreaterThanOrEqual(1);
    expect(sentEmails[0].to).toBe("patient@test.local");
  });
});
