import {
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./auth.js";
import { auditEntityTypeEnum, ticketStatusEnum } from "./enums.js";

export const adminAuditLogs = pgTable(
  "admin_audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    mongoId: text("mongo_id").unique(),
    actorId: uuid("actor_id").references(() => users.id, {
      onDelete: "set null",
    }),
    entityType: auditEntityTypeEnum("entity_type").notNull(),
    entityId: uuid("entity_id").notNull(),
    action: text("action").notNull(),
    reason: text("reason"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("admin_audit_logs_entity_idx").on(
      table.entityType,
      table.entityId,
      table.createdAt,
    ),
    index("admin_audit_logs_actor_idx").on(table.actorId, table.createdAt),
  ],
);

export const adminSettings = pgTable("admin_settings", {
  key: text("key").primaryKey().default("platform"),
  version: integer("version").notNull().default(1),
  featureFlags: jsonb("feature_flags")
    .$type<Record<string, unknown>>()
    .notNull()
    .default({}),
  moderationPolicy: jsonb("moderation_policy")
    .$type<Record<string, unknown>>()
    .notNull()
    .default({}),
  securityPrivacy: jsonb("security_privacy")
    .$type<Record<string, unknown>>()
    .notNull()
    .default({}),
  updatedBy: uuid("updated_by").references(() => users.id, {
    onDelete: "set null",
  }),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

export const blogs = pgTable(
  "blogs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    mongoId: text("mongo_id").unique(),
    title: text("title").notNull(),
    slug: text("slug").unique(),
    summary: text("summary"),
    content: text("content").notNull(),
    author: text("author"),
    category: text("category"),
    coverImage: text("cover_image"),
    tags: text("tags").array().notNull().default([]),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("blogs_published_at_idx").on(table.publishedAt),
    index("blogs_category_idx").on(table.category),
  ],
);

export const supportTickets = pgTable(
  "support_tickets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    mongoId: text("mongo_id").unique(),
    userId: uuid("user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    name: text("name").notNull(),
    email: text("email").notNull(),
    subject: text("subject"),
    message: text("message").notNull(),
    status: ticketStatusEnum("status").notNull().default("open"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("support_tickets_status_created_idx").on(
      table.status,
      table.createdAt,
    ),
  ],
);
