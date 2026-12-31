import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { accountStatusEnum, authProviderEnum, userRoleEnum } from "./enums.js";

export const users = pgTable(
  "users",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    mongoId: text("mongo_id").unique(),
    fullName: text("full_name"),
    email: text("email").notNull().unique(),
    passwordHash: text("password_hash"),
    role: userRoleEnum("role").notNull().default("patient"),
    provider: authProviderEnum("provider").notNull().default("credentials"),
    status: accountStatusEnum("status").notNull().default("active"),
    isVerified: boolean("is_verified").notNull().default(false),
    profileCompleted: boolean("profile_completed").notNull().default(false),
    phone: text("phone"),
    gender: text("gender"),
    age: integer("age"),
    addressStreet: text("address_street"),
    addressCity: text("address_city"),
    addressCountry: text("address_country"),
    addressZipCode: text("address_zip_code"),
    profileImage: text("profile_image"),
    mfaEnabled: boolean("mfa_enabled").notNull().default(false),
    preferences: jsonb("preferences").$type<Record<string, unknown>>(),
    moderation: jsonb("moderation").$type<Record<string, unknown>>(),
    loginAttempts: integer("login_attempts").notNull().default(0),
    lockUntil: timestamp("lock_until", { withTimezone: true }),
    resetPasswordTokenHash: text("reset_password_token_hash"),
    resetPasswordExpiresAt: timestamp("reset_password_expires_at", {
      withTimezone: true,
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("users_role_status_idx").on(table.role, table.status),
  ],
);

export const emailVerifications = pgTable(
  "email_verifications",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    otpHash: text("otp_hash").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    attempts: integer("attempts").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("email_verifications_user_idx").on(table.userId, table.createdAt),
  ],
);
