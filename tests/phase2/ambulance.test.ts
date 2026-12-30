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
const SECRET = "phase2-ambulance-test-secret";

if (!DB_NAME.toLowerCase().includes("test")) {
  throw new Error(`Refusing to run tests against non-test DB: ${DB_NAME}`);
}

describe("Phase 2: ambulance module (Express + MongoDB)", () => {
  let server: Server;
  let baseUrl: string;
  let mongo: MongoClient;
  const patientId = new ObjectId();
  const providerUserId = new ObjectId();
  const adminId = new ObjectId();
  const providerId = new ObjectId();
  const vehicleId = new ObjectId();
  let patientCookie = "";
  let providerCookie = "";
  let adminCookie = "";

  beforeAll(async () => {
    mongo = new MongoClient(MONGO_URI);
    await mongo.connect();
    const db = mongo.db(DB_NAME);
    await Promise.all([
      db.collection("users").deleteMany({}),
      db.collection("ambulanceProviders").deleteMany({}),
      db.collection("ambulanceVehicles").deleteMany({}),
      db.collection("ambulanceAvailability").deleteMany({}),
      db.collection("ambulanceBookings").deleteMany({}),
      db.collection("ambulanceLocationEvents").deleteMany({}),
    ]);
    await db.collection("users").insertMany([
      { _id: patientId, fullName: "Jane Patient", email: "jane@test.local", role: "patient" },
      { _id: providerUserId, fullName: "Provider User", email: "provider@test.local", role: "ambulance_provider" },
      { _id: adminId, fullName: "Admin", email: "admin@test.local", role: "admin" },
    ]);
    await db.collection("ambulanceProviders").insertOne({
      _id: providerId,
      userId: providerUserId,
      displayName: "Swift Ambulance",
      organizationType: "private",
      approvalStatus: "approved",
      verification: { isEmailVerified: true, isPhoneVerified: true, documentsVerified: true },
      contact: { phone: "01700000000", email: "provider@test.local", address: "Dhaka" },
      serviceArea: ["Dhaka"],
      baseLocation: { type: "Point", coordinates: [90.4125, 23.8103] },
      documents: {},
      moderation: { state: "none", reason: null, updatedAt: null, updatedBy: null },
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await db.collection("ambulanceVehicles").insertOne({
      _id: vehicleId,
      providerId,
      vehicleNumber: "DH-01",
      vehicleType: "basic",
      capabilities: [],
      driver: { name: "Driver", phone: "01800000000" },
      status: "active",
      equipment: [],
      createdAt: new Date(),
      updatedAt: new Date(),
    });
    await db.collection("ambulanceAvailability").insertOne({
      providerId,
      vehicleId,
      isOnline: true,
      dispatchStatus: "idle",
      currentLocation: { type: "Point", coordinates: [90.4125, 23.8103] },
      lastLocationAt: new Date(),
      heading: null,
      speedKph: null,
      accuracyMeters: null,
      heartbeatAt: new Date(),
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
    patientCookie = await makeCookie(patientId, "patient", "Jane Patient");
    providerCookie = await makeCookie(providerUserId, "ambulance_provider", "Provider User");
    adminCookie = await makeCookie(adminId, "admin", "Admin");
  });

  async function makeCookie(
    id: ObjectId,
    role: "patient" | "doctor" | "admin" | "ambulance_provider",
    name: string,
  ) {
    return `next-auth.session-token=${await encode({
      token: { id: id.toString(), email: `${role}@test.local`, name, role },
      secret: SECRET,
    })}`;
  }

  afterAll(async () => {
    if (server) {
      await new Promise<void>((resolve, reject) => {
        server.close((err) => (err ? reject(err) : resolve()));
      });
    }
    await closeMongo();
    await mongo?.close();
  });

  it("searches nearby ambulances publicly", async () => {
    const response = await fetch(
      `${baseUrl}/api/ambulance/search?lat=23.8103&lng=90.4125&radius=10000&vehicleType=basic`,
    );
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.data.ambulances).toHaveLength(1);
  });

  it("creates and tracks a patient booking", async () => {
    const created = await fetch(`${baseUrl}/api/ambulance/bookings`, {
      method: "POST",
      headers: { "content-type": "application/json", cookie: patientCookie },
      body: JSON.stringify({
        pickup: { address: "Dhaka Medical", location: { type: "Point", coordinates: [90.4125, 23.8103] } },
        contact: { name: "Jane Patient", phone: "01700000000" },
        medicalContext: { requestedVehicleType: "basic", requiresOxygen: false, requiresStretcher: true },
      }),
    });
    expect(created.status).toBe(201);
    const body = await created.json();
    expect(body.data.status).toBe("offered");

    const tracking = await fetch(`${baseUrl}/api/ambulance/bookings/${body.data._id}/tracking`, {
      headers: { cookie: patientCookie },
    });
    expect(tracking.status).toBe(200);
  });

  it("enforces provider/admin roles", async () => {
    const unauth = await fetch(`${baseUrl}/api/ambulance/providers/me`);
    expect(unauth.status).toBe(401);

    const provider = await fetch(`${baseUrl}/api/ambulance/providers/me`, {
      headers: { cookie: providerCookie },
    });
    expect(provider.status).toBe(200);

    const admin = await fetch(`${baseUrl}/api/admin/ambulance/providers`, {
      headers: { cookie: adminCookie },
    });
    expect(admin.status).toBe(200);
  });
});
