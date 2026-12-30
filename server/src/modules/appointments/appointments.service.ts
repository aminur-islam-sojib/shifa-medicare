import { ObjectId, type Document } from "mongodb";
import { collections, dbConnect } from "../../db/mongo.js";
import { HttpError } from "../../middleware/error-handler.js";
import type { SessionUser } from "../../middleware/auth.js";

const OCCUPYING_STATUSES = ["PendingPayment", "Confirmed", "Approved"];
const VISIBLE_STATUSES = [
  "PendingPayment",
  "scheduled",
  "Confirmed",
  "confirmed",
  "in-progress",
  "Approved",
  "completed",
  "Completed",
  "complete",
  "Cancelled",
  "cancelled",
  "no-show",
  "Expired",
];

const TAB_STATUSES: Record<string, string[]> = {
  upcoming: [
    "PendingPayment",
    "scheduled",
    "Approved",
    "Confirmed",
    "confirmed",
    "in-progress",
  ],
  completed: ["completed", "complete", "Completed"],
  cancelled: ["Cancelled", "cancelled", "Expired"],
  "no-show": ["no-show"],
};

function isValidObjectId(value: unknown) {
  return ObjectId.isValid(String(value || ""));
}

function parseUtcDate(value: unknown): Date | null {
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function getUtcDateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

function getUtcTimeSlot(date: Date) {
  return `${String(date.getUTCHours()).padStart(2, "0")}:${String(
    date.getUTCMinutes(),
  ).padStart(2, "0")}`;
}

function generateTimeSlots(
  startTime: string,
  endTime: string,
  duration: number,
  date: Date,
) {
  const [startHour, startMinute] = startTime.split(":").map(Number);
  const [endHour, endMinute] = endTime.split(":").map(Number);
  const start = new Date(date);
  start.setUTCHours(startHour, startMinute, 0, 0);
  const end = new Date(date);
  end.setUTCHours(endHour, endMinute, 0, 0);
  const slots: string[] = [];
  for (let cursor = start.getTime(); cursor < end.getTime(); cursor += duration * 60_000) {
    const slot = new Date(cursor);
    slots.push(getUtcTimeSlot(slot));
  }
  return slots;
}

export async function createAppointment(user: SessionUser, body: {
  doctor: string;
  appointmentDate: string;
  consultationType: string;
  symptoms?: string;
  amount?: number | string;
}) {
  if (!isValidObjectId(user.id) || !isValidObjectId(body.doctor)) {
    throw new HttpError(400, "Invalid patient or doctor ID");
  }

  const appointmentDate = parseUtcDate(body.appointmentDate);
  if (!appointmentDate) {
    throw new HttpError(400, "Invalid appointment date");
  }
  if (appointmentDate <= new Date()) {
    throw new HttpError(400, "Cannot book appointment in the past");
  }

  const dateKey = getUtcDateKey(appointmentDate);
  const timeSlot = getUtcTimeSlot(appointmentDate);
  const [appointments, counters, users, doctors, availabilityCollection] =
    await Promise.all([
      dbConnect<Document>(collections.APPOINTMENTS),
      dbConnect<Document>(collections.COUNTERS),
      dbConnect<Document>(collections.USERS),
      dbConnect<Document>(collections.DOCTORS),
      dbConnect<Document>(collections.DOCTOR_AVAILABILITIES),
    ]);

  const [patientProfile, doctorProfile] = await Promise.all([
    users.findOne(
      { _id: new ObjectId(user.id) },
      { projection: { role: 1, status: 1, isBanned: 1, moderation: 1 } },
    ),
    doctors.findOne(
      { _id: new ObjectId(body.doctor) },
      {
        projection: {
          status: 1,
          isBanned: 1,
          moderation: 1,
          consultationFee: 1,
        },
      },
    ),
  ]);

  if (!patientProfile || patientProfile.role !== "patient") {
    throw new HttpError(404, "Patient profile not found");
  }
  if (!doctorProfile) {
    throw new HttpError(404, "Doctor profile not found");
  }

  if (
    patientProfile.status === "inactive" ||
    patientProfile.isBanned === true ||
    patientProfile.moderation?.state === "banned"
  ) {
    throw new HttpError(
      403,
      "Patient account is restricted from booking appointments",
    );
  }
  if (
    doctorProfile.status === "inactive" ||
    doctorProfile.isBanned === true ||
    doctorProfile.moderation?.state === "banned"
  ) {
    throw new HttpError(
      403,
      "Doctor account is not eligible for new appointments",
    );
  }

  await appointments.updateMany(
    {
      status: "PendingPayment",
      paymentStatus: "unpaid",
      createdAt: { $lte: new Date(Date.now() - 15 * 60 * 1000) },
    },
    ({
      $set: { status: "Expired", updatedAt: new Date() },
      $push: {
        auditTrail: {
          action: "Auto Expired",
          performedBy: "System",
          from: "PendingPayment",
          to: "Expired",
          at: new Date(),
        },
      },
    }) as any,
  );

  const availability = await availabilityCollection.findOne({
    doctorId: new ObjectId(body.doctor),
    dayOfWeek: appointmentDate.getUTCDay(),
    isActive: true,
  });
  if (!availability) {
    throw new HttpError(400, "Doctor is not available on this day");
  }

  const duration = Number(availability.slotDuration || 30);
  const validSlots = generateTimeSlots(
    String(availability.startTime),
    String(availability.endTime),
    duration,
    appointmentDate,
  );
  if (!validSlots.includes(timeSlot)) {
    throw new HttpError(400, "Invalid time slot selection");
  }

  const counter = await counters.findOneAndUpdate(
    { _id: "appointment" } as any,
    { $inc: { seq: 1 } } as any,
    { upsert: true, returnDocument: "after" },
  );
  const sequence = Number(counter?.seq || 1);

  const existing = await appointments.findOne({
    doctor: new ObjectId(body.doctor),
    dateKey,
    timeSlot,
    status: { $in: OCCUPYING_STATUSES },
  });
  if (existing) {
    throw new HttpError(409, "This time slot is already booked");
  }

  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const appointmentId = `SHF-${datePart}-${String(sequence).padStart(5, "0")}`;
  const payableAmount =
    doctorProfile.consultationFee !== undefined &&
    doctorProfile.consultationFee !== null &&
    Number.isFinite(Number(doctorProfile.consultationFee))
      ? Number(doctorProfile.consultationFee)
      : 500;
  const doctorAmount = Number((payableAmount * 0.8).toFixed(2));
  const platformAmount = Number((payableAmount * 0.2).toFixed(2));
  const now = new Date();

  try {
    const result = await appointments.insertOne({
      appointmentId,
      patient: new ObjectId(user.id),
      doctor: new ObjectId(body.doctor),
      appointmentDate,
      dateKey,
      timeSlot,
      status: "PendingPayment",
      consultationType: body.consultationType,
      symptoms: body.symptoms || "",
      paymentStatus: "unpaid",
      payment: {
        status: "pending",
        amount: payableAmount,
        currency: "BDT",
        distribution: {
          model: "doctor-platform-v1",
          doctorRate: 0.8,
          platformRate: 0.2,
          doctorAmount,
          platformAmount,
          calculatedAt: now,
        },
      },
      videoSession: { provider: "stream", callId: null },
      createdAt: now,
      updatedAt: now,
      auditTrail: [{
        action: "Appointment Created",
        performedBy: "Patient",
        from: null,
        to: "PendingPayment",
        at: now,
      }],
    });
    return {
      message: "Appointment created successfully",
      insertedId: result.insertedId,
      appointmentId,
    };
  } catch (error) {
    if (
      typeof error === "object" &&
      error !== null &&
      "code" in error &&
      error.code === 11000
    ) {
      throw new HttpError(409, "This time slot is already booked");
    }
    throw error;
  }
}

function normalizeStatus(value: string) {
  const lower = value.trim().toLowerCase();
  return lower === "complete" || lower === "completed"
    ? "completed"
    : value;
}

function allowedTransition(from: string, to: string) {
  const allowed: Record<string, string[]> = {
    scheduled: ["confirmed", "cancelled", "no-show"],
    confirmed: ["in-progress", "cancelled", "no-show"],
    "in-progress": ["completed", "cancelled"],
    completed: [],
    cancelled: [],
    "no-show": [],
    PendingPayment: ["Cancelled"],
    Approved: ["Confirmed", "Cancelled"],
    Confirmed: ["completed", "Completed", "Cancelled"],
    Completed: [],
    Cancelled: [],
    Expired: [],
  };
  return allowed[from]?.includes(to) === true;
}

export async function patchAppointmentStatus(
  user: SessionUser,
  id: string,
  newStatus: string,
) {
  if (!isValidObjectId(id)) {
    throw new HttpError(400, "Invalid ID");
  }
  const appointments = await dbConnect<Document>(collections.APPOINTMENTS);
  const appointment = await appointments.findOne({ _id: new ObjectId(id) });
  if (!appointment) {
    throw new HttpError(404, "Not found");
  }

  const isPatientOwner = String(appointment.patient) === user.id;
  const doctorId = String(appointment.doctor);
  const isDoctorOwner =
    doctorId === user.id || (user.doctorId && doctorId === user.doctorId);
  if (!isPatientOwner && !isDoctorOwner) {
    throw new HttpError(403, "Not allowed to modify this appointment");
  }

  const normalized = normalizeStatus(newStatus);
  if (normalized === "Approved") {
    throw new HttpError(403, "Forbidden");
  }
  if (["Confirmed", "completed"].includes(normalized) && !isDoctorOwner) {
    throw new HttpError(403, "Forbidden");
  }

  if (newStatus === "Cancelled") {
    if (!isPatientOwner) {
      const appointmentTime = parseUtcDate(appointment.appointmentDate);
      if (!appointmentTime) {
        throw new HttpError(400, "Invalid appointment time");
      }
      const cancelDeadline = new Date(
        appointmentTime.getTime() - 60 * 60 * 1000,
      );
      if (new Date() > cancelDeadline) {
        throw new HttpError(
          400,
          "Cannot cancel within 1 hour of appointment",
          {
            reasonCode: "CANCELLATION_WINDOW_CLOSED",
            cancelDeadlineUtc: cancelDeadline.toISOString(),
          },
        );
      }
    }
    if (
      ["completed", "Completed", "complete"].includes(appointment.status) ||
      appointment.status === "Expired"
    ) {
      throw new HttpError(400, "Cannot cancel this appointment");
    }
  }

  if (!allowedTransition(String(appointment.status), normalized)) {
    throw new HttpError(400, "Invalid status transition");
  }

  const isConfirm =
    normalized === "Confirmed" || normalized === "confirmed";
  if (isConfirm) {
    if (!isDoctorOwner) {
      throw new HttpError(403, "Only assigned doctor can confirm appointment");
    }
    if (
      appointment.paymentStatus !== "paid" ||
      appointment.payment?.status !== "completed"
    ) {
      throw new HttpError(
        400,
        "Appointment payment must be completed before confirmation",
      );
    }
  }

  let auditAction = `${isPatientOwner ? "Patient" : "Doctor"} changed status to ${normalized}`;
  if (normalized === "Cancelled") auditAction = "Patient cancelled";
  if (normalized === "Expired") auditAction = "System expired";
  if (normalized === "completed") auditAction = "Appointment completed";
  if (appointment.status === "PendingPayment" && normalized === "Confirmed") {
    auditAction = "Appointment confirmed";
  }

  const $set: Document = { status: normalized, updatedAt: new Date() };
  if (isConfirm) {
    const callId =
      appointment.videoSession?.callId ||
      `consultation_${appointment._id.toString()}`;
    $set.videoSession = {
      provider: "stream",
      ...(appointment.videoSession || {}),
      callId,
    };
  }

  await appointments.updateOne(
    { _id: appointment._id },
    ({
      $set,
      $push: {
        auditTrail: {
          action: auditAction,
          performedBy: isPatientOwner ? "Patient" : "Doctor",
          from: appointment.status,
          to: normalized,
          at: new Date(),
        },
      },
    }) as any,
  );
  return { message: "Status updated successfully" };
}

export async function completeAppointment(
  user: SessionUser,
  id: string,
  body: { medicines?: string; notes?: string },
) {
  if (String(user.role).toLowerCase() !== "doctor") {
    throw new HttpError(403, "Only doctor can complete consultation");
  }
  if (!isValidObjectId(id)) {
    throw new HttpError(400, "Invalid appointment id");
  }
  const appointments = await dbConnect<Document>(collections.APPOINTMENTS);
  const appointment = await appointments.findOne({ _id: new ObjectId(id) });
  if (!appointment) {
    throw new HttpError(404, "Appointment not found");
  }
  const appointmentDoctorId = String(appointment.doctor);
  if (
    appointmentDoctorId !== user.id &&
    !(user.doctorId && appointmentDoctorId === user.doctorId)
  ) {
    throw new HttpError(
      403,
      "Only assigned doctor can complete this consultation",
    );
  }
  const medicines = String(body.medicines || "").trim();
  const notes = String(body.notes || "").trim();
  if (!medicines && !notes) {
    throw new HttpError(
      400,
      "Please provide medicines or notes before completing call",
    );
  }
  const now = new Date();
  await appointments.updateOne(
    { _id: appointment._id },
    ({
      $set: {
        status: "completed",
        updatedAt: now,
        consultationSummary: {
          medicines,
          notes,
          submittedAt: now,
          submittedBy: user.id,
        },
        "videoSession.endedAt": now,
      },
      $push: {
        auditTrail: {
          action: "Consultation completed by doctor",
          performedBy: "Doctor",
          from: appointment.status,
          to: "completed",
          at: now,
        },
      },
    }) as any,
  );
  return {
    ok: true,
    message: "Consultation completed and summary saved",
  };
}

export async function getDoctorAppointments(user: SessionUser) {
  const candidates = [user.doctorId, user.id].filter(Boolean) as string[];
  const ids = Array.from(new Set(candidates))
    .filter(isValidObjectId)
    .map((id) => new ObjectId(id));
  if (ids.length === 0) {
    throw new HttpError(401, "Missing authenticated doctor id");
  }
  const appointments = await dbConnect<Document>(collections.APPOINTMENTS);
  const users = await dbConnect<Document>(collections.USERS);
  const rows = await appointments
    .aggregate([
      { $match: { doctor: { $in: ids } } },
      {
        $lookup: {
          from: users.collectionName,
          localField: "patient",
          foreignField: "_id",
          as: "patientInfo",
        },
      },
      { $unwind: { path: "$patientInfo", preserveNullAndEmptyArrays: true } },
      { $sort: { appointmentDate: -1 } },
    ])
    .toArray();

  return {
    totalAppointments: rows.length,
    appointments: rows.map((row) => ({
      ...row,
      _id: String(row._id),
      doctor: String(row.doctor),
      patient: String(row.patient),
      patientInfo: row.patientInfo
        ? {
            _id: row.patientInfo._id ? String(row.patientInfo._id) : null,
            fullName: row.patientInfo.fullName,
            email: row.patientInfo.email,
            phone: row.patientInfo.phone,
            profileImage: row.patientInfo.profileImage,
          }
        : null,
    })),
  };
}

function resolveDoctorIds(user: SessionUser) {
  return [user.doctorId, user.id]
    .filter((id): id is string => Boolean(id) && isValidObjectId(id))
    .map((id) => new ObjectId(id));
}

export async function getDoctorAppointmentDetail(
  user: SessionUser,
  appointmentId: string,
) {
  if (!isValidObjectId(appointmentId)) {
    throw new HttpError(400, "Invalid appointment id");
  }
  const ids = resolveDoctorIds(user);
  if (ids.length === 0) {
    throw new HttpError(401, "Missing authenticated doctor id");
  }
  const appointments = await dbConnect<Document>(collections.APPOINTMENTS);
  const followUps = await dbConnect<Document>(collections.FOLLOW_UPS);
  const users = await dbConnect<Document>(collections.USERS);
  const rows = await appointments
    .aggregate([
      {
        $match: {
          _id: new ObjectId(appointmentId),
          doctor: { $in: ids },
        },
      },
      {
        $lookup: {
          from: users.collectionName,
          localField: "patient",
          foreignField: "_id",
          as: "patientInfo",
        },
      },
      { $unwind: { path: "$patientInfo", preserveNullAndEmptyArrays: true } },
    ])
    .toArray();
  const appointment = rows[0];
  if (!appointment) {
    throw new HttpError(404, "Appointment");
  }

  const appointmentDate = appointment.appointmentDate
    ? new Date(appointment.appointmentDate)
    : null;
  const joinFrom = appointment.videoSession?.joinFrom
    ? new Date(appointment.videoSession.joinFrom)
    : appointmentDate
      ? new Date(appointmentDate.getTime() - 10 * 60 * 1000)
      : null;
  const joinUntil = appointment.videoSession?.joinUntil
    ? new Date(appointment.videoSession.joinUntil)
    : appointmentDate
      ? new Date(appointmentDate.getTime() + 60 * 60 * 1000)
      : null;
  const now = Date.now();
  const followUpRows = await followUps
    .find({
      appointmentId: new ObjectId(appointmentId),
      doctorId: { $in: ids },
    })
    .sort({ createdAt: -1 })
    .limit(20)
    .toArray();

  return {
    appointment: {
      ...appointment,
      _id: String(appointment._id),
      doctor: String(appointment.doctor),
      patient: String(appointment.patient),
    },
    followUps: followUpRows.map((item) => ({
      _id: String(item._id),
      instructions: String(item.instructions || "").trim(),
      notes: String(item.notes || "").trim(),
      nextVisitAt: item.nextVisitAt
        ? new Date(item.nextVisitAt).toISOString()
        : null,
      priority: String(item.priority || "routine"),
      createdAt: item.createdAt
        ? new Date(item.createdAt).toISOString()
        : null,
      updatedAt: item.updatedAt
        ? new Date(item.updatedAt).toISOString()
        : null,
      createdByUserId: item.createdByUserId
        ? String(item.createdByUserId)
        : null,
    })),
    videoReadiness: {
      provider: appointment.videoSession?.provider || "unknown",
      callId: appointment.videoSession?.callId || null,
      meetingLink: appointment.videoSession?.meetingLink || null,
      hasCallId: Boolean(appointment.videoSession?.callId),
      hasMeetingLink: Boolean(appointment.videoSession?.meetingLink),
      joinFrom: joinFrom?.toISOString() || null,
      joinUntil: joinUntil?.toISOString() || null,
      canJoinNow:
        Boolean(joinFrom && joinUntil) &&
        now >= joinFrom!.getTime() &&
        now <= joinUntil!.getTime(),
    },
  };
}

export async function getDoctorPatientHistory(
  user: SessionUser,
  patientId: string,
) {
  if (!isValidObjectId(patientId)) {
    throw new HttpError(400, "Invalid patient id");
  }
  const ids = resolveDoctorIds(user);
  if (ids.length === 0) {
    throw new HttpError(401, "Missing authenticated doctor id");
  }
  const appointments = await dbConnect<Document>(collections.APPOINTMENTS);
  const users = await dbConnect<Document>(collections.USERS);
  const rows = await appointments
    .aggregate([
      {
        $match: {
          patient: new ObjectId(patientId),
          doctor: { $in: ids },
        },
      },
      {
        $lookup: {
          from: users.collectionName,
          localField: "patient",
          foreignField: "_id",
          as: "patientInfo",
        },
      },
      { $unwind: { path: "$patientInfo", preserveNullAndEmptyArrays: true } },
      { $sort: { appointmentDate: -1 } },
      { $limit: 20 },
    ])
    .toArray();
  const first = rows[0];
  return {
    patient: first?.patientInfo
      ? { ...first.patientInfo, _id: String(first.patientInfo._id) }
      : null,
    history: rows.map((row) => ({
      ...row,
      _id: String(row._id),
      patientInfo: undefined,
    })),
  };
}

export async function saveDoctorFollowUp(
  user: SessionUser,
  appointmentId: string,
  body: {
    instructions?: string;
    notes?: string;
    priority?: "routine" | "important" | "urgent";
    nextVisitAt?: string | null;
  },
) {
  if (!isValidObjectId(appointmentId)) {
    throw new HttpError(400, "Invalid appointment id");
  }
  const instructions = String(body.instructions || "").trim();
  const notes = String(body.notes || "").trim();
  if (!instructions && !notes) {
    throw new HttpError(400, "At least instructions or notes must be provided");
  }
  let nextVisitAt: Date | null = null;
  if (body.nextVisitAt) {
    nextVisitAt = parseUtcDate(body.nextVisitAt);
    if (!nextVisitAt) {
      throw new HttpError(400, "Invalid next visit date");
    }
  }
  const ids = resolveDoctorIds(user);
  if (ids.length === 0) {
    throw new HttpError(401, "Missing authenticated doctor id");
  }
  const appointments = await dbConnect<Document>(collections.APPOINTMENTS);
  const followUps = await dbConnect<Document>(collections.FOLLOW_UPS);
  const appointment = await appointments.findOne({
    _id: new ObjectId(appointmentId),
    doctor: { $in: ids },
  });
  if (!appointment) {
    throw new HttpError(404, "Appointment");
  }
  const now = new Date();
  await followUps.insertOne({
    appointmentId: appointment._id,
    doctorId: appointment.doctor,
    patientId: appointment.patient,
    instructions,
    notes,
    priority: body.priority || "routine",
    nextVisitAt,
    createdAt: now,
    updatedAt: now,
    createdByUserId: user.id,
  });
  await appointments.updateOne(
    { _id: appointment._id },
    ({
      $set: { updatedAt: now },
      $push: {
        auditTrail: {
          action: "Doctor follow-up saved",
          performedBy: "Doctor",
          from: appointment.status,
          to: appointment.status,
          at: now,
        },
      },
    }) as any,
  );
  return { saved: true };
}

export async function expirePatientAppointments(patientId: string) {
  if (!isValidObjectId(patientId)) {
    throw new HttpError(400, "Invalid patient id");
  }
  const appointments = await dbConnect<Document>(collections.APPOINTMENTS);
  await appointments.updateMany(
    {
      patient: new ObjectId(patientId),
      status: "PendingPayment",
      paymentStatus: "unpaid",
      createdAt: { $lte: new Date(Date.now() - 15 * 60 * 1000) },
    },
    ({
      $set: { status: "Expired", updatedAt: new Date() },
      $push: {
        auditTrail: {
          action: "Auto Expired",
          performedBy: "System",
          from: "PendingPayment",
          to: "Expired",
          at: new Date(),
        },
      },
    }) as any,
  );
  return { success: true };
}

export async function getPatientAppointments(
  patientId: string,
  tab?: string,
  limit?: number,
) {
  if (!isValidObjectId(patientId)) {
    throw new HttpError(400, "Invalid patient id");
  }
  const appointments = await dbConnect<Document>(collections.APPOINTMENTS);
  const statuses =
    tab && TAB_STATUSES[tab] ? TAB_STATUSES[tab] : VISIBLE_STATUSES;
  const pipeline: Document[] = [
    { $match: { patient: new ObjectId(patientId), status: { $in: statuses } } },
    {
      $lookup: {
        from: "doctors",
        localField: "doctor",
        foreignField: "_id",
        as: "doctorInfo",
      },
    },
    { $unwind: "$doctorInfo" },
    { $sort: tab === "upcoming" ? { appointmentDate: 1 } : { appointmentDate: -1 } },
  ];
  if (limit && limit > 0) pipeline.push({ $limit: limit });
  const rows = await appointments.aggregate(pipeline).toArray();
  return rows.map((row) => ({
    ...row,
    _id: String(row._id),
    doctorName: row.doctorInfo?.fullName,
    specialization: row.doctorInfo?.specialization,
  }));
}

export async function getPatientAppointmentCounts(patientId: string) {
  if (!isValidObjectId(patientId)) {
    throw new HttpError(400, "Invalid patient id");
  }
  const appointments = await dbConnect<Document>(collections.APPOINTMENTS);
  const rows = await appointments
    .aggregate([
      {
        $match: {
          patient: new ObjectId(patientId),
          status: { $in: VISIBLE_STATUSES },
        },
      },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ])
    .toArray();
  const counts = new Map(
    rows.map((row) => [String(row._id), Number(row.count)]),
  );
  const countTab = (tab: string) =>
    (TAB_STATUSES[tab] || []).reduce(
      (sum, status) => sum + (counts.get(status) || 0),
      0,
    );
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

export async function getPatientAppointmentDetail(
  patientId: string,
  appointmentId: string,
) {
  if (!isValidObjectId(patientId) || !isValidObjectId(appointmentId)) {
    throw new HttpError(400, "Invalid appointment or patient id");
  }
  const appointments = await dbConnect<Document>(collections.APPOINTMENTS);
  const rows = await appointments
    .aggregate([
      {
        $match: {
          _id: new ObjectId(appointmentId),
          patient: new ObjectId(patientId),
        },
      },
      {
        $lookup: {
          from: "doctors",
          localField: "doctor",
          foreignField: "_id",
          as: "doctorInfo",
        },
      },
      { $unwind: "$doctorInfo" },
    ])
    .toArray();
  if (!rows[0]) return null;
  return { ...rows[0], _id: String(rows[0]._id) };
}

export async function getDoctorPatients(user: SessionUser) {
  const ids = resolveDoctorIds(user);
  if (ids.length === 0) {
    throw new HttpError(401, "Missing authenticated doctor id");
  }
  const doctorId = ids[0];
  const appointments = await dbConnect<Document>(collections.APPOINTMENTS);
  const followUps = await dbConnect<Document>(collections.FOLLOW_UPS);

  const [active, past, followUpRows] = await Promise.all([
    appointments
      .aggregate([
        {
          $match: {
            doctor: doctorId,
            appointmentDate: { $gte: new Date() },
            status: { $in: ["Approved", "Confirmed"] },
          },
        },
        { $sort: { appointmentDate: -1 } },
        {
          $lookup: {
            from: "users",
            localField: "patient",
            foreignField: "_id",
            as: "patient",
          },
        },
        { $unwind: "$patient" },
        {
          $group: {
            _id: "$patient._id",
            fullName: { $first: "$patient.fullName" },
            email: { $first: "$patient.email" },
            phone: { $first: "$patient.phone" },
            profileImage: { $first: "$patient.profileImage" },
            nextAppointment: { $min: "$appointmentDate" },
            totalUpcoming: { $sum: 1 },
            lastSymptoms: { $first: "$symptoms" },
            lastConsultationType: { $first: "$consultationType" },
            hasVideoConsultation: {
              $max: {
                $cond: [
                  {
                    $eq: [
                      { $toLower: { $ifNull: ["$consultationType", ""] } },
                      "video",
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
            nextVideoAppointment: {
              $min: {
                $cond: [
                  {
                    $eq: [
                      { $toLower: { $ifNull: ["$consultationType", ""] } },
                      "video",
                    ],
                  },
                  "$appointmentDate",
                  new Date("9999-12-31T00:00:00.000Z"),
                ],
              },
            },
          },
        },
        { $sort: { nextAppointment: 1 } },
      ])
      .toArray(),
    appointments
      .aggregate([
        {
          $match: {
            doctor: doctorId,
            appointmentDate: { $lt: new Date() },
          },
        },
        { $sort: { appointmentDate: -1 } },
        {
          $lookup: {
            from: "users",
            localField: "patient",
            foreignField: "_id",
            as: "patient",
          },
        },
        { $unwind: "$patient" },
        {
          $group: {
            _id: "$patient._id",
            fullName: { $first: "$patient.fullName" },
            email: { $first: "$patient.email" },
            phone: { $first: "$patient.phone" },
            profileImage: { $first: "$patient.profileImage" },
            lastVisit: { $max: "$appointmentDate" },
            totalVisits: { $sum: 1 },
            lastSymptoms: { $first: "$symptoms" },
            lastConsultationType: { $first: "$consultationType" },
          },
        },
        { $sort: { lastVisit: -1 } },
      ])
      .toArray(),
    followUps
      .find({ doctorId })
      .project({ patientId: 1, nextVisitAt: 1 })
      .toArray(),
  ]);

  const now = Date.now();
  const metrics = new Map<
    string,
    { followUpDueCount: number; followUpOverdueCount: number; nextFollowUpAt: Date | null }
  >();
  for (const row of followUpRows) {
    const patientId = row.patientId ? String(row.patientId) : "";
    if (!patientId) continue;
    const current = metrics.get(patientId) || {
      followUpDueCount: 0,
      followUpOverdueCount: 0,
      nextFollowUpAt: null,
    };
    const visitDate = row.nextVisitAt ? new Date(row.nextVisitAt) : null;
    if (visitDate && !Number.isNaN(visitDate.getTime())) {
      const visitTs = visitDate.getTime();
      if (visitTs < now - 24 * 60 * 60 * 1000) {
        current.followUpOverdueCount += 1;
      } else if (visitTs <= now) {
        current.followUpDueCount += 1;
      }
      if (
        visitTs > now &&
        (!current.nextFollowUpAt ||
          visitTs < current.nextFollowUpAt.getTime())
      ) {
        current.nextFollowUpAt = visitDate;
      }
    }
    metrics.set(patientId, current);
  }

  const merge = (rows: Document[]) =>
    rows.map((row) => {
      const followUp = metrics.get(String(row._id));
      return {
        ...row,
        _id: String(row._id),
        followUpDueCount: followUp?.followUpDueCount || 0,
        followUpOverdueCount: followUp?.followUpOverdueCount || 0,
        nextFollowUpAt: followUp?.nextFollowUpAt || null,
      };
    });

  return {
    active: merge(
      active.map((row) => ({
        ...row,
        hasVideoConsultation: Boolean(row.hasVideoConsultation),
        nextVideoAppointment:
          row.nextVideoAppointment &&
          new Date(row.nextVideoAppointment).getFullYear() < 9000
            ? row.nextVideoAppointment
            : null,
      })),
    ),
    past: merge(past),
  };
}
