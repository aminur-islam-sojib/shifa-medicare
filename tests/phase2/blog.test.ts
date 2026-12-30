import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Server } from "node:http";
import type { AddressInfo } from "node:net";
import { MongoClient, ObjectId } from "mongodb";
import { loadEnv } from "../../server/src/config/env.js";
import { createApp } from "../../server/src/app.js";
import { closeMongo } from "../../server/src/db/mongo.js";

const MONGO_URI = process.env.TEST_MONGO_URI || "mongodb://127.0.0.1:27018";
const DB_NAME = process.env.TEST_DB_NAME || "shifa_test";

if (!DB_NAME.toLowerCase().includes("test")) {
  throw new Error(`Refusing to run tests against non-test DB: ${DB_NAME}`);
}

describe("Phase 2: blog module (Express + MongoDB)", () => {
  let server: Server;
  let baseUrl: string;
  let mongo: MongoClient;
  const publishedId1 = new ObjectId();
  const publishedId2 = new ObjectId();
  const draftId = new ObjectId();

  beforeAll(async () => {
    mongo = new MongoClient(MONGO_URI);
    await mongo.connect();
    const db = mongo.db(DB_NAME);
    await db.collection("blogs").deleteMany({});

    const older = new Date("2026-01-01T00:00:00.000Z");
    const newer = new Date("2026-02-01T00:00:00.000Z");

    await db.collection("blogs").insertMany([
      {
        _id: publishedId1,
        title: "Older Health Tip",
        description: "Drink water daily.",
        tags: ["hydration"],
        views: 10,
        status: "published",
        createdAt: older,
        updatedAt: older,
      },
      {
        _id: publishedId2,
        title: "Newer Heart Tip",
        description: "Walk 30 minutes a day.",
        tags: ["cardio"],
        views: 42,
        status: "published",
        createdAt: newer,
        updatedAt: newer,
      },
      {
        _id: draftId,
        title: "Secret Draft",
        description: "Not published yet.",
        status: "draft",
        createdAt: newer,
        updatedAt: newer,
      },
    ]);

    const env = loadEnv({
      NODE_ENV: "test",
      PORT: "4000",
      NEXTAUTH_SECRET: "phase2-blog-test-secret",
      MONGO_URI,
      DB_NAME,
    });

    const app = createApp({ env });
    await new Promise<void>((resolve) => {
      server = app.listen(0, "127.0.0.1", () => resolve());
    });
    baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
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

  it("GET /api/blogs returns published blogs sorted newest first with pagination", async () => {
    const res = await fetch(`${baseUrl}/api/blogs`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.pagination).toEqual({
      total: 2,
      page: 1,
      limit: 12,
      totalPages: 1,
    });
    expect(body.data.map((b: any) => b._id)).toEqual([
      publishedId2.toString(),
      publishedId1.toString(),
    ]);
    expect(body.data[0]).toEqual({
      _id: publishedId2.toString(),
      title: "Newer Heart Tip",
      description: "Walk 30 minutes a day.",
    });
  });

  it("GET /api/blogs?page=2&limit=1 paginates correctly", async () => {
    const res = await fetch(`${baseUrl}/api/blogs?page=2&limit=1`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.pagination).toEqual({
      total: 2,
      page: 2,
      limit: 1,
      totalPages: 2,
    });
    expect(body.data).toHaveLength(1);
    expect(body.data[0]._id).toBe(publishedId1.toString());
  });

  it("GET /api/blogs/:id returns published blog details with ISO dates", async () => {
    const res = await fetch(`${baseUrl}/api/blogs/${publishedId2.toString()}`);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({
      _id: publishedId2.toString(),
      title: "Newer Heart Tip",
      description: "Walk 30 minutes a day.",
      tags: ["cardio"],
      views: 42,
      createdAt: "2026-02-01T00:00:00.000Z",
      updatedAt: "2026-02-01T00:00:00.000Z",
    });
  });

  it("GET /api/blogs/:id returns 400 for invalid ObjectId and 404 for missing/draft", async () => {
    expect((await fetch(`${baseUrl}/api/blogs/not-an-oid`)).status).toBe(400);
    expect(
      (await fetch(`${baseUrl}/api/blogs/${new ObjectId().toString()}`)).status,
    ).toBe(404);
    expect((await fetch(`${baseUrl}/api/blogs/${draftId.toString()}`)).status).toBe(
      404,
    );
  });
});
