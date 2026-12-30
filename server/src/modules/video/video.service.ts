import crypto from "node:crypto";
import { ObjectId, type Document } from "mongodb";
import { collections, dbConnect } from "../../db/mongo.js";
import { HttpError } from "../../middleware/error-handler.js";
import type { SessionUser } from "../../middleware/auth.js";
import type { Env } from "../../config/env.js";
import {
  generateVideoToken,
  getStreamApiKey,
  getStreamServerClient,
  getStreamWebhookSecret,
} from "./stream.js";

const JOINABLE_STATUSES = ["Approved", "Confirmed", "confirmed", "in-progress"];

function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}

export function validateStreamWebhookSignature(
  env: Env,
  rawBody: string,
  signature: string | null,
) {
  if (!signature) return false;
  const computed = crypto
    .createHmac("sha256", getStreamWebhookSecret(env))
    .update(rawBody)
    .digest("hex");
  return safeEqual(computed, signature);
}

export async function createVideoToken(
  env: Env,
  user: SessionUser,
  appointmentId: string,
) {
  if (!ObjectId.isValid(appointmentId)) {
    throw new HttpError(400, "Invalid appointment id");
  }
  const appointments = await dbConnect<Document>(collections.APPOINTMENTS);
  const appointment = await appointments.findOne({
    _id: new ObjectId(appointmentId),
  });
  if (!appointment) {
    throw new HttpError(404, "Appointment not found");
  }

  const doctorId = String(appointment.doctor);
  const patientId = String(appointment.patient);
  const role = String(user.role).toLowerCase();
  const isDoctorOwner =
    role === "doctor" &&
    (doctorId === user.id ||
      (Boolean(user.doctorId) && doctorId === user.doctorId));
  const isPatientOwner = role === "patient" && patientId === user.id;
  if (!isDoctorOwner && !isPatientOwner) {
    throw new HttpError(403, "Forbidden");
  }

  const isPaidVideo =
    appointment.consultationType === "video" &&
    appointment.paymentStatus === "paid";
  const canBypass = env.NODE_ENV !== "production";
  if (
    !JOINABLE_STATUSES.includes(String(appointment.status)) &&
    !isPaidVideo &&
    !canBypass
  ) {
    throw new HttpError(
      403,
      "Consultation is not available for this appointment status",
    );
  }

  const appointmentDate = new Date(appointment.appointmentDate);
  const persistedJoinFrom = appointment.videoSession?.joinFrom;
  const persistedJoinUntil = appointment.videoSession?.joinUntil;
  const joinFrom = persistedJoinFrom
    ? new Date(persistedJoinFrom)
    : new Date(appointmentDate.getTime() - 10 * 60 * 1000);
  const joinUntil = persistedJoinUntil
    ? new Date(persistedJoinUntil)
    : new Date(appointmentDate.getTime() + 60 * 60 * 1000);
  const now = new Date();
  if (
    (now < joinFrom || now > joinUntil) &&
    !isPaidVideo &&
    !canBypass
  ) {
    throw new HttpError(
      403,
      "Consultation can only be joined from 10 minutes before until 60 minutes after appointment time.",
    );
  }

  let callId = appointment.videoSession?.callId;
  if (!callId) {
    if (
      appointment.consultationType !== "video" ||
      appointment.paymentStatus !== "paid"
    ) {
      if (!canBypass) {
        throw new HttpError(
          409,
          "Video session not initialized for this appointment",
        );
      }
    }
    callId = `consultation_${appointment._id.toString()}`;
    await appointments.updateOne(
      { _id: appointment._id },
      ({
        $set: {
          videoSession: {
            provider: "stream",
            ...(appointment.videoSession || {}),
            callId,
            meetingLink: env.NEXT_PUBLIC_APP_URL
              ? `${env.NEXT_PUBLIC_APP_URL.replace(/\/+$/, "")}/consultation/${appointment._id}`
              : `/consultation/${appointment._id}`,
            joinFrom,
            joinUntil,
            createdAt: appointment.videoSession?.createdAt || now,
          },
          updatedAt: now,
        },
        $push: {
          auditTrail: {
            action: "Video session auto-initialized",
            performedBy: "System",
            from: appointment.status,
            to: appointment.status,
            at: now,
          },
        },
      }) as any,
    );
  }

  const users = await dbConnect<Document>(collections.USERS);
  const doctors = await dbConnect<Document>(collections.DOCTORS);
  const [patientUser, doctorProfile] = await Promise.all([
    users.findOne({ _id: appointment.patient }),
    doctors.findOne({ _id: appointment.doctor }),
  ]);
  let doctorUser = await users.findOne({ doctorId: appointment.doctor });
  if (!doctorUser && doctorProfile?.email) {
    doctorUser = await users.findOne({
      email: String(doctorProfile.email).toLowerCase(),
    });
  }
  const patientUserId = patientId;
  const doctorUserId =
    doctorUser?._id?.toString?.() ||
    doctorId;

  if (!patientUserId || !doctorUserId) {
    throw new HttpError(409, "Unable to resolve consultation participants");
  }

  const streamClient = getStreamServerClient(env) as any;
  const call = streamClient.video.call("default", callId);
  await call.getOrCreate({
    data: {
      created_by_id: user.id,
      members: [
        { user_id: doctorUserId },
        { user_id: patientUserId },
        { user_id: user.id },
      ].filter(
        (member, index, all) =>
          all.findIndex((item) => item.user_id === member.user_id) === index,
      ),
      custom: { appointmentId: appointment._id.toString() },
    },
  });

  return {
    apiKey: getStreamApiKey(env),
    token: generateVideoToken(env, user.id),
    callId,
    userId: user.id,
    userName: user.name || "Shifa User",
    userRole: user.role || "unknown",
  };
}

export async function markNoShowAppointments(now = new Date()) {
  const appointments = await dbConnect<Document>(collections.APPOINTMENTS);
  const threshold = new Date(now.getTime() - 15 * 60 * 1000);
  const result = await appointments.updateMany(
    {
      status: { $in: ["Confirmed", "confirmed"] },
      appointmentDate: { $lt: threshold },
      $or: [
        { "videoSession.startedAt": { $exists: false } },
        { "videoSession.startedAt": null },
      ],
    },
    {
      $set: { status: "no-show", updatedAt: new Date() },
    } as any,
  );
  return result.modifiedCount;
}

function extractCallId(event: Document) {
  if (typeof event.call?.id === "string") return event.call.id;
  if (typeof event.call_id === "string") return event.call_id;
  if (typeof event.callId === "string") return event.callId;
  const cid = event.call_cid || event.callCid;
  if (typeof cid === "string" && cid.includes(":")) return cid.split(":")[1];
  return null;
}

function extractDate(value: unknown, fallback = new Date()) {
  if (!value) return fallback;
  const date = new Date(String(value));
  return Number.isNaN(date.getTime()) ? fallback : date;
}

function extractDuration(event: Document) {
  const candidates = [
    event.duration_seconds,
    event.call?.session?.duration_seconds,
    event.call_session?.duration_seconds,
    event.session?.duration_seconds,
  ];
  return candidates.find(
    (value) => typeof value === "number" && Number.isFinite(value),
  ) as number | undefined;
}

export async function handleStreamWebhookEvent(event: Document) {
  const eventType = event.type;
  const callId = extractCallId(event);
  if (!eventType || !callId) {
    return { ok: false, message: "Missing event type or call id" };
  }
  const appointments = await dbConnect<Document>(collections.APPOINTMENTS);

  if (eventType === "call.session_started") {
    const startedAt = extractDate(
      event.call_session?.started_at || event.call?.session?.started_at,
    );
    const result = await appointments.updateOne(
      {
        "videoSession.callId": callId,
        status: { $in: ["Confirmed", "confirmed"] },
      },
      {
        $set: {
          status: "in-progress",
          "videoSession.startedAt": startedAt,
          updatedAt: new Date(),
        },
      },
    );
    return { ok: true, modifiedCount: result.modifiedCount };
  }
  if (eventType === "call.session_ended") {
    const endedAt = extractDate(
      event.call_session?.ended_at || event.call?.session?.ended_at,
    );
    const duration = extractDuration(event);
    const result = await appointments.updateOne(
      { "videoSession.callId": callId, status: "in-progress" },
      ({
        $set: {
          status: "completed",
          "videoSession.endedAt": endedAt,
          ...(duration !== undefined
            ? { "videoSession.durationSeconds": duration }
            : {}),
          updatedAt: new Date(),
        },
      }) as any,
    );
    return { ok: true, modifiedCount: result.modifiedCount };
  }
  if (eventType === "call.recording_ready") {
    const recordingUrl =
      event.recording?.url ||
      event.call_recording?.url ||
      event.recording_url ||
      event.url ||
      null;
    if (!recordingUrl) {
      return { ok: false, message: "Recording URL missing" };
    }
    const result = await appointments.updateOne(
      { "videoSession.callId": callId },
      {
        $set: { "videoSession.recordingUrl": recordingUrl, updatedAt: new Date() },
      },
    );
    return { ok: true, modifiedCount: result.modifiedCount };
  }
  return { ok: true, ignored: true };
}
