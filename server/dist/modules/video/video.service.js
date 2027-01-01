import crypto from "node:crypto";
import { and, eq, inArray, isNull, lt } from "drizzle-orm";
import { isMongoObjectId, isUuid, resolvePgUserId } from "../../db/id.js";
import { getPg } from "../../db/postgres.js";
import { appointmentAuditLogs, appointments, doctors, users, } from "../../db/schema/index.js";
import { HttpError } from "../../middleware/error-handler.js";
import { generateVideoToken, getStreamApiKey, getStreamServerClient, getStreamWebhookSecret, } from "./stream.js";
const JOINABLE_STATUSES = ["approved", "confirmed", "in_progress"];
function safeEqual(a, b) {
    const left = Buffer.from(a);
    const right = Buffer.from(b);
    return left.length === right.length && crypto.timingSafeEqual(left, right);
}
export function validateStreamWebhookSignature(env, rawBody, signature) {
    if (!signature)
        return false;
    const computed = crypto
        .createHmac("sha256", getStreamWebhookSecret(env))
        .update(rawBody)
        .digest("hex");
    return safeEqual(computed, signature);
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
export async function createVideoToken(env, user, appointmentId) {
    const pgAppointmentId = await resolveAppointmentIdOrThrow(appointmentId);
    const db = getPg();
    const [appointment] = await db
        .select()
        .from(appointments)
        .where(eq(appointments.id, pgAppointmentId))
        .limit(1);
    if (!appointment) {
        throw new HttpError(404, "Appointment not found");
    }
    const pgUserId = await resolvePgUserId({ id: user.id, email: user.email });
    const role = String(user.role).toLowerCase();
    let doctorProfileId = null;
    if (role === "doctor") {
        if (user.doctorId && isUuid(user.doctorId)) {
            doctorProfileId = user.doctorId;
        }
        else if (user.doctorId && isMongoObjectId(user.doctorId)) {
            const [row] = await db
                .select({ id: doctors.id })
                .from(doctors)
                .where(eq(doctors.mongoId, user.doctorId))
                .limit(1);
            doctorProfileId = row?.id ?? null;
        }
        if (!doctorProfileId && pgUserId) {
            const [byUser] = await db
                .select({ id: doctors.id })
                .from(doctors)
                .where(eq(doctors.userId, pgUserId))
                .limit(1);
            doctorProfileId = byUser?.id ?? null;
        }
    }
    const isDoctorOwner = role === "doctor" && doctorProfileId === appointment.doctorId;
    const isPatientOwner = role === "patient" && pgUserId !== null && pgUserId === appointment.patientId;
    if (!isDoctorOwner && !isPatientOwner) {
        throw new HttpError(403, "Forbidden");
    }
    const canBypass = env.NODE_ENV !== "production";
    if (!JOINABLE_STATUSES.includes(appointment.status) &&
        !canBypass) {
        throw new HttpError(403, "Consultation is not available for this appointment status");
    }
    const joinFrom = appointment.videoJoinFrom ??
        new Date(appointment.appointmentDate.getTime() - 10 * 60 * 1000);
    const joinUntil = appointment.videoJoinUntil ??
        new Date(appointment.appointmentDate.getTime() + 60 * 60 * 1000);
    const now = new Date();
    if ((now < joinFrom || now > joinUntil) && !canBypass) {
        throw new HttpError(403, "Consultation can only be joined from 10 minutes before until 60 minutes after appointment time.");
    }
    let callId = appointment.videoCallId;
    if (!callId) {
        if (appointment.consultationType !== "video" ||
            appointment.paymentStatus !== "paid") {
            if (!canBypass) {
                throw new HttpError(409, "Video session not initialized for this appointment");
            }
        }
        callId = `consultation_${appointment.id}`;
        const meetingLink = env.NEXT_PUBLIC_APP_URL
            ? `${env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, "")}/consultation/${appointment.id}`
            : `/consultation/${appointment.id}`;
        await db.transaction(async (tx) => {
            await tx
                .update(appointments)
                .set({
                videoProvider: "stream",
                videoCallId: callId,
                videoMeetingLink: meetingLink,
                videoJoinFrom: joinFrom,
                videoJoinUntil: joinUntil,
                updatedAt: now,
            })
                .where(eq(appointments.id, appointment.id));
            await tx.insert(appointmentAuditLogs).values({
                appointmentId: appointment.id,
                action: "Video session auto-initialized",
                performedBy: "System",
                fromStatus: appointment.status,
                toStatus: appointment.status,
                createdAt: now,
            });
        });
    }
    const [doctorProfile] = await db
        .select({ id: doctors.id, userId: doctors.userId, email: doctors.email })
        .from(doctors)
        .where(eq(doctors.id, appointment.doctorId))
        .limit(1);
    let doctorUserId = doctorProfile?.userId ?? null;
    if (!doctorUserId && doctorProfile?.email) {
        const [doctorUser] = await db
            .select({ id: users.id })
            .from(users)
            .where(eq(users.email, doctorProfile.email.toLowerCase()))
            .limit(1);
        doctorUserId = doctorUser?.id ?? null;
    }
    const resolvedDoctorUserId = doctorUserId ?? appointment.doctorId;
    const resolvedPatientUserId = appointment.patientId;
    const callerUserId = pgUserId ?? user.id;
    const streamClient = getStreamServerClient(env);
    const call = streamClient.video.call("default", callId);
    await call.getOrCreate({
        data: {
            created_by_id: callerUserId,
            members: [
                { user_id: resolvedDoctorUserId },
                { user_id: resolvedPatientUserId },
                { user_id: callerUserId },
            ].filter((member, index, all) => all.findIndex((item) => item.user_id === member.user_id) === index),
            custom: { appointmentId: appointment.id },
        },
    });
    return {
        apiKey: getStreamApiKey(env),
        token: generateVideoToken(env, callerUserId),
        callId,
        userId: callerUserId,
        userName: user.name || "Shifa User",
        userRole: user.role || "unknown",
    };
}
export async function markNoShowAppointments(now = new Date()) {
    const db = getPg();
    const threshold = new Date(now.getTime() - 15 * 60 * 1000);
    const updated = await db
        .update(appointments)
        .set({ status: "no_show", updatedAt: now })
        .where(and(eq(appointments.status, "confirmed"), lt(appointments.appointmentDate, threshold), isNull(appointments.videoStartedAt)))
        .returning({ id: appointments.id });
    return updated.length;
}
function extractCallId(event) {
    if (typeof event.call?.id === "string")
        return event.call.id;
    if (typeof event.call_id === "string")
        return event.call_id;
    if (typeof event.callId === "string")
        return event.callId;
    const cid = event.call_cid || event.callCid;
    if (typeof cid === "string" && cid.includes(":"))
        return cid.split(":")[1];
    return null;
}
function extractDate(value, fallback = new Date()) {
    if (!value)
        return fallback;
    const date = new Date(String(value));
    return Number.isNaN(date.getTime()) ? fallback : date;
}
function extractDuration(event) {
    const candidates = [
        event.duration_seconds,
        event.call?.session?.duration_seconds,
        event.call_session?.duration_seconds,
        event.session?.duration_seconds,
    ];
    return candidates.find((value) => typeof value === "number" && Number.isFinite(value));
}
export async function handleStreamWebhookEvent(event) {
    const eventType = event.type;
    const callId = extractCallId(event);
    if (!eventType || !callId) {
        return { ok: false, message: "Missing event type or call id" };
    }
    const db = getPg();
    if (eventType === "call.session_started") {
        const startedAt = extractDate(event.call_session?.started_at || event.call?.session?.started_at);
        const updated = await db
            .update(appointments)
            .set({
            status: "in_progress",
            videoStartedAt: startedAt,
            updatedAt: new Date(),
        })
            .where(and(eq(appointments.videoCallId, callId), inArray(appointments.status, ["approved", "confirmed"])))
            .returning({ id: appointments.id });
        return { ok: true, modifiedCount: updated.length };
    }
    if (eventType === "call.session_ended") {
        const endedAt = extractDate(event.call_session?.ended_at || event.call?.session?.ended_at);
        const duration = extractDuration(event);
        const updated = await db
            .update(appointments)
            .set({
            status: "completed",
            videoEndedAt: endedAt,
            ...(duration !== undefined ? { videoDurationSeconds: Math.round(duration) } : {}),
            updatedAt: new Date(),
        })
            .where(and(eq(appointments.videoCallId, callId), eq(appointments.status, "in_progress")))
            .returning({ id: appointments.id });
        return { ok: true, modifiedCount: updated.length };
    }
    if (eventType === "call.recording_ready") {
        const recordingUrl = event.recording?.url ||
            event.call_recording?.url ||
            event.recording_url ||
            event.url ||
            null;
        if (!recordingUrl) {
            return { ok: false, message: "Recording URL missing" };
        }
        const updated = await db
            .update(appointments)
            .set({
            videoRecordingUrl: String(recordingUrl),
            updatedAt: new Date(),
        })
            .where(eq(appointments.videoCallId, callId))
            .returning({ id: appointments.id });
        return { ok: true, modifiedCount: updated.length };
    }
    return { ok: true, ignored: true };
}
//# sourceMappingURL=video.service.js.map