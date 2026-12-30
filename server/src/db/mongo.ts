import { type Collection, type Db, type Document, MongoClient, ServerApiVersion } from "mongodb";
import type { Env } from "../config/env.js";

export const collections = {
  USERS: "users",
  DOCTORS: "doctors",
  DOCTOR_AVAILABILITIES: "doctorAvailabilities",
  ADMIN_AUDIT_LOGS: "adminAuditLogs",
  ADMIN_SETTINGS: "adminSettings",
  APPOINTMENTS: "appointments",
  EMAIL_VERIFICATIONS: "emailVerifications",
  COUNTERS: "counters",
  BLOGS: "blogs",
  FOLLOW_UPS: "followUps",
  SUPPORT_TICKETS: "SupportTickets",
  AMBULANCE_PROVIDERS: "ambulanceProviders",
  AMBULANCE_VEHICLES: "ambulanceVehicles",
  AMBULANCE_AVAILABILITY: "ambulanceAvailability",
  AMBULANCE_BOOKINGS: "ambulanceBookings",
  AMBULANCE_LOCATION_EVENTS: "ambulanceLocationEvents",
  AMBULANCE_DISPATCH_EVENTS: "ambulanceDispatchEvents",
} as const;

export type CollectionName = (typeof collections)[keyof typeof collections];

let clientPromise: Promise<MongoClient> | null = null;
let activeDbName: string | null = null;

export function configureMongo(env: Pick<Env, "MONGO_URI" | "DB_NAME">) {
  if (!env.MONGO_URI || !env.DB_NAME) {
    return;
  }
  activeDbName = env.DB_NAME;
  if (!clientPromise) {
    const client = new MongoClient(env.MONGO_URI, {
      serverApi: {
        version: ServerApiVersion.v1,
        strict: true,
        deprecationErrors: true,
      },
    });
    clientPromise = client.connect();
  }
}

export async function getDb(): Promise<Db> {
  const uri = process.env.MONGO_URI;
  const dbName = activeDbName || process.env.DB_NAME;

  if (!clientPromise) {
    if (!uri) {
      throw new Error("MONGO_URI is not configured");
    }
    const client = new MongoClient(uri, {
      serverApi: {
        version: ServerApiVersion.v1,
        strict: true,
        deprecationErrors: true,
      },
    });
    clientPromise = client.connect();
  }

  if (!dbName) {
    throw new Error("DB_NAME is not configured");
  }

  const client = await clientPromise;
  return client.db(dbName);
}

export async function dbConnect<T extends Document = Document>(
  collectionName: CollectionName,
): Promise<Collection<T>> {
  const db = await getDb();
  return db.collection<T>(collectionName);
}

export async function closeMongo() {
  if (!clientPromise) return;
  const client = await clientPromise;
  await client.close();
  clientPromise = null;
  activeDbName = null;
}
