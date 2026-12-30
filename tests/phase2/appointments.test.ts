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
const SECRET = "phase2-appointments-test-secret";

if (!DB_NAME.toLowerCase().includes("test")) {
  throw new Error(`Refusing to run tests against non-test DB: ${DB_NAME}`);
}

describe("Phase 2: appointment module (Express + MongoDB)", () => {
  let server: Server;
  let baseUrl: string;
  let mongo: MongoClient;
  const patientId = new ObjectId();
  const doctorUserId = new ObjectId();
  const doctorId = new ObjectId();
  let patientCookie = "";
  let doctorCookie = "";

  beforeAll(async () => {
    mongo = new MongoClient(MONGO_URI);
    await mongo.connect();
    const db = mongo.db(DB_NAME);
    await Promise.all([
      db.collection("users").deleteMany({}),
      db.collection("doctors").deleteMany({}),
      db.collection("doctorAvailabilities").deleteMany({}),
      db.collection("appointments").deleteMany({}),
      db.collection("followUps").deleteMany({}),
      db.collection("counters").deleteMany({}),
    ]);

    const now = new Date();
    await db.collection("users").insertMany([
      {
        _id: patientId,
        fullName: "Jane Patient",
        email: "jane@test.local",
        role: "patient",
        status: "active",
      },
      {
        _id: doctorUserId,
        fullName: "Dr. Alice",
        email: "alice@test.local",
        role: "doctor",
        doctorId,
        status: "active",
      },
    ]);
    await db.collection("doctors").insertOne({
      _id: doctorId,
      fullName: "Dr. Alice",
      specialization: "Cardiology",
      status: "approved",
      consultationFee: 1000,
    });

    const future = new Date();
    future.setUTCDate(future.getUTCDate() + 3);
    future.setUTCHours(10, 0, 0, 0);
    await db.collection("doctorAvailabilities").insertOne({
      doctorId,
      dayOfWeek: future.getUTCDay(),
      isActive: true,
      startTime: "09:00",
      endTime: "12:00",
      slotDuration: 30,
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

    patientCookie = `next-auth.session-token=${await encode({
      token: {
        id: patientId.toString(),
        email: "jane@test.local",
        name: "Jane Patient",
        role: "patient",
      },
      secret: SECRET,
    })}`;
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

  it("creates an appointment and enforces auth", async () => {
    const future = new Date();
    future.setUTCDate(future.getUTCDate() + 3);
    future.setUTCHours(10, 0, 0, 0);

    const unauth = await fetch(`${baseUrl}/api/appointments`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        doctor: doctorId.toString(),
        appointmentDate: future.toISOString(),
        consultationType: "video",
      }),
    });
    expect(unAuthStatus(unauth)).toBe(401);

    const created = await fetch(`${baseUrl}/api/appointments`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        cookie: patientCookie,
      },
      body: JSON.stringify({
        doctor: doctorId.toString(),
        appointmentDate: future.toISOString(),
        consultationType: "video",
        symptoms: "Headache",
      }),
    });
    expect(created.status).toBe(200);
    const body = await created.json();
    expect(body.appointmentId).toMatch(/^SHF-\d{8}-\d{5}$/);
  });

  it("supports doctor detail, follow-up, completion, and patient reads", async () => {
    const db = mongo.db(DB_NAME);
    const future = new Date();
    future.setUTCDate(future.getUTCDate() + 2);
    future.setUTCHours(11, 0, 0, 0);
    const appointmentId = new ObjectId();
    await db.collection("appointments").insertOne({
      _id: appointmentId,
      appointmentId: "SHF-TEST-00001",
      patient: patientId,
      doctor: doctorId,
      appointmentDate: future,
      status: "Confirmed",
      paymentStatus: "paid",
      consultationType: "video",
      symptoms: "Test",
      payment: { status: "completed", amount: 1000, currency: "BDT" },
      videoSession: { provider: "stream", callId: null },
      createdAt: new Date(),
      updatedAt: new Date(),
      auditTrail: [],
    });

    const list = await fetch(`${baseUrl}/api/appointments/doctor`, {
      headers: { cookie: doctorCookie },
    });
    expect(list.status).toBe(200);
    expect((await list.json()).data.appointments.length).toBeGreaterThan(0);

    const detail = await fetch(
      `${baseUrl}/api/appointments/doctor/${appointmentId.toString()}`,
      { headers: { cookie: doctorCookie } },
    );
    expect(detail.status).toBe(200);

    const followUp = await fetch(
      `${baseUrl}/api/appointments/${appointmentId.toString()}/follow-up`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: doctorCookie,
        },
        body: JSON.stringify({
          instructions: "Rest",
          notes: "Review after 7 days",
          priority: "routine",
        }),
      },
    );
    expect(followUp.status).toBe(200);

    const complete = await fetch(
      `${baseUrl}/api/appointments/${appointmentId.toString()}/complete`,
      {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: doctorCookie,
        },
        body: JSON.stringify({ medicines: "Paracetamol", notes: "Hydrate" }),
      },
    );
    expect(complete.status).toBe(200);

    const patientDetail = await fetch(
      `${baseUrl}/api/appointments/patient/${appointmentId.toString()}`,
      { headers: { cookie: patientCookie } },
    );
    expect(patientDetail.status).toBe(200);
  });

  it("returns patient summary and doctor patient lists", async () => {
    const summary = await fetch(
      `${baseUrl}/api/appointments/patient/counts`,
      { headers: { cookie: patientCookie } },
    );
    expect(summary.status).toBe(200);

    const patients = await fetch(
      `${baseUrl}/api/appointments/doctor/patients`,
      { headers: { cookie: doctorCookie } },
    );
    expect(patients.status).toBe(200);
  });
});

function unAuthStatus(response: Response) {
  return response.status;
}
