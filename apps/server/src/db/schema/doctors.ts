import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./auth.js";
import { accountStatusEnum, approvalStatusEnum } from "./enums.js";

export const doctors = pgTable(
  "doctors",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    mongoId: text("mongo_id").unique(),
    userId: uuid("user_id")
      .unique()
      .references(() => users.id, { onDelete: "set null" }),
    fullName: text("full_name").notNull(),
    email: text("email").notNull().unique(),
    phone: text("phone"),
    gender: text("gender"),
    age: integer("age"),
    address: jsonb("address").$type<{
      street?: string;
      city?: string;
      country?: string;
      zipCode?: string;
    }>(),
    profileImage: text("profile_image"),
    specialization: text("specialization").notNull(),
    licenseNumber: text("license_number"),
    experienceYears: integer("experience_years"),
    rating: numeric("rating", { precision: 3, scale: 2 }).default("0.00"),
    consultationFee: numeric("consultation_fee", { precision: 10, scale: 2 })
      .notNull()
      .default("500.00"),
    approvalStatus: approvalStatusEnum("approval_status")
      .notNull()
      .default("pending"),
    status: accountStatusEnum("status").notNull().default("active"),
    isVerified: boolean("is_verified").notNull().default(false),
    moderation: jsonb("moderation").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("doctors_specialization_rating_idx").on(
      table.specialization,
      table.rating,
    ),
    index("doctors_approval_status_idx").on(table.approvalStatus, table.status),
  ],
);

export const doctorAvailabilities = pgTable(
  "doctor_availabilities",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    mongoId: text("mongo_id").unique(),
    doctorId: uuid("doctor_id")
      .notNull()
      .references(() => doctors.id, { onDelete: "cascade" }),
    dayOfWeek: smallint("day_of_week").notNull(),
    startTime: text("start_time").notNull(),
    endTime: text("end_time").notNull(),
    slotDurationMin: smallint("slot_duration_min").notNull().default(30),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("doctor_availabilities_doctor_day_uidx").on(
      table.doctorId,
      table.dayOfWeek,
    ),
    check(
      "doctor_availabilities_day_range_chk",
      sql`${table.dayOfWeek} >= 0 AND ${table.dayOfWeek} <= 6`,
    ),
  ],
);
