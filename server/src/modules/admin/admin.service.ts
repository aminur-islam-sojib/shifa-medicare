import { ObjectId, type Document } from "mongodb";
import { collections, dbConnect } from "../../db/mongo.js";
import { HttpError } from "../../middleware/error-handler.js";
import type { SessionUser } from "../../middleware/auth.js";

function serialize<T>(value: T): T {
  return JSON.parse(JSON.stringify(value, (_key, item) => {
    if (item instanceof ObjectId) return item.toString();
    if (item instanceof Date) return item.toISOString();
    return item;
  }));
}

const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

function startOfDay(date: Date) {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function toNumber(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  return 0;
}

function formatDayLabel(dateValue: Date | string | number) {
  const date = new Date(dateValue);
  return `${date.getMonth() + 1}/${date.getDate()}`;
}

function resolveRange(key: unknown) {
  const normalized =
    key === "24h" || key === "7d" || key === "30d" || key === "mtd"
      ? key
      : "mtd";
  const now = new Date();
  const end = now;
  const start =
    normalized === "24h"
      ? new Date(now.getTime() - 24 * 60 * 60 * 1000)
      : normalized === "7d"
        ? startOfDay(new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000))
        : normalized === "30d"
          ? startOfDay(new Date(now.getTime() - 29 * 24 * 60 * 60 * 1000))
          : new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  return { key: normalized, start, end };
}

export async function getAdminOverviewAnalytics(rawRange: unknown) {
  const range = resolveRange(rawRange);
  const { start, end } = range;
  const failuresWindowStart = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const failureThresholdDate = new Date(Date.now() - 60 * 60 * 1000);
  const appointments = await dbConnect<Document>(collections.APPOINTMENTS);

  const [
    totalTransactions,
    completedTransactions,
    pendingTransactions,
    failedTransactions,
    paymentFailures24h,
    completedConsultations,
    revenueAgg,
    revenueTrend,
    transactionTrend,
    paymentStatus,
    paymentFunnel,
    specializationBreakdown,
    transactionHeatmap,
    topDoctors,
  ] = await Promise.all([
    appointments.countDocuments({
      createdAt: { $gte: start, $lte: end },
      "payment.transactionId": { $exists: true, $ne: null },
    }),
    appointments.countDocuments({
      createdAt: { $gte: start, $lte: end },
      paymentStatus: "paid",
    }),
    appointments.countDocuments({
      createdAt: { $gte: start, $lte: end },
      paymentStatus: "unpaid",
      "payment.initiatedAt": { $exists: true },
      updatedAt: { $gte: failureThresholdDate },
    }),
    appointments.countDocuments({
      createdAt: { $gte: start, $lte: end },
      paymentStatus: "unpaid",
      "payment.initiatedAt": { $exists: true },
      updatedAt: { $lt: failureThresholdDate },
    }),
    appointments.countDocuments({
      createdAt: { $gte: failuresWindowStart, $lte: end },
      paymentStatus: "unpaid",
      "payment.initiatedAt": { $exists: true },
      updatedAt: { $lt: failureThresholdDate },
    }),
    appointments.countDocuments({
      createdAt: { $gte: start, $lte: end },
      status: { $in: ["completed", "complete", "Completed"] },
    }),
    appointments
      .aggregate([
        {
          $match: {
            createdAt: { $gte: start, $lte: end },
            paymentStatus: "paid",
          },
        },
        {
          $group: {
            _id: null,
            totalRevenue: { $sum: { $ifNull: ["$payment.amount", 0] } },
          },
        },
      ])
      .toArray(),
    appointments
      .aggregate([
        {
          $match: {
            paymentStatus: "paid",
            "payment.completedAt": { $gte: start, $lte: end },
          },
        },
        {
          $group: {
            _id: {
              $dateToString: {
                format: "%Y-%m-%d",
                date: "$payment.completedAt",
              },
            },
            revenue: { $sum: { $ifNull: ["$payment.amount", 0] } },
          },
        },
        { $sort: { _id: 1 } },
      ])
      .toArray(),
    appointments
      .aggregate([
        {
          $match: {
            createdAt: { $gte: start, $lte: end },
            "payment.transactionId": { $exists: true, $ne: null },
          },
        },
        {
          $group: {
            _id: { $dateToString: { format: "%Y-%m-%d", date: "$createdAt" } },
            transactions: { $sum: 1 },
          },
        },
        { $sort: { _id: 1 } },
      ])
      .toArray(),
    appointments
      .aggregate([
        {
          $match: {
            createdAt: { $gte: start, $lte: end },
            "payment.transactionId": { $exists: true, $ne: null },
          },
        },
        {
          $group: {
            _id: "$paymentStatus",
            value: { $sum: 1 },
          },
        },
      ])
      .toArray(),
    appointments
      .aggregate([
        {
          $match: {
            createdAt: { $gte: start, $lte: end },
          },
        },
        {
          $group: {
            _id: null,
            created: { $sum: 1 },
            initiated: {
              $sum: {
                $cond: [{ $ifNull: ["$payment.initiatedAt", false] }, 1, 0],
              },
            },
            paid: {
              $sum: {
                $cond: [{ $eq: ["$paymentStatus", "paid"] }, 1, 0],
              },
            },
            completed: {
              $sum: {
                $cond: [
                  {
                    $in: [
                      { $toLower: { $ifNull: ["$status", ""] } },
                      ["completed", "complete"],
                    ],
                  },
                  1,
                  0,
                ],
              },
            },
          },
        },
      ])
      .toArray(),
    appointments
      .aggregate([
        {
          $match: {
            createdAt: { $gte: start, $lte: end },
            paymentStatus: "paid",
          },
        },
        {
          $lookup: {
            from: collections.DOCTORS,
            localField: "doctor",
            foreignField: "_id",
            as: "doctorInfo",
          },
        },
        {
          $unwind: {
            path: "$doctorInfo",
            preserveNullAndEmptyArrays: true,
          },
        },
        {
          $group: {
            _id: { $ifNull: ["$doctorInfo.specialization", "Unknown"] },
            transactions: { $sum: 1 },
            revenue: { $sum: { $ifNull: ["$payment.amount", 0] } },
          },
        },
        { $sort: { transactions: -1 } },
        { $limit: 8 },
      ])
      .toArray(),
    appointments
      .aggregate([
        {
          $match: {
            createdAt: { $gte: start, $lte: end },
            "payment.transactionId": { $exists: true, $ne: null },
          },
        },
        {
          $group: {
            _id: {
              dayOfWeek: { $dayOfWeek: "$createdAt" },
              hour: { $hour: "$createdAt" },
            },
            transactions: { $sum: 1 },
          },
        },
        { $sort: { "_id.dayOfWeek": 1, "_id.hour": 1 } },
      ])
      .toArray(),
    appointments
      .aggregate([
        {
          $match: {
            createdAt: { $gte: start, $lte: end },
            paymentStatus: "paid",
          },
        },
        {
          $lookup: {
            from: collections.DOCTORS,
            localField: "doctor",
            foreignField: "_id",
            as: "doctorInfo",
          },
        },
        {
          $unwind: {
            path: "$doctorInfo",
            preserveNullAndEmptyArrays: true,
          },
        },
        {
          $group: {
            _id: {
              doctorName: {
                $ifNull: ["$doctorInfo.fullName", "Unknown doctor"],
              },
              specialization: {
                $ifNull: ["$doctorInfo.specialization", "Unknown"],
              },
            },
            transactions: { $sum: 1 },
            revenue: { $sum: { $ifNull: ["$payment.amount", 0] } },
          },
        },
        { $sort: { transactions: -1 } },
        { $limit: 5 },
      ])
      .toArray(),
  ]);

  const totalRevenue = toNumber(revenueAgg?.[0]?.totalRevenue);
  const averageTransactionValue =
    completedTransactions > 0
      ? Number((totalRevenue / completedTransactions).toFixed(2))
      : 0;
  const paymentSuccessRate =
    totalTransactions > 0
      ? Number(((completedTransactions / totalTransactions) * 100).toFixed(2))
      : 0;

  return serialize({
    dateRange: {
      key: range.key,
      startDate: start.toISOString(),
      endDate: end.toISOString(),
    },
    kpis: {
      totalTransactions,
      completedTransactions,
      pendingTransactions,
      failedTransactions,
      paymentFailures24h,
      completedConsultations,
      totalRevenue,
      averageTransactionValue,
      paymentSuccessRate,
    },
    charts: {
      revenueTrend: revenueTrend.map((row) => ({
        label: formatDayLabel(row._id),
        revenue: toNumber(row.revenue),
      })),
      transactionTrend: transactionTrend.map((row) => ({
        label: formatDayLabel(row._id),
        transactions: toNumber(row.transactions),
      })),
      paymentStatus: paymentStatus.map((row) => ({
        label: String(row._id || "unknown"),
        value: toNumber(row.value),
      })),
      paymentFunnel: [
        { label: "Created", value: toNumber(paymentFunnel?.[0]?.created) },
        {
          label: "Payment Initiated",
          value: toNumber(paymentFunnel?.[0]?.initiated),
        },
        { label: "Paid", value: toNumber(paymentFunnel?.[0]?.paid) },
        {
          label: "Consultation Completed",
          value: toNumber(paymentFunnel?.[0]?.completed),
        },
      ],
      specializationBreakdown: specializationBreakdown.map((row) => ({
        specialization: String(row._id || "Unknown"),
        transactions: toNumber(row.transactions),
        revenue: toNumber(row.revenue),
      })),
      transactionHeatmap: transactionHeatmap.map((row) => ({
        day: DAY_NAMES[
          Math.max(0, Math.min(6, toNumber(row._id?.dayOfWeek) - 1))
        ],
        hour: toNumber(row._id?.hour),
        transactions: toNumber(row.transactions),
      })),
      topDoctors: topDoctors.map((row) => ({
        doctorName: String(row._id?.doctorName || "Unknown doctor"),
        specialization: String(row._id?.specialization || "Unknown"),
        transactions: toNumber(row.transactions),
        revenue: toNumber(row.revenue),
      })),
    },
  });
}

export async function getAdminAppointments(rawQuery: Record<string, unknown>) {
  const page = Number(rawQuery.page || 1);
  const limit = Number(rawQuery.limit || 12);
  const safePage = Number.isFinite(page) && page > 0 ? page : 1;
  const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.min(limit, 100) : 12;
  const status = typeof rawQuery.status === "string" ? rawQuery.status : "all";
  const paymentStatus =
    typeof rawQuery.paymentStatus === "string" ? rawQuery.paymentStatus : "all";
  const search =
    typeof rawQuery.search === "string" ? rawQuery.search.trim() : "";
  const filter: Document = {};
  if (status !== "all") {
    filter.status =
      status === "completed"
        ? { $in: ["completed", "complete", "Completed"] }
        : status;
  }
  if (paymentStatus !== "all") filter.paymentStatus = paymentStatus;
  if (search) {
    const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    filter.$or = [
      { appointmentId: { $regex: escapedSearch, $options: "i" } },
      { "payment.transactionId": { $regex: escapedSearch, $options: "i" } },
    ];
  }
  const appointments = await dbConnect<Document>(collections.APPOINTMENTS);
  const [rows, total] = await Promise.all([
    appointments
      .find(filter)
      .sort({ appointmentDate: -1, createdAt: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .toArray(),
    appointments.countDocuments(filter),
  ]);
  return {
    success: true,
    message: "Appointments fetched",
    data: serialize(rows),
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.ceil(total / safeLimit),
    },
  };
}

export async function listDoctorApprovals(rawQuery: Record<string, unknown>) {
  const status = typeof rawQuery.status === "string" ? rawQuery.status : "pending";
  if (!["pending", "approved", "rejected"].includes(status)) {
    throw new HttpError(400, "Invalid status filter");
  }
  const page = Number(rawQuery.page || 1);
  const limit = Number(rawQuery.limit || 10);
  const safePage = Number.isFinite(page) && page > 0 ? page : 1;
  const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.min(limit, 100) : 10;
  const doctors = await dbConnect<Document>(collections.DOCTORS);
  const filter = { approvalStatus: status };
  const [rows, total] = await Promise.all([
    doctors
      .find(filter, { projection: { password: 0 } })
      .sort({ createdAt: -1 })
      .skip((safePage - 1) * safeLimit)
      .limit(safeLimit)
      .toArray(),
    doctors.countDocuments(filter),
  ]);
  return {
    success: true,
    data: serialize(rows),
    pagination: {
      page: safePage,
      limit: safeLimit,
      total,
      totalPages: Math.ceil(total / safeLimit),
    },
  };
}

export async function moderateDoctorApproval(
  rawBody: unknown,
  user: SessionUser,
) {
  if (!rawBody || typeof rawBody !== "object") {
    throw new HttpError(400, "Validation error");
  }
  const body = rawBody as { doctorId?: unknown; action?: unknown; reason?: unknown };
  if (
    typeof body.doctorId !== "string" ||
    !ObjectId.isValid(body.doctorId) ||
    (body.action !== "approve" && body.action !== "reject")
  ) {
    throw new HttpError(400, "Validation error");
  }
  const doctors = await dbConnect<Document>(collections.DOCTORS);
  const users = await dbConnect<Document>(collections.USERS);
  const doctorId = new ObjectId(body.doctorId);
  const doctor = await doctors.findOne({ _id: doctorId });
  if (!doctor) throw new HttpError(404, "Doctor not found");
  const now = new Date();
  if (body.action === "approve") {
    await doctors.updateOne(
      { _id: doctorId },
      {
        $set: {
          approvalStatus: "approved",
          status: "active",
          isVerified: true,
          approvedBy: "admin",
          approvedAt: now,
          updatedAt: now,
        },
      },
    );
    await users.updateOne(
      { email: doctor.email },
      {
        $set: {
          fullName: doctor.fullName,
          email: doctor.email,
          password: doctor.password,
          role: "doctor",
          phone: doctor.phone,
          gender: doctor.gender,
          age: doctor.age,
          address: doctor.address,
          profileImage: doctor.profileImage,
          isVerified: true,
          status: "active",
          profileCompleted: true,
          doctorId,
          updatedAt: now,
        },
        $setOnInsert: { createdAt: now },
      },
      { upsert: true },
    );
  } else {
    await doctors.updateOne(
      { _id: doctorId },
      {
        $set: {
          approvalStatus: "rejected",
          status: "inactive",
          approvalReason:
            typeof body.reason === "string" && body.reason
              ? body.reason
              : "No reason provided",
          updatedAt: now,
        },
      },
    );
  }
  return {
    success: true,
    message:
      body.action === "approve"
        ? `Doctor ${doctor.fullName} has been approved successfully!`
        : `Doctor ${doctor.fullName} application has been rejected.`,
    data: {
      doctorId: body.doctorId,
      status: body.action === "approve" ? "approved" : "rejected",
      approvalStatus: body.action === "approve" ? "approved" : "rejected",
      reason:
        body.action === "reject"
          ? typeof body.reason === "string"
            ? body.reason
            : "No reason provided"
          : undefined,
    },
  };
}

export async function getAdminIntegrationsHealth() {
  const settings = await dbConnect<Document>(collections.ADMIN_SETTINGS);
  const users = await dbConnect<Document>(collections.USERS);
  const [settingsDoc, userCount] = await Promise.all([
    settings.findOne({ key: "platform" }),
    users.estimatedDocumentCount(),
  ]);
  const now = new Date();
  return {
    success: true,
    message: "Integration health fetched",
    data: {
      checkedAt: now.toISOString(),
      database: { status: "healthy", detail: "MongoDB reachable", userCount },
      settings: {
        status: settingsDoc ? "configured" : "default",
        detail: settingsDoc ? "Platform settings loaded" : "Settings initialized by default",
      },
      gateway: { status: "unknown", detail: "SSLCommerz health requires an external probe" },
      stream: { status: "unknown", detail: "Stream health requires an external probe" },
    },
  };
}

export async function getAdminPatients(rawQuery: Record<string, unknown>) {
  const page = Number(rawQuery.page || 1);
  const limit = Number(rawQuery.limit || 12);
  const safePage = Number.isFinite(page) && page > 0 ? page : 1;
  const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.min(limit, 100) : 12;
  const status = typeof rawQuery.status === "string" ? rawQuery.status : "all";
  const search = typeof rawQuery.search === "string" ? rawQuery.search.trim() : "";
  const users = await dbConnect<Document>(collections.USERS);
  const appointments = await dbConnect<Document>(collections.APPOINTMENTS);
  const filter: Document = { role: "patient" };
  if (status !== "all") filter.status = status;
  if (search) {
    filter.$or = [
      { fullName: { $regex: search, $options: "i" } },
      { email: { $regex: search, $options: "i" } },
    ];
  }
  const [rows, total] = await Promise.all([
    users.find(filter).sort({ createdAt: -1 }).skip((safePage - 1) * safeLimit).limit(safeLimit).toArray(),
    users.countDocuments(filter),
  ]);
  const data = await Promise.all(rows.map(async (row) => {
    const [totalAppointments, completedAppointments] = await Promise.all([
      appointments.countDocuments({ patient: row._id }),
      appointments.countDocuments({ patient: row._id, status: { $in: ["completed", "complete", "Completed"] } }),
    ]);
    return {
      ...row,
      _id: String(row._id),
      activity: { totalAppointments, completedAppointments, approvedAppointments: 0, lastAppointmentAt: null },
      risk: { score: 10, level: "low", reasons: [] },
    };
  }));
  const stats = {
    total,
    active: await users.countDocuments({ role: "patient", status: "active" }),
    inactive: await users.countDocuments({ role: "patient", status: "inactive" }),
    suspended: await users.countDocuments({ role: "patient", "moderation.state": "suspended" }),
    banned: await users.countDocuments({ role: "patient", "moderation.state": "banned" }),
    unverified: await users.countDocuments({ role: "patient", isVerified: { $ne: true } }),
  };
  return { success: true, message: "Patients fetched", data: serialize(data), stats, pagination: { page: safePage, limit: safeLimit, total, totalPages: Math.ceil(total / safeLimit) } };
}

export async function moderateAdminPatient(patientId: string, action: string, reason?: string, durationDays?: number) {
  if (!ObjectId.isValid(patientId)) throw new HttpError(400, "Invalid patient ID");
  const users = await dbConnect<Document>(collections.USERS);
  const patient = await users.findOne({ _id: new ObjectId(patientId), role: "patient" });
  if (!patient) throw new HttpError(404, "Patient not found");
  const now = new Date();
  const moderationState = action === "reactivate" ? "none" : action === "suspend" ? "suspended" : "banned";
  const until = action === "suspend" && durationDays
    ? new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000)
    : null;
  await users.updateOne(
    { _id: patient._id },
    { $set: {
      status: action === "reactivate" ? "active" : "inactive",
      isBanned: action === "ban",
      moderation: { state: moderationState, reason: reason || null, until, updatedAt: now, updatedBy: null },
      updatedAt: now,
    } },
  );
  const audit = await dbConnect<Document>(collections.ADMIN_AUDIT_LOGS);
  await audit.insertOne({
    entityType: "patient",
    entityId: patient._id,
    action: `patient.${action}`,
    reason: reason || null,
    metadata: { durationDays: durationDays || null },
    actorId: null,
    createdAt: now,
  });
  return { success: true, message: `Patient ${action}d successfully`, data: serialize(await users.findOne({ _id: patient._id })) };
}

export async function getAdminAudit(entityType: "patient" | "appointment" | "doctor", entityId: string, limit = 30) {
  if (!ObjectId.isValid(entityId)) throw new HttpError(400, `Invalid ${entityType} ID`);
  const audit = await dbConnect<Document>(collections.ADMIN_AUDIT_LOGS);
  const rows = await audit.find({ entityType, entityId: new ObjectId(entityId) }).sort({ createdAt: -1 }).limit(limit).toArray();
  return { success: true, message: "Audit trail fetched", data: serialize(rows) };
}

export async function runAdminAppointmentAction(appointmentId: string, action: string, reason?: string) {
  if (!ObjectId.isValid(appointmentId)) throw new HttpError(400, "Invalid appointment ID");
  const appointments = await dbConnect<Document>(collections.APPOINTMENTS);
  const appointment = await appointments.findOne({ _id: new ObjectId(appointmentId) });
  if (!appointment) throw new HttpError(404, "Appointment not found");
  const status =
    action === "cancel" ? "Cancelled"
      : action === "refund" ? appointment.status
      : action === "complete" ? "completed"
      : action === "escalate" ? appointment.status
      : appointment.status;
  const setPayload: Document = { status, updatedAt: new Date() };
  if (action === "refund") setPayload["adminFlags.refundRequired"] = false;
  if (action === "escalate") setPayload["adminFlags.escalated"] = true;
  await appointments.updateOne(
    { _id: appointment._id },
    ({
      $set: setPayload,
      $push: {
        auditTrail: {
          action: `Admin ${action}`,
          performedBy: "Admin",
          from: appointment.status,
          to: status,
          reason: reason || null,
          at: new Date(),
        },
      },
    }) as any,
  );
  return { success: true, message: `Appointment ${action} action completed`, data: serialize(await appointments.findOne({ _id: appointment._id })) };
}

export async function getAdminDoctors(rawQuery: Record<string, unknown>) {
  const page = Number(rawQuery.page || 1);
  const limit = Number(rawQuery.limit || 12);
  const safePage = Number.isFinite(page) && page > 0 ? page : 1;
  const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.min(limit, 100) : 12;
  const search = typeof rawQuery.search === "string" ? rawQuery.search.trim() : "";
  const doctors = await dbConnect<Document>(collections.DOCTORS);
  const filter: Document = {};
  if (typeof rawQuery.approvalStatus === "string" && rawQuery.approvalStatus !== "all") filter.approvalStatus = rawQuery.approvalStatus;
  if (search) filter.$or = [{ fullName: { $regex: search, $options: "i" } }, { email: { $regex: search, $options: "i" } }];
  const [rows, total] = await Promise.all([
    doctors.find(filter, { projection: { password: 0 } }).sort({ createdAt: -1 }).skip((safePage - 1) * safeLimit).limit(safeLimit).toArray(),
    doctors.countDocuments(filter),
  ]);
  return { success: true, message: "Doctors fetched", data: serialize(rows), pagination: { page: safePage, limit: safeLimit, total, totalPages: Math.ceil(total / safeLimit) } };
}

export async function moderateAdminDoctor(doctorId: string, action: "approve" | "reject" | "suspend" | "ban" | "reactivate", reason?: string) {
  if (!ObjectId.isValid(doctorId)) throw new HttpError(400, "Invalid doctor ID");
  const doctors = await dbConnect<Document>(collections.DOCTORS);
  const users = await dbConnect<Document>(collections.USERS);
  const doctor = await doctors.findOne({ _id: new ObjectId(doctorId) });
  if (!doctor) throw new HttpError(404, "Doctor not found");
  const now = new Date();
  let update: Document;
  if (action === "approve") update = { approvalStatus: "approved", status: "active", isVerified: true, approvedBy: "admin", approvedAt: now };
  else if (action === "reject") update = { approvalStatus: "rejected", status: "inactive", approvalReason: reason || "No reason provided" };
  else {
    const state = action === "reactivate" ? "none" : action === "suspend" ? "suspended" : "banned";
    update = { status: action === "reactivate" ? "active" : "inactive", isBanned: action === "ban", moderation: { state, reason: reason || null, updatedAt: now } };
  }
  await doctors.updateOne({ _id: doctor._id }, { $set: { ...update, updatedAt: now } });
  await users.updateMany({ $or: [{ doctorId: doctor._id }, { email: doctor.email }] }, { $set: { role: action === "approve" ? "doctor" : action === "reactivate" ? "doctor" : "patient", status: update.status || "inactive", updatedAt: now } });
  const audit = await dbConnect<Document>(collections.ADMIN_AUDIT_LOGS);
  await audit.insertOne({ entityType: "doctor", entityId: doctor._id, action: `doctor.${action}`, reason: reason || null, actorId: null, createdAt: now });
  return { success: true, message: `Doctor ${action} action completed`, data: serialize(await doctors.findOne({ _id: doctor._id })) };
}
