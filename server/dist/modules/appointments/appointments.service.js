import { and, asc, desc, eq, gte, inArray, lt, sql } from "drizzle-orm";
import { isMongoObjectId, isUuid, resolvePgUserId } from "../../db/id.js";
import { getPg } from "../../db/postgres.js";
import { appointmentAuditLogs, appointments, doctorAvailabilities, doctors, followUps, payments, users, } from "../../db/schema/index.js";
import { HttpError } from "../../middleware/error-handler.js";
const OCCUPYING_STATUSES = [
    "pending_payment",
    "approved",
    "confirmed",
    "in_progress",
];
const VISIBLE_STATUSES = [
    "pending_payment",
    "approved",
    "confirmed",
    "in_progress",
    "completed",
    "cancelled",
    "no_show",
    "expired",
];
const TAB_STATUSES = {
    upcoming: ["pending_payment", "approved", "confirmed", "in_progress"],
    completed: ["completed"],
    cancelled: ["cancelled", "expired"],
    "no-show": ["no_show"],
};
function isUniqueViolation(error) {
    if (!error || typeof error !== "object")
        return false;
    const e = error;
    return e.code === "23505" || e.cause?.code === "23505";
}
function parseUtcDate(value) {
    const parsed = new Date(String(value));
    return Number.isNaN(parsed.getTime()) ? null : parsed;
}
function getUtcDateKey(date) {
    return date.toISOString().slice(0, 10);
}
function getUtcTimeSlot(date) {
    return `${String(date.getUTCHours()).padStart(2, "0")}:${String(date.getUTCMinutes()).padStart(2, "0")}`;
}
function generateTimeSlots(startTime, endTime, duration, date) {
    const [startHour, startMinute] = startTime.split(":").map(Number);
    const [endHour, endMinute] = endTime.split(":").map(Number);
    const start = new Date(date);
    start.setUTCHours(startHour, startMinute, 0, 0);
    const end = new Date(date);
    end.setUTCHours(endHour, endMinute, 0, 0);
    const slots = [];
    for (let cursor = start.getTime(); cursor < end.getTime(); cursor += duration * 60_000) {
        slots.push(getUtcTimeSlot(new Date(cursor)));
    }
    return slots;
}
function normalizeStatus(value) {
    const cleaned = value.trim().toLowerCase().replace(/[\s-]+/g, "_");
    switch (cleaned) {
        case "pendingpayment":
        case "pending_payment":
        case "scheduled":
            return "pending_payment";
        case "approved":
            return "approved";
        case "confirmed":
            return "confirmed";
        case "in_progress":
        case "inprogress":
            return "in_progress";
        case "complete":
        case "completed":
            return "completed";
        case "cancel":
        case "cancelled":
        case "canceled":
            return "cancelled";
        case "no_show":
        case "noshow":
            return "no_show";
        case "expired":
            return "expired";
        default:
            return null;
    }
}
function normalizeConsultationType(value) {
    const cleaned = String(value || "").trim().toLowerCase();
    if (cleaned === "in_person" || cleaned === "in-person" || cleaned === "clinic") {
        return "in_person";
    }
    return "video";
}
function allowedTransition(from, to) {
    const allowed = {
        pending_payment: ["cancelled", "expired"],
        approved: ["confirmed", "cancelled"],
        confirmed: ["in_progress", "completed", "cancelled", "no_show"],
        in_progress: ["completed", "cancelled"],
        completed: [],
        cancelled: [],
        no_show: [],
        expired: [],
    };
    return allowed[from]?.includes(to) === true;
}
async function resolveAppointmentIdOrThrow(rawId) {
    const id = rawId?.trim();
    if (!id || (!isUuid(id) && !isMongoObjectId(id))) {
        throw new HttpError(400, "Invalid appointment id");
    }
    if (isUuid(id))
        return id;
    const db = getPg();
    const [row] = await db
        .select({ id: appointments.id })
        .from(appointments)
        .where(eq(appointments.mongoId, id))
        .limit(1);
    if (!row) {
        throw new HttpError(404, "Appointment not found");
    }
    return row.id;
}
async function resolveDoctorIdOrThrow(rawId) {
    const id = rawId?.trim();
    if (!id || (!isUuid(id) && !isMongoObjectId(id))) {
        throw new HttpError(400, "Invalid doctor id");
    }
    if (isUuid(id))
        return id;
    const db = getPg();
    const [row] = await db
        .select({ id: doctors.id })
        .from(doctors)
        .where(eq(doctors.mongoId, id))
        .limit(1);
    if (!row) {
        throw new HttpError(404, "Doctor profile not found");
    }
    return row.id;
}
async function resolveDoctorIdsForSession(user) {
    const db = getPg();
    const ids = new Set();
    if (user.doctorId) {
        const raw = user.doctorId.trim();
        if (isUuid(raw)) {
            ids.add(raw);
        }
        else if (isMongoObjectId(raw)) {
            const [row] = await db
                .select({ id: doctors.id })
                .from(doctors)
                .where(eq(doctors.mongoId, raw))
                .limit(1);
            if (row)
                ids.add(row.id);
        }
    }
    const pgUserId = await resolvePgUserId({ id: user.id, email: user.email });
    if (pgUserId) {
        const [byUser] = await db
            .select({ id: doctors.id })
            .from(doctors)
            .where(eq(doctors.userId, pgUserId))
            .limit(1);
        if (byUser)
            ids.add(byUser.id);
    }
    if (ids.size === 0 && user.email) {
        const [byEmail] = await db
            .select({ id: doctors.id })
            .from(doctors)
            .where(eq(doctors.email, user.email.trim().toLowerCase()))
            .limit(1);
        if (byEmail)
            ids.add(byEmail.id);
    }
    return Array.from(ids);
}
function serializeAppointmentRow(appt, payment) {
    return {
        _id: appt.id,
        id: appt.id,
        appointmentId: appt.appointmentCode,
        patient: appt.patientId,
        doctor: appt.doctorId,
        appointmentDate: appt.appointmentDate.toISOString(),
        dateKey: appt.dateKey,
        timeSlot: appt.timeSlot,
        status: appt.status,
        consultationType: appt.consultationType,
        symptoms: appt.symptoms,
        paymentStatus: appt.paymentStatus,
        consultationSummary: appt.consultationSummary ?? null,
        payment: payment
            ? {
                status: payment.status,
                amount: Number(payment.amount),
                currency: payment.currency,
                transactionId: payment.transactionId,
                gateway: payment.gateway,
                valId: payment.valId,
                gatewayStatus: payment.gatewayStatus,
                distribution: {
                    model: "doctor-platform-v1",
                    doctorRate: Number(payment.doctorRate),
                    platformRate: Number(payment.platformRate),
                    doctorAmount: Number(payment.doctorAmount),
                    platformAmount: Number(payment.platformAmount),
                },
                initiatedAt: payment.initiatedAt?.toISOString() ?? null,
                completedAt: payment.completedAt?.toISOString() ?? null,
            }
            : null,
        videoSession: {
            provider: appt.videoProvider,
            callId: appt.videoCallId,
            meetingLink: appt.videoMeetingLink,
            joinFrom: appt.videoJoinFrom?.toISOString() ?? null,
            joinUntil: appt.videoJoinUntil?.toISOString() ?? null,
            startedAt: appt.videoStartedAt?.toISOString() ?? null,
            endedAt: appt.videoEndedAt?.toISOString() ?? null,
            durationSeconds: appt.videoDurationSeconds,
            recordingUrl: appt.videoRecordingUrl,
        },
        createdAt: appt.createdAt.toISOString(),
        updatedAt: appt.updatedAt.toISOString(),
    };
}
export async function createAppointment(user, body) {
    const patientId = await resolvePgUserId({ id: user.id, email: user.email });
    if (!patientId) {
        throw new HttpError(400, "Invalid patient ID");
    }
    const doctorId = await resolveDoctorIdOrThrow(body.doctor);
    const appointmentDate = parseUtcDate(body.appointmentDate);
    if (!appointmentDate) {
        throw new HttpError(400, "Invalid appointment date");
    }
    if (appointmentDate <= new Date()) {
        throw new HttpError(400, "Cannot book appointment in the past");
    }
    const dateKey = getUtcDateKey(appointmentDate);
    const timeSlot = getUtcTimeSlot(appointmentDate);
    const consultationType = normalizeConsultationType(body.consultationType);
    const db = getPg();
    const [[patientProfile], [doctorProfile]] = await Promise.all([
        db
            .select({
            role: users.role,
            status: users.status,
            moderation: users.moderation,
        })
            .from(users)
            .where(eq(users.id, patientId))
            .limit(1),
        db
            .select({
            status: doctors.status,
            moderation: doctors.moderation,
            consultationFee: doctors.consultationFee,
        })
            .from(doctors)
            .where(eq(doctors.id, doctorId))
            .limit(1),
    ]);
    if (!patientProfile || patientProfile.role !== "patient") {
        throw new HttpError(404, "Patient profile not found");
    }
    if (!doctorProfile) {
        throw new HttpError(404, "Doctor profile not found");
    }
    if (patientProfile.status === "inactive" ||
        patientProfile.status === "suspended" ||
        patientProfile.status === "banned" ||
        patientProfile.moderation?.state === "banned") {
        throw new HttpError(403, "Patient account is restricted from booking appointments");
    }
    if (doctorProfile.status === "inactive" ||
        doctorProfile.status === "suspended" ||
        doctorProfile.status === "banned" ||
        doctorProfile.moderation?.state === "banned") {
        throw new HttpError(403, "Doctor account is not eligible for new appointments");
    }
    const [availability] = await db
        .select()
        .from(doctorAvailabilities)
        .where(and(eq(doctorAvailabilities.doctorId, doctorId), eq(doctorAvailabilities.dayOfWeek, appointmentDate.getUTCDay()), eq(doctorAvailabilities.isActive, true)))
        .limit(1);
    if (!availability) {
        throw new HttpError(400, "Doctor is not available on this day");
    }
    const validSlots = generateTimeSlots(availability.startTime, availability.endTime, availability.slotDurationMin || 30, appointmentDate);
    if (!validSlots.includes(timeSlot)) {
        throw new HttpError(400, "Invalid time slot selection");
    }
    const payableAmount = Number(doctorProfile.consultationFee) || 500;
    const now = new Date();
    const datePart = now.toISOString().slice(0, 10).replace(/-/g, "");
    try {
        const created = await db.transaction(async (tx) => {
            const [existing] = await tx
                .select({ id: appointments.id })
                .from(appointments)
                .where(and(eq(appointments.doctorId, doctorId), eq(appointments.dateKey, dateKey), eq(appointments.timeSlot, timeSlot), inArray(appointments.status, OCCUPYING_STATUSES)))
                .limit(1);
            if (existing) {
                throw new HttpError(409, "This time slot is already booked");
            }
            const seqResult = await tx.execute(sql `SELECT nextval('appointment_seq')::text AS seq`);
            const sequence = Number(seqResult.rows[0]?.seq || 1);
            const appointmentCode = `SHF-${datePart}-${String(sequence).padStart(5, "0")}`;
            const [inserted] = await tx
                .insert(appointments)
                .values({
                appointmentCode,
                patientId,
                doctorId,
                appointmentDate,
                dateKey,
                timeSlot,
                status: "pending_payment",
                consultationType,
                symptoms: body.symptoms || "",
                paymentStatus: "unpaid",
                videoProvider: "stream",
                createdAt: now,
                updatedAt: now,
            })
                .returning({
                id: appointments.id,
                appointmentCode: appointments.appointmentCode,
            });
            await tx.insert(appointmentAuditLogs).values({
                appointmentId: inserted.id,
                action: "Appointment Created",
                performedBy: "Patient",
                fromStatus: null,
                toStatus: "pending_payment",
                createdAt: now,
            });
            return {
                insertedId: inserted.id,
                appointmentId: inserted.appointmentCode,
                payableAmount,
            };
        });
        return {
            message: "Appointment created successfully",
            insertedId: created.insertedId,
            appointmentId: created.appointmentId,
        };
    }
    catch (error) {
        if (error instanceof HttpError)
            throw error;
        if (isUniqueViolation(error)) {
            throw new HttpError(409, "This time slot is already booked");
        }
        throw error;
    }
}
export async function patchAppointmentStatus(user, id, newStatus) {
    const appointmentId = await resolveAppointmentIdOrThrow(id);
    const db = getPg();
    const [appointment] = await db
        .select()
        .from(appointments)
        .where(eq(appointments.id, appointmentId))
        .limit(1);
    if (!appointment) {
        throw new HttpError(404, "Not found");
    }
    const pgUserId = await resolvePgUserId({ id: user.id, email: user.email });
    const doctorIds = await resolveDoctorIdsForSession(user);
    const isPatientOwner = pgUserId !== null && appointment.patientId === pgUserId;
    const isDoctorOwner = doctorIds.includes(appointment.doctorId);
    if (!isPatientOwner && !isDoctorOwner) {
        throw new HttpError(403, "Not allowed to modify this appointment");
    }
    const normalized = normalizeStatus(newStatus);
    if (!normalized) {
        throw new HttpError(400, "Invalid status");
    }
    if (normalized === "approved") {
        throw new HttpError(403, "Forbidden");
    }
    if ((normalized === "confirmed" || normalized === "completed") &&
        !isDoctorOwner) {
        throw new HttpError(403, "Forbidden");
    }
    if (normalized === "cancelled") {
        if (appointment.status === "completed" ||
            appointment.status === "expired") {
            throw new HttpError(400, "Cannot cancel this appointment");
        }
        if (appointment.status !== "pending_payment") {
            const cancelDeadline = new Date(appointment.appointmentDate.getTime() - 60 * 60 * 1000);
            if (new Date() > cancelDeadline) {
                throw new HttpError(400, "Cannot cancel within 1 hour of appointment", {
                    reasonCode: "CANCELLATION_WINDOW_CLOSED",
                    cancelDeadlineUtc: cancelDeadline.toISOString(),
                });
            }
        }
    }
    const isConfirm = normalized === "confirmed";
    if (isConfirm) {
        if (!isDoctorOwner) {
            throw new HttpError(403, "Only assigned doctor can confirm appointment");
        }
        const [payment] = await db
            .select({ status: payments.status })
            .from(payments)
            .where(eq(payments.appointmentId, appointment.id))
            .limit(1);
        if (appointment.paymentStatus !== "paid" ||
            payment?.status !== "completed") {
            throw new HttpError(400, "Appointment payment must be completed before confirmation");
        }
    }
    if (!allowedTransition(appointment.status, normalized)) {
        throw new HttpError(400, "Invalid status transition");
    }
    const actor = isPatientOwner ? "Patient" : "Doctor";
    let auditAction = `${actor} changed status to ${normalized}`;
    if (normalized === "cancelled") {
        auditAction = isPatientOwner ? "Patient cancelled" : "Doctor cancelled";
    }
    else if (normalized === "expired") {
        auditAction = "System expired";
    }
    else if (normalized === "completed") {
        auditAction = "Appointment completed";
    }
    else if (isConfirm) {
        auditAction = "Appointment confirmed";
    }
    const now = new Date();
    const updateValues = {
        status: normalized,
        updatedAt: now,
    };
    if (isConfirm) {
        updateValues.videoProvider = "stream";
        updateValues.videoCallId =
            appointment.videoCallId || `consultation_${appointment.id}`;
    }
    await db.transaction(async (tx) => {
        await tx
            .update(appointments)
            .set(updateValues)
            .where(eq(appointments.id, appointment.id));
        await tx.insert(appointmentAuditLogs).values({
            appointmentId: appointment.id,
            action: auditAction,
            performedBy: actor,
            fromStatus: appointment.status,
            toStatus: normalized,
            createdAt: now,
        });
    });
    return { message: "Status updated successfully" };
}
export async function completeAppointment(user, id, body) {
    if (String(user.role).toLowerCase() !== "doctor") {
        throw new HttpError(403, "Only doctor can complete consultation");
    }
    const appointmentId = await resolveAppointmentIdOrThrow(id);
    const doctorIds = await resolveDoctorIdsForSession(user);
    const db = getPg();
    const [appointment] = await db
        .select()
        .from(appointments)
        .where(eq(appointments.id, appointmentId))
        .limit(1);
    if (!appointment) {
        throw new HttpError(404, "Appointment not found");
    }
    if (!doctorIds.includes(appointment.doctorId)) {
        throw new HttpError(403, "Only assigned doctor can complete this consultation");
    }
    const medicines = String(body.medicines || "").trim();
    const notes = String(body.notes || "").trim();
    if (!medicines && !notes) {
        throw new HttpError(400, "Please provide medicines or notes before completing call");
    }
    const now = new Date();
    const submittedBy = (await resolvePgUserId({ id: user.id, email: user.email })) ?? user.id;
    await db.transaction(async (tx) => {
        await tx
            .update(appointments)
            .set({
            status: "completed",
            updatedAt: now,
            videoEndedAt: now,
            consultationSummary: {
                medicines,
                notes,
                submittedAt: now.toISOString(),
                submittedBy,
            },
        })
            .where(eq(appointments.id, appointment.id));
        await tx.insert(appointmentAuditLogs).values({
            appointmentId: appointment.id,
            action: "Consultation completed by doctor",
            performedBy: "Doctor",
            fromStatus: appointment.status,
            toStatus: "completed",
            createdAt: now,
        });
    });
    return {
        ok: true,
        message: "Consultation completed and summary saved",
    };
}
export async function getDoctorAppointments(user) {
    const doctorIds = await resolveDoctorIdsForSession(user);
    if (doctorIds.length === 0) {
        throw new HttpError(401, "Missing authenticated doctor id");
    }
    const db = getPg();
    const rows = await db
        .select({
        appt: appointments,
        payment: payments,
        patient: {
            id: users.id,
            fullName: users.fullName,
            email: users.email,
            phone: users.phone,
            profileImage: users.profileImage,
        },
    })
        .from(appointments)
        .leftJoin(payments, eq(payments.appointmentId, appointments.id))
        .leftJoin(users, eq(users.id, appointments.patientId))
        .where(inArray(appointments.doctorId, doctorIds))
        .orderBy(desc(appointments.appointmentDate));
    return {
        totalAppointments: rows.length,
        appointments: rows.map(({ appt, payment, patient }) => ({
            ...serializeAppointmentRow(appt, payment),
            patientInfo: patient
                ? {
                    _id: patient.id,
                    fullName: patient.fullName,
                    email: patient.email,
                    phone: patient.phone,
                    profileImage: patient.profileImage,
                }
                : null,
        })),
    };
}
export async function getDoctorAppointmentDetail(user, appointmentId) {
    const pgAppointmentId = await resolveAppointmentIdOrThrow(appointmentId);
    const doctorIds = await resolveDoctorIdsForSession(user);
    if (doctorIds.length === 0) {
        throw new HttpError(401, "Missing authenticated doctor id");
    }
    const db = getPg();
    const [row] = await db
        .select({
        appt: appointments,
        payment: payments,
        patient: {
            id: users.id,
            fullName: users.fullName,
            email: users.email,
            phone: users.phone,
            profileImage: users.profileImage,
        },
    })
        .from(appointments)
        .leftJoin(payments, eq(payments.appointmentId, appointments.id))
        .leftJoin(users, eq(users.id, appointments.patientId))
        .where(and(eq(appointments.id, pgAppointmentId), inArray(appointments.doctorId, doctorIds)))
        .limit(1);
    if (!row) {
        throw new HttpError(404, "Appointment");
    }
    const { appt, payment, patient } = row;
    const [followUpRows, auditRows] = await Promise.all([
        db
            .select()
            .from(followUps)
            .where(and(eq(followUps.appointmentId, pgAppointmentId), inArray(followUps.doctorId, doctorIds)))
            .orderBy(desc(followUps.createdAt))
            .limit(20),
        db
            .select()
            .from(appointmentAuditLogs)
            .where(eq(appointmentAuditLogs.appointmentId, pgAppointmentId))
            .orderBy(asc(appointmentAuditLogs.createdAt)),
    ]);
    const joinFrom = appt.videoJoinFrom ??
        new Date(appt.appointmentDate.getTime() - 10 * 60 * 1000);
    const joinUntil = appt.videoJoinUntil ??
        new Date(appt.appointmentDate.getTime() + 60 * 60 * 1000);
    const now = Date.now();
    return {
        appointment: {
            ...serializeAppointmentRow(appt, payment),
            patientInfo: patient
                ? {
                    _id: patient.id,
                    fullName: patient.fullName,
                    email: patient.email,
                    phone: patient.phone,
                    profileImage: patient.profileImage,
                }
                : null,
            auditTrail: auditRows.map((a) => ({
                action: a.action,
                performedBy: a.performedBy,
                from: a.fromStatus,
                to: a.toStatus,
                at: a.createdAt.toISOString(),
            })),
        },
        followUps: followUpRows.map((item) => ({
            _id: item.id,
            instructions: item.instructions.trim(),
            notes: item.notes.trim(),
            nextVisitAt: item.nextVisitAt?.toISOString() ?? null,
            priority: item.priority,
            createdAt: item.createdAt.toISOString(),
            updatedAt: item.updatedAt.toISOString(),
            createdByUserId: item.createdByUserId,
        })),
        videoReadiness: {
            provider: appt.videoProvider || "unknown",
            callId: appt.videoCallId,
            meetingLink: appt.videoMeetingLink,
            hasCallId: Boolean(appt.videoCallId),
            hasMeetingLink: Boolean(appt.videoMeetingLink),
            joinFrom: joinFrom.toISOString(),
            joinUntil: joinUntil.toISOString(),
            canJoinNow: now >= joinFrom.getTime() && now <= joinUntil.getTime(),
        },
    };
}
export async function getDoctorPatientHistory(user, patientId) {
    const pgPatientId = await resolvePgUserId({ id: patientId });
    if (!pgPatientId) {
        throw new HttpError(400, "Invalid patient id");
    }
    const doctorIds = await resolveDoctorIdsForSession(user);
    if (doctorIds.length === 0) {
        throw new HttpError(401, "Missing authenticated doctor id");
    }
    const db = getPg();
    const [patientRow] = await db
        .select({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        phone: users.phone,
        gender: users.gender,
        age: users.age,
        profileImage: users.profileImage,
    })
        .from(users)
        .where(eq(users.id, pgPatientId))
        .limit(1);
    const rows = await db
        .select({
        appt: appointments,
        payment: payments,
    })
        .from(appointments)
        .leftJoin(payments, eq(payments.appointmentId, appointments.id))
        .where(and(eq(appointments.patientId, pgPatientId), inArray(appointments.doctorId, doctorIds)))
        .orderBy(desc(appointments.appointmentDate))
        .limit(20);
    return {
        patient: patientRow
            ? { ...patientRow, _id: patientRow.id }
            : null,
        history: rows.map(({ appt, payment }) => serializeAppointmentRow(appt, payment)),
    };
}
export async function saveDoctorFollowUp(user, appointmentId, body) {
    const pgAppointmentId = await resolveAppointmentIdOrThrow(appointmentId);
    const instructions = String(body.instructions || "").trim();
    const notes = String(body.notes || "").trim();
    if (!instructions && !notes) {
        throw new HttpError(400, "At least instructions or notes must be provided");
    }
    let nextVisitAt = null;
    if (body.nextVisitAt) {
        nextVisitAt = parseUtcDate(body.nextVisitAt);
        if (!nextVisitAt) {
            throw new HttpError(400, "Invalid next visit date");
        }
    }
    const doctorIds = await resolveDoctorIdsForSession(user);
    if (doctorIds.length === 0) {
        throw new HttpError(401, "Missing authenticated doctor id");
    }
    const db = getPg();
    const [appointment] = await db
        .select()
        .from(appointments)
        .where(and(eq(appointments.id, pgAppointmentId), inArray(appointments.doctorId, doctorIds)))
        .limit(1);
    if (!appointment) {
        throw new HttpError(404, "Appointment");
    }
    const createdByUserId = await resolvePgUserId({
        id: user.id,
        email: user.email,
    });
    const now = new Date();
    await db.transaction(async (tx) => {
        await tx.insert(followUps).values({
            appointmentId: appointment.id,
            doctorId: appointment.doctorId,
            patientId: appointment.patientId,
            instructions,
            notes,
            priority: body.priority || "routine",
            nextVisitAt,
            createdByUserId,
            createdAt: now,
            updatedAt: now,
        });
        await tx
            .update(appointments)
            .set({ updatedAt: now })
            .where(eq(appointments.id, appointment.id));
        await tx.insert(appointmentAuditLogs).values({
            appointmentId: appointment.id,
            action: "Doctor follow-up saved",
            performedBy: "Doctor",
            fromStatus: appointment.status,
            toStatus: appointment.status,
            createdAt: now,
        });
    });
    return { saved: true };
}
export async function expirePatientAppointments(patientId) {
    const pgPatientId = await resolvePgUserId({ id: patientId });
    if (!pgPatientId) {
        throw new HttpError(400, "Invalid patient id");
    }
    const db = getPg();
    const now = new Date();
    const cutoff = new Date(Date.now() - 15 * 60 * 1000);
    await db.transaction(async (tx) => {
        const expired = await tx
            .update(appointments)
            .set({ status: "expired", updatedAt: now })
            .where(and(eq(appointments.patientId, pgPatientId), eq(appointments.status, "pending_payment"), eq(appointments.paymentStatus, "unpaid"), lt(appointments.createdAt, cutoff)))
            .returning({ id: appointments.id });
        if (expired.length > 0) {
            await tx.insert(appointmentAuditLogs).values(expired.map((row) => ({
                appointmentId: row.id,
                action: "Auto Expired",
                performedBy: "System",
                fromStatus: "pending_payment",
                toStatus: "expired",
                createdAt: now,
            })));
        }
    });
    return { success: true };
}
export async function getPatientAppointments(patientId, tab, limit) {
    const pgPatientId = await resolvePgUserId({ id: patientId });
    if (!pgPatientId) {
        throw new HttpError(400, "Invalid patient id");
    }
    const db = getPg();
    const statuses = tab && TAB_STATUSES[tab] ? TAB_STATUSES[tab] : VISIBLE_STATUSES;
    const orderCol = tab === "upcoming"
        ? asc(appointments.appointmentDate)
        : desc(appointments.appointmentDate);
    const baseQuery = db
        .select({
        appt: appointments,
        payment: payments,
        doctor: {
            id: doctors.id,
            fullName: doctors.fullName,
            specialization: doctors.specialization,
            profileImage: doctors.profileImage,
            consultationFee: doctors.consultationFee,
        },
    })
        .from(appointments)
        .innerJoin(doctors, eq(doctors.id, appointments.doctorId))
        .leftJoin(payments, eq(payments.appointmentId, appointments.id))
        .where(and(eq(appointments.patientId, pgPatientId), inArray(appointments.status, statuses)))
        .orderBy(orderCol);
    const rows = limit && limit > 0 ? await baseQuery.limit(Math.min(limit, 100)) : await baseQuery;
    return rows.map(({ appt, payment, doctor }) => ({
        ...serializeAppointmentRow(appt, payment),
        doctorInfo: {
            _id: doctor.id,
            fullName: doctor.fullName,
            specialization: doctor.specialization,
            profileImage: doctor.profileImage,
            consultationFee: Number(doctor.consultationFee),
        },
        doctorName: doctor.fullName,
        specialization: doctor.specialization,
    }));
}
export async function getPatientAppointmentCounts(patientId) {
    const pgPatientId = await resolvePgUserId({ id: patientId });
    if (!pgPatientId) {
        throw new HttpError(400, "Invalid patient id");
    }
    const db = getPg();
    const rows = await db
        .select({
        status: appointments.status,
        count: sql `count(*)::int`,
    })
        .from(appointments)
        .where(and(eq(appointments.patientId, pgPatientId), inArray(appointments.status, VISIBLE_STATUSES)))
        .groupBy(appointments.status);
    const counts = new Map(rows.map((r) => [r.status, Number(r.count)]));
    const countTab = (tab) => (TAB_STATUSES[tab] || []).reduce((sum, status) => sum + (counts.get(status) || 0), 0);
    const upcoming = countTab("upcoming");
    const completed = countTab("completed");
    const cancelled = countTab("cancelled");
    const noShow = countTab("no-show");
    return {
        upcoming,
        completed,
        cancelled,
        "no-show": noShow,
        total: upcoming + completed + cancelled + noShow,
    };
}
export async function getPatientAppointmentDetail(patientId, appointmentId) {
    const pgPatientId = await resolvePgUserId({ id: patientId });
    if (!pgPatientId) {
        throw new HttpError(400, "Invalid appointment or patient id");
    }
    const pgAppointmentId = await resolveAppointmentIdOrThrow(appointmentId);
    const db = getPg();
    const [row] = await db
        .select({
        appt: appointments,
        payment: payments,
        doctor: {
            id: doctors.id,
            fullName: doctors.fullName,
            email: doctors.email,
            phone: doctors.phone,
            specialization: doctors.specialization,
            profileImage: doctors.profileImage,
            consultationFee: doctors.consultationFee,
        },
    })
        .from(appointments)
        .innerJoin(doctors, eq(doctors.id, appointments.doctorId))
        .leftJoin(payments, eq(payments.appointmentId, appointments.id))
        .where(and(eq(appointments.id, pgAppointmentId), eq(appointments.patientId, pgPatientId)))
        .limit(1);
    if (!row)
        return null;
    return {
        ...serializeAppointmentRow(row.appt, row.payment),
        doctorInfo: {
            _id: row.doctor.id,
            fullName: row.doctor.fullName,
            email: row.doctor.email,
            phone: row.doctor.phone,
            specialization: row.doctor.specialization,
            profileImage: row.doctor.profileImage,
            consultationFee: Number(row.doctor.consultationFee),
        },
    };
}
export async function getDoctorPatients(user) {
    const doctorIds = await resolveDoctorIdsForSession(user);
    if (doctorIds.length === 0) {
        throw new HttpError(401, "Missing authenticated doctor id");
    }
    const doctorId = doctorIds[0];
    const db = getPg();
    const now = new Date();
    const [activeRows, pastRows, followUpRows] = await Promise.all([
        db
            .select({
            patientId: users.id,
            fullName: users.fullName,
            email: users.email,
            phone: users.phone,
            profileImage: users.profileImage,
            appointmentDate: appointments.appointmentDate,
            symptoms: appointments.symptoms,
            consultationType: appointments.consultationType,
        })
            .from(appointments)
            .innerJoin(users, eq(users.id, appointments.patientId))
            .where(and(eq(appointments.doctorId, doctorId), gte(appointments.appointmentDate, now), inArray(appointments.status, ["approved", "confirmed"])))
            .orderBy(asc(appointments.appointmentDate)),
        db
            .select({
            patientId: users.id,
            fullName: users.fullName,
            email: users.email,
            phone: users.phone,
            profileImage: users.profileImage,
            appointmentDate: appointments.appointmentDate,
            symptoms: appointments.symptoms,
            consultationType: appointments.consultationType,
        })
            .from(appointments)
            .innerJoin(users, eq(users.id, appointments.patientId))
            .where(and(eq(appointments.doctorId, doctorId), lt(appointments.appointmentDate, now)))
            .orderBy(desc(appointments.appointmentDate)),
        db
            .select({
            patientId: followUps.patientId,
            nextVisitAt: followUps.nextVisitAt,
        })
            .from(followUps)
            .where(eq(followUps.doctorId, doctorId)),
    ]);
    const nowMs = now.getTime();
    const metrics = new Map();
    for (const row of followUpRows) {
        const current = metrics.get(row.patientId) || {
            followUpDueCount: 0,
            followUpOverdueCount: 0,
            nextFollowUpAt: null,
        };
        if (row.nextVisitAt) {
            const visitTs = row.nextVisitAt.getTime();
            if (visitTs < nowMs - 24 * 60 * 60 * 1000) {
                current.followUpOverdueCount += 1;
            }
            else if (visitTs <= nowMs) {
                current.followUpDueCount += 1;
            }
            if (visitTs > nowMs &&
                (!current.nextFollowUpAt || visitTs < current.nextFollowUpAt.getTime())) {
                current.nextFollowUpAt = row.nextVisitAt;
            }
        }
        metrics.set(row.patientId, current);
    }
    const activeMap = new Map();
    for (const row of activeRows) {
        const existing = activeMap.get(row.patientId);
        const isVideo = row.consultationType === "video";
        if (!existing) {
            activeMap.set(row.patientId, {
                _id: row.patientId,
                fullName: row.fullName,
                email: row.email,
                phone: row.phone,
                profileImage: row.profileImage,
                nextAppointment: row.appointmentDate,
                totalUpcoming: 1,
                lastSymptoms: row.symptoms,
                lastConsultationType: row.consultationType,
                hasVideoConsultation: isVideo,
                nextVideoAppointment: isVideo ? row.appointmentDate : null,
            });
        }
        else {
            existing.totalUpcoming += 1;
            if (isVideo) {
                existing.hasVideoConsultation = true;
                if (!existing.nextVideoAppointment ||
                    row.appointmentDate < existing.nextVideoAppointment) {
                    existing.nextVideoAppointment = row.appointmentDate;
                }
            }
        }
    }
    const pastMap = new Map();
    for (const row of pastRows) {
        const existing = pastMap.get(row.patientId);
        if (!existing) {
            pastMap.set(row.patientId, {
                _id: row.patientId,
                fullName: row.fullName,
                email: row.email,
                phone: row.phone,
                profileImage: row.profileImage,
                lastVisit: row.appointmentDate,
                totalVisits: 1,
                lastSymptoms: row.symptoms,
                lastConsultationType: row.consultationType,
            });
        }
        else {
            existing.totalVisits += 1;
        }
    }
    const withMetrics = (items) => items.map((item) => {
        const m = metrics.get(item._id);
        return {
            ...item,
            followUpDueCount: m?.followUpDueCount || 0,
            followUpOverdueCount: m?.followUpOverdueCount || 0,
            nextFollowUpAt: m?.nextFollowUpAt ?? null,
        };
    });
    return {
        active: withMetrics(Array.from(activeMap.values())),
        past: withMetrics(Array.from(pastMap.values())),
    };
}
//# sourceMappingURL=appointments.service.js.map