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
const SECRET = "phase2-payment-test-secret";

if (!DB_NAME.toLowerCase().includes("test")) {
  throw new Error(`Refusing to run tests against non-test DB: ${DB_NAME}`);
}

describe("Phase 2: payment module (Express + MongoDB)", () => {
  let server: Server;
  let baseUrl: string;
  let mongo: MongoClient;
  const patientId = new ObjectId();
  const doctorId = new ObjectId();
  let patientCookie = "";

  beforeAll(async () => {
    mongo = new MongoClient(MONGO_URI);
    await mongo.connect();
    const db = mongo.db(DB_NAME);
    await Promise.all([
      db.collection("users").deleteMany({}),
      db.collection("doctors").deleteMany({}),
      db.collection("appointments").deleteMany({}),
    ]);

    await db.collection("users").insertOne({
      _id: patientId,
      fullName: "Jane Patient",
      email: "jane@test.local",
      phone: "01700000000",
      role: "patient",
      address: { street: "10 Main St", city: "Dhaka", zipCode: "1000" },
    });
    await db.collection("doctors").insertOne({
      _id: doctorId,
      fullName: "Dr. Alice",
      specialization: "Cardiology",
    });
    await db.collection("appointments").insertOne({
      appointmentId: "SHF-TEST-00001",
      patient: patientId,
      doctor: doctorId,
      appointmentDate: new Date(Date.now() + 24 * 60 * 60 * 1000),
      status: "PendingPayment",
      paymentStatus: "unpaid",
      consultationType: "video",
      payment: {
        status: "pending",
        amount: 1000,
        currency: "BDT",
        transactionId: "payment-test-tran",
      },
      createdAt: new Date(),
      updatedAt: new Date(),
      auditTrail: [],
    });

    const app = createApp({
      env: loadEnv({
        NODE_ENV: "test",
        PORT: "4000",
        NEXTAUTH_SECRET: SECRET,
        MONGO_URI,
        DB_NAME,
        NEXT_PUBLIC_APP_URL: "http://localhost:3000",
        SSL_MODE: "sandbox",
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

  it("rejects unauthenticated payment and IPN requests", async () => {
    const init = await fetch(`${baseUrl}/api/payment/init`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ appointmentId: new ObjectId().toString() }),
    });
    expect(init.status).toBe(401);

    const ipn = await fetch(`${baseUrl}/api/payment/ipn`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "",
    });
    expect(ipn.status).toBe(400);
  });

  it("returns transaction details and invoice to the patient owner", async () => {
    const transaction = await fetch(
      `${baseUrl}/api/payment/transaction/payment-test-tran`,
      { headers: { cookie: patientCookie } },
    );
    expect(transaction.status).toBe(200);
    const body = await transaction.json();
    expect(body.appointmentId).toBe("SHF-TEST-00001");
    expect(body.patient.fullName).toBe("Jane Patient");

    const invoice = await fetch(
      `${baseUrl}/api/payment/invoice/payment-test-tran`,
      { headers: { cookie: patientCookie } },
    );
    expect(invoice.status).toBe(200);
    expect(invoice.headers.get("content-type")).toContain("text/html");
    expect(await invoice.text()).toContain("Shifa Invoice");
  });

  it("returns not found for unknown transactions", async () => {
    const response = await fetch(
      `${baseUrl}/api/payment/transaction/unknown-tran`,
      { headers: { cookie: patientCookie } },
    );
    expect(response.status).toBe(404);
  });
});
