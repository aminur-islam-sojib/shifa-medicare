import { pgEnum } from "drizzle-orm/pg-core";
export const userRoleEnum = pgEnum("user_role", [
    "patient",
    "doctor",
    "admin",
    "ambulance_provider",
]);
export const authProviderEnum = pgEnum("auth_provider", [
    "credentials",
    "google",
]);
export const accountStatusEnum = pgEnum("account_status", [
    "active",
    "inactive",
    "suspended",
    "banned",
]);
export const approvalStatusEnum = pgEnum("approval_status", [
    "pending",
    "approved",
    "rejected",
]);
export const appointmentStatusEnum = pgEnum("appointment_status", [
    "pending_payment",
    "approved",
    "confirmed",
    "in_progress",
    "completed",
    "cancelled",
    "no_show",
    "expired",
]);
export const consultationTypeEnum = pgEnum("consultation_type", [
    "video",
    "in_person",
]);
export const paymentStatusEnum = pgEnum("payment_status", [
    "unpaid",
    "paid",
    "refunded",
]);
export const paymentRecordStatusEnum = pgEnum("payment_record_status", [
    "pending",
    "completed",
    "failed",
    "refunded",
]);
export const followUpPriorityEnum = pgEnum("follow_up_priority", [
    "routine",
    "important",
    "urgent",
]);
export const vehicleStatusEnum = pgEnum("vehicle_status", [
    "active",
    "inactive",
    "maintenance",
]);
export const dispatchStatusEnum = pgEnum("dispatch_status", [
    "offline",
    "idle",
    "dispatched",
    "busy",
]);
export const ambulanceBookingStatusEnum = pgEnum("ambulance_booking_status", [
    "requested",
    "accepted",
    "en_route",
    "arrived",
    "completed",
    "rejected",
    "cancelled",
]);
export const auditEntityTypeEnum = pgEnum("audit_entity_type", [
    "patient",
    "doctor",
    "appointment",
    "ambulance_provider",
    "settings",
]);
export const ticketStatusEnum = pgEnum("ticket_status", [
    "open",
    "in_progress",
    "resolved",
    "closed",
]);
//# sourceMappingURL=enums.js.map