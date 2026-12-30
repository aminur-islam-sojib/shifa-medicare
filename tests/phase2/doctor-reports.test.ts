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
const SECRET = "phase2-doctor-reports-test-secret";

if (!DB_NAME.toLowerCase().includes("test")) {
  throw new Error(`Refusing to run tests against non-test DB: ${DB_NAME}`);
}

describe("Phase 2: doctor reports module (Express + MongoDB)", () => {
  let server: Server;
  let baseUrl: string;
  let mongo: MongoClient;
  const doctorUserId = new ObjectId();
  const doctorId = new ObjectId();
  const patientId = new ObjectId();
  let doctorCookie = "";
  let patientCookie = "";

  beforeAll(async () => {
    mongo = new MongoClient(MONGO_URI);
    await mongo.connect();
    const db = mongo.db(DB_NAME);
    await Promise.all([
      db.collection("appointments").deleteMany({}),
      db.collection("users").deleteMany({}),
    ]);
    await db.collection("users").insertMany([
      {
        _id: doctorUserId,
        fullName: "Dr. Alice",
        email: "alice@test.local",
        role: "doctor",
        doctorId,
      },
      {
        _id: patientId,
        fullName: "Jane Patient",
        email: "jane@test.local",
        role: "patient",
      },
    ]);
    await db.collection("appointments").insertMany([
      {
        patient: patientId,
        doctor: doctorId,
        appointmentDate: new Date(),
        status: "completed",
        paymentStatus: "paid",
        payment: {
          amount: 1000,
          status: "completed",
          completedAt: new Date(),
          distribution: {
            doctorAmount: 800,
            platformAmount: 200,
          },
        },
        videoSession: { durationSeconds: 900 },
        createdAt: new Date(),
        updatedAt: new Date(),
      },
      {
        patient: patientId,
        doctor: doctorId,
        appointmentDate: new Date(),
        status: "Cancelled",
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);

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
    doctorCookie = `next-auth.session-token=${await encode({
      token: {
        id: doctorUserId.toString(),
        email: "alice@test.local",
        name: "Dr. Alice",
        role: "doctor",
        doctorId: doctorId.toString(),
      },
      secret: SECRET,
    })}`;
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

  it("requires doctor role", async () => {
    const unauth = await fetch(`${baseUrl}/api/doctor/reports/overview`);
    expect(unauth.status).toBe(401);

    const wrongRole = await fetch(`${baseUrl}/api/doctor/reports/overview`, {
      headers: { cookie: patientCookie },
    });
    expect(wrongRole.status).toBe(403);
  });

  it("returns overview and trend aggregations", async () => {
    const overview = await fetch(
      `${baseUrl}/api/doctor/reports/overview?range=30d`,
      { headers: { cookie: doctorCookie } },
    );
    expect(overview.status).toBe(200);
    const overviewBody = await overview.json();
    expect(overviewBody.data.totalAppointments).toBe(2);
    expect(overviewBody.data.completed).toBe(1);

    const trends = await fetch(
      `${baseUrl}/api/doctor/reports/trends?range=7d`,
      { headers: { cookie: doctorCookie } },
    );
    expect(trends.status).toBe(200);
    expect((await trends.json()).data.items).toHaveLength(7);
  });

  it("returns earnings, status, duration, and top-patient reports", async () => {
    const endpoints = [
      "earnings",
      "status-distribution",
      "duration",
      "top-patients",
    ];
    for (const endpoint of endpoints) {
      const response = await fetch(
        `${baseUrl}/api/doctor/reports/${endpoint}?range=30d`,
        { headers: { cookie: doctorCookie } },
      );
      expect(response.status).toBe(200);
      expect((await response.json()).success).toBe(true);
    }
  });
});
