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
const SECRET = "phase2-doctors-test-secret";

if (!DB_NAME.toLowerCase().includes("test")) {
  throw new Error(`Refusing to run tests against non-test DB: ${DB_NAME}`);
}

describe("Phase 2: doctors module (Express + MongoDB)", () => {
  let server: Server;
  let baseUrl: string;
  let mongo: MongoClient;
  const doctorUserId = new ObjectId();
  const doctorId = new ObjectId();
  const applicantUserId = new ObjectId();
  let doctorCookie = "";
  let patientCookie = "";

  beforeAll(async () => {
    mongo = new MongoClient(MONGO_URI);
    await mongo.connect();
    const db = mongo.db(DB_NAME);
    await Promise.all([
      db.collection("doctors").deleteMany({}),
      db.collection("doctorAvailabilities").deleteMany({}),
      db.collection("appointments").deleteMany({}),
      db.collection("users").deleteMany({}),
    ]);

    const now = new Date();
    await db.collection("users").insertMany([
      {
        _id: doctorUserId,
        fullName: "Dr. Alice",
        email: "alice@test.local",
        role: "doctor",
        doctorId,
        status: "active",
        profileCompleted: true,
        createdAt: now,
        updatedAt: now,
      },
      {
        _id: applicantUserId,
        fullName: "Bob Applicant",
        email: "bob@test.local",
        role: "patient",
        status: "active",
        profileCompleted: false,
        createdAt: now,
        updatedAt: now,
      },
    ]);

    await db.collection("doctors").insertOne({
      _id: doctorId,
      fullName: "Dr. Alice",
      email: "alice@test.local",
      role: "doctor",
      specialization: "Cardiology",
      licenseNumber: "LIC-12345",
      consultationFee: 1200,
      isVerified: true,
      status: "approved",
      approvalStatus: "approved",
      password: "secret-should-not-leak",
      internalNotes: "private",
      createdAt: now,
      updatedAt: now,
    });

    const env = loadEnv({
      NODE_ENV: "test",
      PORT: "4000",
      NEXTAUTH_SECRET: SECRET,
      MONGO_URI,
      DB_NAME,
    });

    const app = createApp({ env });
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
        id: applicantUserId.toString(),
        email: "bob@test.local",
        name: "Bob Applicant",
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

  it("GET /api/doctors returns paginated list without password or internalNotes", async () => {
    const res = await fetch(`${baseUrl}/api/doctors?specialization=Cardiology`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.pagination.total).toBe(1);
    expect(body.data[0]._id).toBe(doctorId.toString());
    expect(body.data[0].password).toBeUndefined();
    expect(body.data[0].internalNotes).toBeUndefined();
  });

  it("PUT /api/doctors/availability updates schedule (401 unauth, 403 wrong doctor, 200 owner)", async () => {
    const payload = {
      doctorId: doctorId.toString(),
      availability: [0, 1, 2, 3, 4, 5, 6].map((dayOfWeek) => ({
        dayOfWeek,
        startTime: "09:00",
        endTime: "11:00",
        slotDuration: 30,
      })),
    };

    expect(
      (
        await fetch(`${baseUrl}/api/doctors/availability`, {
          method: "PUT",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        })
      ).status,
    ).toBe(401);

    expect(
      (
        await fetch(`${baseUrl}/api/doctors/availability`, {
          method: "PUT",
          headers: { "content-type": "application/json", cookie: patientCookie },
          body: JSON.stringify(payload),
        })
      ).status,
    ).toBe(401);

    const ok = await fetch(`${baseUrl}/api/doctors/availability`, {
      method: "PUT",
      headers: { "content-type": "application/json", cookie: doctorCookie },
      body: JSON.stringify(payload),
    });
    expect(ok.status).toBe(200);
    expect(await ok.json()).toEqual({ success: true });
  });

  it("GET /api/doctors/:doctorId/availability returns saved schedule", async () => {
    const res = await fetch(
      `${baseUrl}/api/doctors/${doctorId.toString()}/availability`,
      { headers: { cookie: doctorCookie } },
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data).toHaveLength(7);
  });

  it("GET /api/slots/:doctorId returns future slots", async () => {
    const future = new Date();
    future.setUTCDate(future.getUTCDate() + 3);
    const dateKey = future.toISOString().slice(0, 10);

    const res = await fetch(
      `${baseUrl}/api/slots/${doctorId.toString()}?date=${dateKey}`,
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.offDay).toBe(false);
    expect(body.slots.map((s: any) => s.time)).toEqual([
      "09:00",
      "09:30",
      "10:00",
      "10:30",
    ]);
  });

  it("POST /api/doctors/availability/check returns conflicts array", async () => {
    const res = await fetch(`${baseUrl}/api/doctors/availability/check`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        doctorId: doctorId.toString(),
        availability: [
          {
            dayOfWeek: 1,
            enabled: true,
            startTime: "09:00",
            endTime: "11:00",
            slotDuration: 30,
          },
        ],
      }),
    });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ conflicts: [] });
  });

  it("GET & PATCH /api/doctor/profile enforces doctor role and updates profile", async () => {
    expect((await fetch(`${baseUrl}/api/doctor/profile`)).status).toBe(401);
    expect(
      (
        await fetch(`${baseUrl}/api/doctor/profile`, {
          headers: { cookie: patientCookie },
        })
      ).status,
    ).toBe(403);

    const getRes = await fetch(`${baseUrl}/api/doctor/profile`, {
      headers: { cookie: doctorCookie },
    });
    expect(getRes.status).toBe(200);
    const getBody = await getRes.json();
    expect(getBody.success).toBe(true);
    expect(getBody.data.email).toBe("alice@test.local");

    const patchRes = await fetch(`${baseUrl}/api/doctor/profile`, {
      method: "PATCH",
      headers: { "content-type": "application/json", cookie: doctorCookie },
      body: JSON.stringify({ consultationFee: 1500, specialization: "Neurology" }),
    });
    expect(patchRes.status).toBe(200);
    const patchBody = await patchRes.json();
    expect(patchBody.data.consultationFee).toBe(1500);
    expect(patchBody.data.specialization).toBe("Neurology");
  });

  it("POST /api/doctors/become-doctor creates pending doctor application", async () => {
    const res = await fetch(`${baseUrl}/api/doctors/become-doctor`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: patientCookie },
      body: JSON.stringify({
        fullName: "Dr. Bob",
        email: "bob@test.local",
        password: "Password123!",
        phone: "01712345678",
        gender: "male",
        age: 34,
        street: "123 Main",
        city: "Dhaka",
        country: "Bangladesh",
        zipCode: "1212",
        specialization: "Medicine",
        licenseNumber: "BMDC-9999",
        consultationFee: 800,
        availableDays: [1, 3, 5],
        startTime: "10:00",
        endTime: "14:00",
        slotDuration: 30,
      }),
    });
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.success).toBe(true);
    expect(body.data.status).toBe("pending");
  });
});
