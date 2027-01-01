import { sql } from "drizzle-orm";
import {
  date,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./auth.js";
import { doctors } from "./doctors.js";
import {
  appointmentStatusEnum,
  consultationTypeEnum,
  followUpPriorityEnum,
  paymentRecordStatusEnum,
  paymentStatusEnum,
} from "./enums.js";

export const appointments = pgTable(
  "appointments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    mongoId: text("mongo_id").unique(),
    appointmentCode: text("appointment_code").notNull().unique(),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    doctorId: uuid("doctor_id")
      .notNull()
      .references(() => doctors.id, { onDelete: "restrict" }),
    appointmentDate: timestamp("appointment_date", {
      withTimezone: true,
    }).notNull(),
    dateKey: date("date_key").notNull(),
    timeSlot: text("time_slot").notNull(),
    status: appointmentStatusEnum("status")
      .notNull()
      .default("pending_payment"),
    consultationType: consultationTypeEnum("consultation_type")
      .notNull()
      .default("video"),
    symptoms: text("symptoms").notNull().default(""),
    paymentStatus: paymentStatusEnum("payment_status")
      .notNull()
      .default("unpaid"),
    consultationSummary: jsonb("consultation_summary").$type<{
      medicines?: string;
      notes?: string;
      submittedAt?: string;
      submittedBy?: string;
    }>(),
    videoProvider: text("video_provider").notNull().default("stream"),
    videoCallId: text("video_call_id"),
    videoMeetingLink: text("video_meeting_link"),
    videoJoinFrom: timestamp("video_join_from", { withTimezone: true }),
    videoJoinUntil: timestamp("video_join_until", { withTimezone: true }),
    videoStartedAt: timestamp("video_started_at", { withTimezone: true }),
    videoEndedAt: timestamp("video_ended_at", { withTimezone: true }),
    videoDurationSeconds: integer("video_duration_seconds"),
    videoRecordingUrl: text("video_recording_url"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    // Prevents double-booking race conditions at the database level
    uniqueIndex("appointments_active_slot_uidx")
      .on(table.doctorId, table.dateKey, table.timeSlot)
      .where(
        sql`${table.status} IN ('pending_payment', 'approved', 'confirmed', 'in_progress')`,
      ),
    index("appointments_patient_date_idx").on(
      table.patientId,
      table.appointmentDate,
    ),
    index("appointments_doctor_date_idx").on(
      table.doctorId,
      table.appointmentDate,
    ),
    index("appointments_status_created_idx").on(table.status, table.createdAt),
  ],
);

export const payments = pgTable(
  "payments",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    mongoId: text("mongo_id").unique(),
    appointmentId: uuid("appointment_id")
      .notNull()
      .unique()
      .references(() => appointments.id, { onDelete: "cascade" }),
    transactionId: text("transaction_id").notNull().unique(),
    gateway: text("gateway").notNull().default("sslcommerz"),
    status: paymentRecordStatusEnum("status").notNull().default("pending"),
    amount: numeric("amount", { precision: 10, scale: 2 }).notNull(),
    currency: text("currency").notNull().default("BDT"),
    doctorRate: numeric("doctor_rate", { precision: 5, scale: 4 })
      .notNull()
      .default("0.8000"),
    platformRate: numeric("platform_rate", { precision: 5, scale: 4 })
      .notNull()
      .default("0.2000"),
    doctorAmount: numeric("doctor_amount", { precision: 10, scale: 2 }).notNull(),
    platformAmount: numeric("platform_amount", {
      precision: 10,
      scale: 2,
    }).notNull(),
    valId: text("val_id"),
    gatewayStatus: text("gateway_status"),
    customerSnapshot: jsonb("customer_snapshot").$type<{
      name?: string;
      email?: string;
      phone?: string;
    }>(),
    initiatedAt: timestamp("initiated_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("payments_status_completed_idx").on(table.status, table.completedAt),
  ],
);

export const appointmentAuditLogs = pgTable(
  "appointment_audit_logs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    appointmentId: uuid("appointment_id")
      .notNull()
      .references(() => appointments.id, { onDelete: "cascade" }),
    action: text("action").notNull(),
    performedBy: text("performed_by").notNull(),
    fromStatus: text("from_status"),
    toStatus: text("to_status"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("appointment_audit_logs_appt_created_idx").on(
      table.appointmentId,
      table.createdAt,
    ),
  ],
);

export const followUps = pgTable(
  "follow_ups",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    mongoId: text("mongo_id").unique(),
    appointmentId: uuid("appointment_id")
      .notNull()
      .references(() => appointments.id, { onDelete: "cascade" }),
    doctorId: uuid("doctor_id")
      .notNull()
      .references(() => doctors.id, { onDelete: "cascade" }),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    instructions: text("instructions").notNull().default(""),
    notes: text("notes").notNull().default(""),
    priority: followUpPriorityEnum("priority").notNull().default("routine"),
    nextVisitAt: timestamp("next_visit_at", { withTimezone: true }),
    createdByUserId: uuid("created_by_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("follow_ups_appointment_idx").on(table.appointmentId, table.createdAt),
    index("follow_ups_doctor_idx").on(table.doctorId, table.createdAt),
    index("follow_ups_patient_idx").on(table.patientId, table.createdAt),
  ],
);
