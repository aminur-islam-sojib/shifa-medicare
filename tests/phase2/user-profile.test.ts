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
const SECRET = "phase2-user-test-secret";

if (!DB_NAME.toLowerCase().includes("test")) {
  throw new Error(`Refusing to run tests against non-test DB: ${DB_NAME}`);
}

describe("Phase 2: user/profile module (Express + MongoDB)", () => {
  let server: Server;
  let baseUrl: string;
  let mongo: MongoClient;
  const patientId = new ObjectId();
  const doctorUserId = new ObjectId();
  let patientCookie = "";
  let doctorCookie = "";

  beforeAll(async () => {
    mongo = new MongoClient(MONGO_URI);
    await mongo.connect();
    const db = mongo.db(DB_NAME);
    await db.collection("users").deleteMany({});

    const now = new Date();
    await db.collection("users").insertMany([
      {
        _id: patientId,
        fullName: "Jane Patient",
        email: "jane@test.local",
        password: "hashed-password",
        role: "patient",
        phone: null,
        gender: null,
        age: null,
        address: { street: null, city: null, country: null, zipCode: null },
        profileCompleted: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        _id: doctorUserId,
        fullName: "Dr. Bob",
        email: "drbob@test.local",
        password: "hashed-password",
        role: "doctor",
        profileCompleted: true,
        createdAt: now,
        updatedAt: now,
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
        email: "drbob@test.local",
        name: "Dr. Bob",
        role: "doctor",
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

  it("GET & PATCH /api/users/profile enforces patient role and completes profile", async () => {
    expect((await fetch(`${baseUrl}/api/users/profile`)).status).toBe(401);
    expect(
      (
        await fetch(`${baseUrl}/api/users/profile`, {
          headers: { cookie: doctorCookie },
        })
      ).status,
    ).toBe(403);

    const getRes = await fetch(`${baseUrl}/api/users/profile`, {
      headers: { cookie: patientCookie },
    });
    expect(getRes.status).toBe(200);
    const getBody = await getRes.json();
    expect(getBody.success).toBe(true);
    expect(getBody.data.email).toBe("jane@test.local");
    expect(getBody.data.profileCompleted).toBe(false);

    const invalidRes = await fetch(`${baseUrl}/api/users/profile`, {
      method: "PATCH",
      headers: { "content-type": "application/json", cookie: patientCookie },
      body: JSON.stringify({ age: 200 }),
    });
    expect(invalidRes.status).toBe(400);

    const patchRes = await fetch(`${baseUrl}/api/users/profile`, {
      method: "PATCH",
      headers: { "content-type": "application/json", cookie: patientCookie },
      body: JSON.stringify({
        phone: "01712345678",
        gender: "female",
        age: 28,
        address: { street: "10 Main St", city: "Dhaka" },
      }),
    });
    expect(patchRes.status).toBe(200);
    const patchBody = await patchRes.json();
    expect(patchBody.data.profileCompleted).toBe(true);
    expect(patchBody.data.address.city).toBe("Dhaka");
  });

  it("GET & PATCH /api/profile returns user without password and updates fields", async () => {
    expect((await fetch(`${baseUrl}/api/profile`)).status).toBe(401);

    const getRes = await fetch(`${baseUrl}/api/profile`, {
      headers: { cookie: doctorCookie },
    });
    expect(getRes.status).toBe(200);
    const getBody = await getRes.json();
    expect(getBody.email).toBe("drbob@test.local");
    expect(getBody.password).toBeUndefined();

    const patchRes = await fetch(`${baseUrl}/api/profile`, {
      method: "PATCH",
      headers: { "content-type": "application/json", cookie: doctorCookie },
      body: JSON.stringify({
        fullName: "Dr. Robert",
        city: "Chittagong",
      }),
    });
    expect(patchRes.status).toBe(200);
    expect(await patchRes.json()).toEqual({ success: true });
  });
});
