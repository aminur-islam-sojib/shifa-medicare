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
const SECRET = "phase2-admin-test-secret";

if (!DB_NAME.toLowerCase().includes("test")) {
  throw new Error(`Refusing to run tests against non-test DB: ${DB_NAME}`);
}

describe("Phase 2: admin HTTP module (Express + MongoDB)", () => {
  let server: Server;
  let baseUrl: string;
  let mongo: MongoClient;
  const adminId = new ObjectId();
  const patientId = new ObjectId();
  const doctorId = new ObjectId();
  let adminCookie = "";
  let patientCookie = "";

  beforeAll(async () => {
    mongo = new MongoClient(MONGO_URI);
    await mongo.connect();
    const db = mongo.db(DB_NAME);
    await Promise.all([
      db.collection("users").deleteMany({}),
      db.collection("doctors").deleteMany({}),
      db.collection("appointments").deleteMany({}),
      db.collection("adminSettings").deleteMany({}),
    ]);
    await db.collection("users").insertMany([
      { _id: adminId, fullName: "Admin", email: "admin@test.local", role: "admin" },
      { _id: patientId, fullName: "Jane", email: "jane@test.local", role: "patient" },
    ]);
    await db.collection("doctors").insertOne({
      _id: doctorId,
      fullName: "Dr. Pending",
      email: "pending@test.local",
      password: "hashed",
      approvalStatus: "pending",
      status: "pending",
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await db.collection("appointments").insertOne({
      appointmentId: "SHF-TEST-00001",
      patient: patientId,
      doctor: doctorId,
      status: "Confirmed",
      paymentStatus: "paid",
      payment: { transactionId: "test-tran", amount: 1000 },
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const app = createApp({
      env: loadEnv({
        NODE_ENV: "test",
        PORT: "4000",
        NEXTAUTH_SECRET: SECRET,
        MONGO_URI,
        DB_NAME,
      }),
    });
    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", () => resolve());
    });
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    adminCookie = `next-auth.session-token=${await encode({
      token: { id: adminId.toString(), email: "admin@test.local", name: "Admin", role: "admin" },
      secret: SECRET,
    })}`;
    patientCookie = `next-auth.session-token=${await encode({
      token: { id: patientId.toString(), email: "jane@test.local", name: "Jane", role: "patient" },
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

  it("requires admin role for HTTP surfaces", async () => {
    const endpoints = [
      "/api/admin/analytics/overview",
      "/api/admin/appointments",
      "/api/admin/approve-doctor",
      "/api/admin/settings/integrations-health",
    ];
    for (const endpoint of endpoints) {
      expect((await fetch(`${baseUrl}${endpoint}`)).status).toBe(401);
      expect(
        (
          await fetch(`${baseUrl}${endpoint}`, {
            headers: { cookie: patientCookie },
          })
        ).status,
      ).toBe(403);
    }
  });

  it("returns analytics, appointments, and doctor approvals", async () => {
    const analytics = await fetch(`${baseUrl}/api/admin/analytics/overview?range=30d`, {
      headers: { cookie: adminCookie },
    });
    expect(analytics.status).toBe(200);
    const analyticsBody = await analytics.json();
    expect(analyticsBody.success).toBe(true);
    expect(analyticsBody.data.kpis.totalTransactions).toBe(1);

    const appointments = await fetch(`${baseUrl}/api/admin/appointments`, {
      headers: { cookie: adminCookie },
    });
    expect(appointments.status).toBe(200);
    expect((await appointments.json()).data).toHaveLength(1);

    const approvals = await fetch(`${baseUrl}/api/admin/approve-doctor?status=pending`, {
      headers: { cookie: adminCookie },
    });
    expect(approvals.status).toBe(200);
    expect((await approvals.json()).data).toHaveLength(1);
  });

  it("approves a doctor and reports integrations health", async () => {
    const approval = await fetch(`${baseUrl}/api/admin/approve-doctor`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: adminCookie },
      body: JSON.stringify({ doctorId: doctorId.toString(), action: "approve" }),
    });
    expect(approval.status).toBe(200);

    const health = await fetch(`${baseUrl}/api/admin/settings/integrations-health`, {
      headers: { cookie: adminCookie },
    });
    expect(health.status).toBe(200);
  });

  it("returns patient, doctor, profile, settings, and reports dashboards", async () => {
    const endpoints = [
      "/api/admin/patients",
      "/api/admin/doctors",
      "/api/admin/profile",
      "/api/admin/settings",
      "/api/admin/reports?range=mtd",
    ];
    for (const endpoint of endpoints) {
      const response = await fetch(`${baseUrl}${endpoint}`, {
        headers: { cookie: adminCookie },
      });
      expect(response.status).toBe(200);
      expect((await response.json()).success).toBe(true);
    }

    const settingsPatch = await fetch(
      `${baseUrl}/api/admin/settings/featureFlags`,
      {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          cookie: adminCookie,
        },
        body: JSON.stringify({
          flags: { enableVideoConsultation: false },
        }),
      },
    );
    expect(settingsPatch.status).toBe(200);
  });
});
