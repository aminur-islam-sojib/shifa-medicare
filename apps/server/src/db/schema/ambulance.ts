import {
  boolean,
  doublePrecision,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { users } from "./auth.js";
import { geographyPoint } from "./custom-types.js";
import {
  ambulanceBookingStatusEnum,
  approvalStatusEnum,
  dispatchStatusEnum,
  vehicleStatusEnum,
} from "./enums.js";

export const ambulanceProviders = pgTable(
  "ambulance_providers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    mongoId: text("mongo_id").unique(),
    userId: uuid("user_id")
      .notNull()
      .unique()
      .references(() => users.id, { onDelete: "cascade" }),
    displayName: text("display_name").notNull(),
    organizationType: text("organization_type").notNull(),
    approvalStatus: approvalStatusEnum("approval_status")
      .notNull()
      .default("pending"),
    verification: jsonb("verification").$type<Record<string, unknown>>(),
    contact: jsonb("contact").$type<Record<string, unknown>>(),
    serviceArea: jsonb("service_area").$type<Record<string, unknown>>(),
    baseLocation: geographyPoint("base_location").notNull(),
    documents: jsonb("documents").$type<Record<string, unknown>>(),
    moderation: jsonb("moderation").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("ambulance_providers_base_loc_gist_idx").using(
      "gist",
      table.baseLocation,
    ),
    index("ambulance_providers_approval_idx").on(table.approvalStatus),
  ],
);

export const ambulanceVehicles = pgTable(
  "ambulance_vehicles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    mongoId: text("mongo_id").unique(),
    providerId: uuid("provider_id")
      .notNull()
      .references(() => ambulanceProviders.id, { onDelete: "cascade" }),
    vehicleNumber: text("vehicle_number").notNull().unique(),
    vehicleType: text("vehicle_type").notNull(),
    capabilities: text("capabilities").array().notNull().default([]),
    driver: jsonb("driver").$type<Record<string, unknown>>(),
    equipment: jsonb("equipment").$type<Record<string, unknown>>(),
    status: vehicleStatusEnum("status").notNull().default("active"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("ambulance_vehicles_provider_status_idx").on(
      table.providerId,
      table.status,
    ),
  ],
);

export const ambulanceAvailability = pgTable(
  "ambulance_availability",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    providerId: uuid("provider_id")
      .notNull()
      .unique()
      .references(() => ambulanceProviders.id, { onDelete: "cascade" }),
    vehicleId: uuid("vehicle_id").references(() => ambulanceVehicles.id, {
      onDelete: "set null",
    }),
    isOnline: boolean("is_online").notNull().default(false),
    dispatchStatus: dispatchStatusEnum("dispatch_status")
      .notNull()
      .default("offline"),
    currentLocation: geographyPoint("current_location"),
    lastLocationAt: timestamp("last_location_at", { withTimezone: true }),
    heading: doublePrecision("heading"),
    speedKph: doublePrecision("speed_kph"),
    accuracyMeters: doublePrecision("accuracy_meters"),
    heartbeatAt: timestamp("heartbeat_at", { withTimezone: true }),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("ambulance_availability_loc_gist_idx").using(
      "gist",
      table.currentLocation,
    ),
    index("ambulance_availability_online_status_idx").on(
      table.isOnline,
      table.dispatchStatus,
    ),
  ],
);

export const ambulanceBookings = pgTable(
  "ambulance_bookings",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    mongoId: text("mongo_id").unique(),
    patientId: uuid("patient_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    assignedProviderId: uuid("assigned_provider_id").references(
      () => ambulanceProviders.id,
      { onDelete: "set null" },
    ),
    assignedVehicleId: uuid("assigned_vehicle_id").references(
      () => ambulanceVehicles.id,
      { onDelete: "set null" },
    ),
    status: ambulanceBookingStatusEnum("status")
      .notNull()
      .default("requested"),
    pickupLocation: geographyPoint("pickup_location").notNull(),
    pickupAddress: text("pickup_address"),
    destinationLocation: geographyPoint("destination_location"),
    destinationAddress: text("destination_address"),
    lastProviderLocation: geographyPoint("last_provider_location"),
    lastLocationAt: timestamp("last_location_at", { withTimezone: true }),
    notes: text("notes"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("ambulance_bookings_patient_created_idx").on(
      table.patientId,
      table.createdAt,
    ),
    index("ambulance_bookings_provider_status_idx").on(
      table.assignedProviderId,
      table.status,
    ),
  ],
);

export const ambulanceDispatchEvents = pgTable(
  "ambulance_dispatch_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    bookingId: uuid("booking_id")
      .notNull()
      .references(() => ambulanceBookings.id, { onDelete: "cascade" }),
    actorUserId: uuid("actor_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    eventType: text("event_type").notNull(),
    fromStatus: text("from_status"),
    toStatus: text("to_status"),
    metadata: jsonb("metadata").$type<Record<string, unknown>>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("ambulance_dispatch_events_booking_idx").on(
      table.bookingId,
      table.createdAt,
    ),
  ],
);

export const ambulanceLocationEvents = pgTable(
  "ambulance_location_events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    providerId: uuid("provider_id")
      .notNull()
      .references(() => ambulanceProviders.id, { onDelete: "cascade" }),
    vehicleId: uuid("vehicle_id").references(() => ambulanceVehicles.id, {
      onDelete: "set null",
    }),
    bookingId: uuid("booking_id").references(() => ambulanceBookings.id, {
      onDelete: "set null",
    }),
    location: geographyPoint("location").notNull(),
    source: text("source").notNull().default("gps"),
    accuracyMeters: doublePrecision("accuracy_meters"),
    capturedAt: timestamp("captured_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [
    index("ambulance_location_events_booking_idx").on(
      table.bookingId,
      table.capturedAt,
    ),
    index("ambulance_location_events_expires_idx").on(table.expiresAt),
  ],
);
