import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MongoClient, ObjectId } from "mongodb";
import bcrypt from "bcryptjs";
import { encode } from "next-auth/jwt";

const BASE_URL = process.env.TEST_BASE_URL || "http://127.0.0.1:3099";
const MONGO_URI = process.env.TEST_MONGO_URI || "mongodb://127.0.0.1:27018";
const DB_NAME = process.env.TEST_DB_NAME || "shifa_test";
const NEXTAUTH_SECRET =
  process.env.NEXTAUTH_SECRET || "phase0-test-secret-do-not-use-in-prod";

if (!DB_NAME.toLowerCase().includes("test")) {
  throw new Error(`Refusing to run tests against non-test DB: ${DB_NAME}`);
}

let client: MongoClient;
let db: ReturnType<MongoClient["db"]>;

const ids = {
  patient: new ObjectId(),
  otherPatient: new ObjectId(),
  doctorUser: new ObjectId(),
  doctor: new ObjectId(),
  providerUser: new ObjectId(),
  provider: new ObjectId(),
  vehicle: new ObjectId(),
};

let patientCookie = "";
let otherPatientCookie = "";
let doctorCookie = "";
let providerCookie = "";

async function makeSessionCookie(user: {
  id: string;
  email: string;
  name: string;
  role: "patient" | "doctor" | "admin" | "ambulance_provider";
  doctorId?: string | null;
}) {
  const token = await encode({
    token: {
      id: user.id,
      email: user.email,
      name: user.name,
      role: user.role,
      doctorId: user.doctorId ?? null,
      profileCompleted: true,
    },
    secret: NEXTAUTH_SECRET,
  });
  return `next-auth.session-token=${token}`;
}

function futureSlotDate(daysAhead: number, hourUtc = 10, minuteUtc = 0) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + daysAhead);
  d.setUTCHours(hourUtc, minuteUtc, 0, 0);
  return d;
}

describe("Phase 0 HTTP safety net", () => {
  beforeAll(async () => {
    client = new MongoClient(MONGO_URI);
    await client.connect();
    db = client.db(DB_NAME);
    await db.dropDatabase();

    const passwordHash = await bcrypt.hash("Pass1234!", 10);
    const now = new Date();

    await db.collection("users").insertMany([
      {
        _id: ids.patient,
        fullName: "Test Patient",
        email: "patient@test.local",
        password: passwordHash,
        role: "patient",
        isVerified: true,
        status: "active",
        profileCompleted: true,
        provider: "credentials",
        createdAt: now,
        updatedAt: now,
      },
      {
        _id: ids.otherPatient,
        fullName: "Other Patient",
        email: "other-patient@test.local",
        password: passwordHash,
        role: "patient",
        isVerified: true,
        status: "active",
        profileCompleted: true,
        provider: "credentials",
        createdAt: now,
        updatedAt: now,
      },
      {
        _id: ids.doctorUser,
        fullName: "Dr. Test",
        email: "doctor@test.local",
        password: passwordHash,
        role: "doctor",
        doctorId: ids.doctor,
        isVerified: true,
        status: "active",
        profileCompleted: true,
        provider: "credentials",
        createdAt: now,
        updatedAt: now,
      },
      {
        _id: ids.providerUser,
        fullName: "Ambulance Provider",
        email: "provider@test.local",
        password: passwordHash,
        role: "ambulance_provider",
        isVerified: true,
        status: "active",
        profileCompleted: true,
        provider: "credentials",
        createdAt: now,
        updatedAt: now,
      },
    ]);

    await db.collection("doctors").insertOne({
      _id: ids.doctor,
      userId: ids.doctorUser,
      fullName: "Dr. Test",
      email: "doctor@test.local",
      specialization: "Cardiology",
      consultationFee: 1000,
      approvalStatus: "approved",
      status: "active",
      isBanned: false,
      createdAt: now,
      updatedAt: now,
    });

    // Enable availability for all 7 days so futureSlotDate always matches
    const days = [0, 1, 2, 3, 4, 5, 6];
    await db.collection("doctorAvailabilities").insertMany(
      days.map((dayOfWeek) => ({
        doctorId: ids.doctor,
        dayOfWeek,
        startTime: "09:00",
        endTime: "17:00",
        slotDuration: 30,
        isActive: true,
        createdAt: now,
        updatedAt: now,
      })),
    );

    // Seed ambulance provider, vehicle, and live availability in Dhaka
    const dhakaPoint = { type: "Point" as const, coordinates: [90.4125, 23.8103] };
    await db.collection("ambulanceProviders").insertOne({
      _id: ids.provider,
      userId: ids.providerUser,
      displayName: "Test Dhaka Ambulance",
      organizationType: "private",
      contact: {
        phone: "01700000000",
        email: "provider@test.local",
        address: "Gulshan, Dhaka",
      },
      serviceArea: ["Dhaka"],
      baseLocation: dhakaPoint,
      documents: {},
      approvalStatus: "approved",
      moderation: { state: "active", reason: null, updatedAt: now },
      createdAt: now,
      updatedAt: now,
    });

    await db.collection("ambulanceVehicles").insertOne({
      _id: ids.vehicle,
      providerId: ids.provider,
      vehicleNumber: "DHK-TEST-01",
      vehicleType: "icu",
      capabilities: ["oxygen", "stretcher"],
      equipment: ["oxygen"],
      driver: { name: "Driver Test", phone: "01700000001" },
      status: "active",
      createdAt: now,
      updatedAt: now,
    });

    await db.collection("ambulanceAvailability").insertOne({
      providerId: ids.provider,
      vehicleId: ids.vehicle,
      isOnline: true,
      dispatchStatus: "idle",
      currentLocation: dhakaPoint,
      lastLocationAt: now,
      updatedAt: now,
    });

    // Ensure geo indexes for ambulance search
    await db.collection("ambulanceProviders").createIndex({ baseLocation: "2dsphere" });
    await db
      .collection("ambulanceAvailability")
      .createIndex({ currentLocation: "2dsphere" });

    [patientCookie, otherPatientCookie, doctorCookie, providerCookie] =
      await Promise.all([
        makeSessionCookie({
          id: ids.patient.toString(),
          email: "patient@test.local",
          name: "Test Patient",
          role: "patient",
        }),
        makeSessionCookie({
          id: ids.otherPatient.toString(),
          email: "other-patient@test.local",
          name: "Other Patient",
          role: "patient",
        }),
        makeSessionCookie({
          id: ids.doctorUser.toString(),
          email: "doctor@test.local",
          name: "Dr. Test",
          role: "doctor",
          doctorId: ids.doctor.toString(),
        }),
        makeSessionCookie({
          id: ids.providerUser.toString(),
          email: "provider@test.local",
          name: "Ambulance Provider",
          role: "ambulance_provider",
        }),
      ]);
  });

  afterAll(async () => {
    await client?.close();
  });

  describe("Auth: register & login", () => {
    it("POST /api/auth/register rejects duplicate email with 400", async () => {
      const res = await fetch(`${BASE_URL}/api/auth/register`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          fullName: "Dup User",
          email: "patient@test.local",
          password: "Password123!",
          role: "patient",
        }),
      });
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.message).toMatch(/already exists/i);
    });

    it("POST /api/auth/register rejects invalid payload with 400", async () => {
      const res = await fetch(`${BASE_URL}/api/auth/register`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email: "not-an-email" }),
      });
      expect(res.status).toBe(400);
    });

    it("POST /api/auth/login succeeds with valid credentials", async () => {
      const res = await fetch(`${BASE_URL}/api/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "patient@test.local",
          password: "Pass1234!",
        }),
      });
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.message).toBe("Login successful");
    });

    it("POST /api/auth/login rejects wrong password with 401", async () => {
      const res = await fetch(`${BASE_URL}/api/auth/login`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          email: "patient@test.local",
          password: "WrongPassword!",
        }),
      });
      expect(res.status).toBe(401);
    });
  });

  describe("Appointments: booking & parallel duplicate slot", () => {
    it("POST /api/appointments returns 401 when unauthenticated", async () => {
      const res = await fetch(`${BASE_URL}/api/appointments`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          doctor: ids.doctor.toString(),
          appointmentDate: futureSlotDate(2, 10, 0).toISOString(),
          consultationType: "video",
          symptoms: "Checkup",
        }),
      });
      expect(res.status).toBe(401);
    });

    it("POST /api/appointments books a valid future slot", async () => {
      const slot = futureSlotDate(2, 10, 0).toISOString();
      const res = await fetch(`${BASE_URL}/api/appointments`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: patientCookie,
        },
        body: JSON.stringify({
          doctor: ids.doctor.toString(),
          appointmentDate: slot,
          consultationType: "video",
          symptoms: "Headache",
        }),
      });
      expect(res.status).toBe(200);
      const body = await res.json();
      expect(body.appointmentId).toMatch(/^SHF-\d{8}-\d{5}$/);
    });

    it("POST /api/appointments rejects sequential duplicate slot with 409", async () => {
      const slot = futureSlotDate(2, 10, 0).toISOString();
      const res = await fetch(`${BASE_URL}/api/appointments`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: otherPatientCookie,
        },
        body: JSON.stringify({
          doctor: ids.doctor.toString(),
          appointmentDate: slot,
          consultationType: "video",
          symptoms: "Duplicate sequential",
        }),
      });
      expect(res.status).toBe(409);
    });

    it("POST /api/appointments records current parallel same-slot behaviour (BUG: no unique partial index)", async () => {
      const slot = futureSlotDate(3, 11, 0).toISOString();
      const payload = (symptoms: string) =>
        JSON.stringify({
          doctor: ids.doctor.toString(),
          appointmentDate: slot,
          consultationType: "video",
          symptoms,
        });

      const [r1, r2] = await Promise.all([
        fetch(`${BASE_URL}/api/appointments`, {
          method: "POST",
          headers: { "content-type": "application/json", cookie: patientCookie },
          body: payload("Parallel 1"),
        }),
        fetch(`${BASE_URL}/api/appointments`, {
          method: "POST",
          headers: {
            "content-type": "application/json",
            cookie: otherPatientCookie,
          },
          body: payload("Parallel 2"),
        }),
      ]);

      const statuses = [r1.status, r2.status].sort((a, b) => a - b);
      // Record current behaviour: without a partial unique index in MongoDB,
      // both parallel requests can succeed [200, 200] instead of [200, 409].
      console.log("[Phase 0] Parallel booking statuses:", statuses);
      expect(statuses[0]).toBe(200);
      expect([200, 409]).toContain(statuses[1]);
    });
  });

  describe("Payment IPN", () => {
    it("POST /api/payment/ipn returns 400 when val_id or tran_id is missing", async () => {
      const form = new URLSearchParams({ status: "VALID" });
      const res = await fetch(`${BASE_URL}/api/payment/ipn`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: form,
      });
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error).toMatch(/invalid/i);
    });

    it("POST /api/payment/ipn returns 402/500 for unverified gateway val_id (no live SSLCommerz)", async () => {
      const form = new URLSearchParams({
        val_id: "fake-val-id",
        tran_id: "SHF-TEST-TRAN-001",
        status: "VALID",
      });
      const res = await fetch(`${BASE_URL}/api/payment/ipn`, {
        method: "POST",
        headers: { "content-type": "application/x-www-form-urlencoded" },
        body: form,
      });
      console.log("[Phase 0] Payment IPN invalid val_id status:", res.status);
      expect([402, 500]).toContain(res.status);
    });
  });

  describe("Appointment status change", () => {
    let apptId: string;

    beforeAll(async () => {
      const now = new Date();
      const insert = await db.collection("appointments").insertOne({
        appointmentId: "SHF-STATUS-00001",
        patient: ids.patient,
        doctor: ids.doctor,
        appointmentDate: futureSlotDate(4, 12, 0),
        dateKey: futureSlotDate(4, 12, 0).toISOString().slice(0, 10),
        timeSlot: "12:00",
        status: "PendingPayment",
        consultationType: "video",
        paymentStatus: "unpaid",
        payment: { status: "pending", amount: 1000, currency: "BDT" },
        createdAt: now,
        updatedAt: now,
        auditTrail: [],
      });
      apptId = insert.insertedId.toString();
    });

    it("PATCH /api/appointments/[id]/status returns 401 when unauthenticated", async () => {
      const res = await fetch(`${BASE_URL}/api/appointments/${apptId}/status`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ newStatus: "Cancelled" }),
      });
      expect(res.status).toBe(401);
    });

    it("PATCH /api/appointments/[id]/status returns 403 for unrelated user", async () => {
      const res = await fetch(`${BASE_URL}/api/appointments/${apptId}/status`, {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          cookie: otherPatientCookie,
        },
        body: JSON.stringify({ newStatus: "Cancelled" }),
      });
      expect(res.status).toBe(403);
    });

    it("PATCH /api/appointments/[id]/status blocks doctor confirming unpaid PendingPayment (400 Invalid status transition)", async () => {
      const res = await fetch(`${BASE_URL}/api/appointments/${apptId}/status`, {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          cookie: doctorCookie,
        },
        body: JSON.stringify({ newStatus: "Confirmed" }),
      });
      expect(res.status).toBe(400);
      const body = await res.json();
      expect(body.error).toBe("Invalid status transition");
    });

    it("PATCH /api/appointments/[id]/status allows patient owner to cancel PendingPayment (200)", async () => {
      const res = await fetch(`${BASE_URL}/api/appointments/${apptId}/status`, {
        method: "PATCH",
        headers: {
          "content-type": "application/json",
          cookie: patientCookie,
        },
        body: JSON.stringify({ newStatus: "Cancelled" }),
      });
      expect(res.status).toBe(200);
      const doc = await db
        .collection("appointments")
        .findOne({ _id: new ObjectId(apptId) });
      expect(doc?.status).toBe("Cancelled");
    });
  });

  describe("Ambulance search and booking", () => {
    it("GET /api/ambulance/search returns nearby seeded provider", async () => {
      const res = await fetch(
        `${BASE_URL}/api/ambulance/search?lat=23.8103&lng=90.4125&radius=5000&limit=5`,
      );
      expect(res.status).toBe(200);
      const body = await res.json();
      const data = body.data ?? body;
      expect(data.ambulances.length).toBeGreaterThanOrEqual(1);
      expect(data.canBookImmediately).toBe(true);
    });

    it("POST /api/ambulance/bookings returns 401 when unauthenticated", async () => {
      const res = await fetch(`${BASE_URL}/api/ambulance/bookings`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({}),
      });
      expect(res.status).toBe(401);
    });

    it("POST /api/ambulance/bookings creates a booking and allows assigned provider to accept", async () => {
      const createRes = await fetch(`${BASE_URL}/api/ambulance/bookings`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          cookie: patientCookie,
        },
        body: JSON.stringify({
          pickup: {
            address: "Gulshan 2 Circle, Dhaka",
            location: { type: "Point", coordinates: [90.414, 23.794] },
          },
          destination: {
            address: "Dhaka Medical College Hospital",
            location: { type: "Point", coordinates: [90.3976, 23.7259] },
          },
          contact: { name: "Test Patient", phone: "01711111111" },
          medicalContext: {
            notes: "Chest pain",
            requestedVehicleType: "icu",
            requiresOxygen: true,
            requiresStretcher: true,
          },
          selectedProviderId: ids.provider.toString(),
          selectedVehicleId: ids.vehicle.toString(),
        }),
      });
      console.log("[Phase 0] Ambulance create status:", createRes.status);
      expect([200, 201]).toContain(createRes.status);
      const createBody = await createRes.json();
      const booking = createBody.data?.booking ?? createBody.booking ?? createBody.data;
      expect(booking).toBeTruthy();

      const bookingId = booking.id || booking._id;
      expect(bookingId).toBeTruthy();

      const acceptRes = await fetch(
        `${BASE_URL}/api/ambulance/bookings/${bookingId}/accept`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            cookie: providerCookie,
          },
          body: JSON.stringify({ note: "On the way" }),
        },
      );
      console.log("[Phase 0] Ambulance accept status:", acceptRes.status);
      expect(acceptRes.status).toBe(200);
    });
  });
});
