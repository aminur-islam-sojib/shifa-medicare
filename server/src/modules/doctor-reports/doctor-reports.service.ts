import { ObjectId, type Document } from "mongodb";
import { collections, dbConnect } from "../../db/mongo.js";
import { HttpError } from "../../middleware/error-handler.js";
import type { SessionUser } from "../../middleware/auth.js";

export type ReportRangeKey = "7d" | "30d" | "90d";

function resolveRange(value: unknown) {
  const key: ReportRangeKey =
    value === "7d" || value === "90d" ? value : "30d";
  const end = new Date();
  const dayCount = key === "7d" ? 7 : key === "90d" ? 90 : 30;
  const start = new Date(
    Date.UTC(
      end.getUTCFullYear(),
      end.getUTCMonth(),
      end.getUTCDate() - (dayCount - 1),
    ),
  );
  return { key, start, end };
}

function normalizeStatus() {
  const status = {
    $toLower: { $trim: { input: { $ifNull: ["$status", ""] } } },
  };
  return {
    $switch: {
      branches: [
        {
          case: { $in: [status, ["complete", "completed"]] },
          then: "completed",
        },
        {
          case: { $in: [status, ["cancelled", "canceled", "expired"]] },
          then: "cancelled",
        },
        {
          case: { $in: [status, ["no-show", "noshow", "no show"]] },
          then: "noShow",
        },
      ],
      default: "other",
    },
  };
}

function dateValue(field: string) {
  const path = `$${field}`;
  return {
    $switch: {
      branches: [
        { case: { $eq: [{ $type: path }, "date"] }, then: path },
        {
          case: { $eq: [{ $type: path }, "string"] },
          then: {
            $dateFromString: {
              dateString: { $trim: { input: path } },
              onError: null,
              onNull: null,
            },
          },
        },
      ],
      default: null,
    },
  };
}

function normalizationFields() {
  const status = normalizeStatus();
  const consultationDate = {
    $ifNull: [
      dateValue("appointmentDate"),
      dateValue("updatedAt"),
      dateValue("createdAt"),
    ],
  };
  const completionDate = {
    $ifNull: [
      dateValue("payment.completedAt"),
      dateValue("updatedAt"),
      dateValue("appointmentDate"),
      dateValue("createdAt"),
    ],
  };
  const amount = {
    $convert: { input: "$payment.amount", to: "double", onError: 0, onNull: 0 },
  };
  const doctorAmount = {
    $cond: [
      {
        $gt: [
          {
            $convert: {
              input: "$payment.distribution.doctorAmount",
              to: "double",
              onError: 0,
              onNull: 0,
            },
          },
          0,
        ],
      },
      {
        $convert: {
          input: "$payment.distribution.doctorAmount",
          to: "double",
          onError: 0,
          onNull: 0,
        },
      },
      { $multiply: [amount, 0.8] },
    ],
  };
  const platformAmount = {
    $cond: [
      {
        $gt: [
          {
            $convert: {
              input: "$payment.distribution.platformAmount",
              to: "double",
              onError: 0,
              onNull: 0,
            },
          },
          0,
        ],
      },
      {
        $convert: {
          input: "$payment.distribution.platformAmount",
          to: "double",
          onError: 0,
          onNull: 0,
        },
      },
      { $multiply: [amount, 0.2] },
    ],
  };
  return {
    statusBucket: status,
    consultationDate,
    completionDate,
    reportDate: {
      $switch: {
        branches: [
          { case: { $eq: [status, "completed"] }, then: completionDate },
          { case: { $eq: [status, "noShow"] }, then: { $ifNull: [dateValue("videoSession.endedAt"), completionDate, consultationDate] } },
          { case: { $eq: [status, "cancelled"] }, then: { $ifNull: [dateValue("updatedAt"), completionDate, consultationDate] } },
        ],
        default: consultationDate,
      },
    },
    grossAmount: amount,
    doctorEarningAmount: doctorAmount,
    platformEarningAmount: platformAmount,
    durationSeconds: {
      $convert: {
        input: "$videoSession.durationSeconds",
        to: "double",
        onError: null,
        onNull: null,
      },
    },
  };
}

function doctorScope(user: SessionUser) {
  const candidates = [user.doctorId, user.id]
    .filter((value): value is string => Boolean(value))
    .map(String);
  const objectIds = candidates
    .filter((value) => ObjectId.isValid(value))
    .map((value) => new ObjectId(value));
  if (candidates.length === 0) {
    throw new HttpError(401, "Missing authenticated doctor id");
  }
  return {
    $or: [
      { doctor: { $in: objectIds } },
      { doctor: { $in: candidates } },
      { doctorId: { $in: objectIds } },
      { doctorId: { $in: candidates } },
    ],
  };
}

export async function getDoctorReportsOverview(
  user: SessionUser,
  rawRange: unknown,
) {
  const range = resolveRange(rawRange);
  const appointments = await dbConnect<Document>(collections.APPOINTMENTS);
  const rows = await appointments.aggregate([
    { $match: doctorScope(user) },
    { $addFields: normalizationFields() },
    { $match: { reportDate: { $gte: range.start, $lte: range.end } } },
    {
      $group: {
        _id: null,
        totalAppointments: { $sum: 1 },
        completed: { $sum: { $cond: [{ $eq: ["$statusBucket", "completed"] }, 1, 0] } },
        cancelled: { $sum: { $cond: [{ $eq: ["$statusBucket", "cancelled"] }, 1, 0] } },
        noShow: { $sum: { $cond: [{ $eq: ["$statusBucket", "noShow"] }, 1, 0] } },
        totalEarnings: { $sum: { $cond: [{ $eq: ["$statusBucket", "completed"] }, "$doctorEarningAmount", 0] } },
        grossEarnings: { $sum: { $cond: [{ $eq: ["$statusBucket", "completed"] }, "$grossAmount", 0] } },
        doctorEarnings: { $sum: { $cond: [{ $eq: ["$statusBucket", "completed"] }, "$doctorEarningAmount", 0] } },
        platformEarnings: { $sum: { $cond: [{ $eq: ["$statusBucket", "completed"] }, "$platformEarningAmount", 0] } },
        durationSum: { $sum: { $cond: [{ $and: [{ $eq: ["$statusBucket", "completed"] }, { $gt: ["$durationSeconds", 0] }] }, "$durationSeconds", 0] } },
        durationCount: { $sum: { $cond: [{ $and: [{ $eq: ["$statusBucket", "completed"] }, { $gt: ["$durationSeconds", 0] }] }, 1, 0] } },
      },
    },
  ]).toArray();
  const row = rows[0];
  const durationCount = Number(row?.durationCount || 0);
  return {
    totalAppointments: Number(row?.totalAppointments || 0),
    completed: Number(row?.completed || 0),
    cancelled: Number(row?.cancelled || 0),
    noShow: Number(row?.noShow || 0),
    totalEarnings: Math.round(Number(row?.totalEarnings || 0) * 100) / 100,
    grossEarnings: Math.round(Number(row?.grossEarnings || 0) * 100) / 100,
    doctorEarnings: Math.round(Number(row?.doctorEarnings || 0) * 100) / 100,
    platformEarnings: Math.round(Number(row?.platformEarnings || 0) * 100) / 100,
    doctorShareRate: 0.8,
    platformShareRate: 0.2,
    avgConsultationDuration:
      durationCount > 0
        ? Math.round((Number(row?.durationSum || 0) / durationCount) * 100) / 100
        : 0,
  };
}

export async function getDoctorReportsTrends(
  user: SessionUser,
  rawRange: unknown,
) {
  const range = resolveRange(rawRange);
  const appointments = await dbConnect<Document>(collections.APPOINTMENTS);
  const rows = await appointments.aggregate([
    { $match: doctorScope(user) },
    { $addFields: normalizationFields() },
    { $match: { reportDate: { $gte: range.start, $lte: range.end } } },
    { $addFields: { date: { $dateToString: { format: "%Y-%m-%d", date: "$reportDate" } } } },
    { $group: { _id: { date: "$date", status: "$statusBucket" }, count: { $sum: 1 } } },
    { $sort: { "_id.date": 1 } },
  ]).toArray();
  const map = new Map<string, { completed: number; cancelled: number; noShow: number }>();
  for (const row of rows) {
    const date = String(row._id?.date || "");
    if (!date) continue;
    const item = map.get(date) || { completed: 0, cancelled: 0, noShow: 0 };
    if (row._id.status === "completed") item.completed += Number(row.count);
    if (row._id.status === "cancelled") item.cancelled += Number(row.count);
    if (row._id.status === "noShow") item.noShow += Number(row.count);
    map.set(date, item);
  }
  const items: Document[] = [];
  const cursor = new Date(range.start);
  while (cursor <= range.end) {
    const date = `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, "0")}-${String(cursor.getUTCDate()).padStart(2, "0")}`;
    items.push({ date, ...(map.get(date) || { completed: 0, cancelled: 0, noShow: 0 }) });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return { range: range.key, items };
}

export async function getDoctorReportsEarnings(
  user: SessionUser,
  rawRange: unknown,
) {
  const range = resolveRange(rawRange);
  const rangeDays = Math.max(1, Math.ceil((range.end.getTime() - range.start.getTime()) / 86400000)) + 1;
  const groupBy = rangeDays > 30 ? "week" : "day";
  const appointments = await dbConnect<Document>(collections.APPOINTMENTS);
  const pipeline: Document[] = [
    { $match: doctorScope(user) },
    { $addFields: normalizationFields() },
    { $match: { completionDate: { $gte: range.start, $lte: range.end }, statusBucket: "completed" } },
  ];
  if (groupBy === "day") {
    pipeline.push(
      { $group: { _id: { $dateToString: { format: "%Y-%m-%d", date: "$completionDate" } }, grossEarnings: { $sum: "$grossAmount" }, doctorEarnings: { $sum: "$doctorEarningAmount" }, platformEarnings: { $sum: "$platformEarningAmount" } } },
      { $sort: { _id: 1 } },
    );
  } else {
    pipeline.push(
      { $group: { _id: { year: { $isoWeekYear: "$completionDate" }, week: { $isoWeek: "$completionDate" } }, grossEarnings: { $sum: "$grossAmount" }, doctorEarnings: { $sum: "$doctorEarningAmount" }, platformEarnings: { $sum: "$platformEarningAmount" } } },
      { $sort: { "_id.year": 1, "_id.week": 1 } },
    );
  }
  const rows = await appointments.aggregate(pipeline).toArray();
  const items = rows.map((row) => {
    const label =
      groupBy === "day"
        ? String(row._id)
        : `${row._id.year}-W${String(row._id.week).padStart(2, "0")}`;
    const doctorEarnings = Math.round(Number(row.doctorEarnings || 0) * 100) / 100;
    return {
      label,
      grossEarnings: Math.round(Number(row.grossEarnings || 0) * 100) / 100,
      doctorEarnings,
      platformEarnings: Math.round(Number(row.platformEarnings || 0) * 100) / 100,
      earnings: doctorEarnings,
    };
  });
  return { range: range.key, groupBy, items };
}

export async function getDoctorReportsStatusDistribution(
  user: SessionUser,
  rawRange: unknown,
) {
  const range = resolveRange(rawRange);
  const appointments = await dbConnect<Document>(collections.APPOINTMENTS);
  const rows = await appointments.aggregate([
    { $match: doctorScope(user) },
    { $addFields: normalizationFields() },
    { $match: { reportDate: { $gte: range.start, $lte: range.end }, statusBucket: { $in: ["completed", "cancelled", "noShow"] } } },
    { $group: { _id: "$statusBucket", count: { $sum: 1 } } },
  ]).toArray();
  const data = { completed: 0, cancelled: 0, noShow: 0 };
  for (const row of rows) {
    if (row._id === "completed") data.completed = Number(row.count);
    if (row._id === "cancelled") data.cancelled = Number(row.count);
    if (row._id === "noShow") data.noShow = Number(row.count);
  }
  const total = data.completed + data.cancelled + data.noShow;
  return {
    range: range.key,
    ...data,
    total,
    percentages: {
      completed: total ? Math.round(data.completed / total * 10000) / 100 : 0,
      cancelled: total ? Math.round(data.cancelled / total * 10000) / 100 : 0,
      noShow: total ? Math.round(data.noShow / total * 10000) / 100 : 0,
    },
  };
}

export async function getDoctorReportsDuration(
  user: SessionUser,
  rawRange: unknown,
) {
  const range = resolveRange(rawRange);
  const appointments = await dbConnect<Document>(collections.APPOINTMENTS);
  const rows = await appointments.aggregate([
    { $match: doctorScope(user) },
    { $addFields: normalizationFields() },
    { $match: { reportDate: { $gte: range.start, $lte: range.end }, statusBucket: "completed", durationSeconds: { $gt: 0 } } },
    { $bucket: { groupBy: "$durationSeconds", boundaries: [0, 600, 1200, 1800, 31536000], default: "overflow", output: { count: { $sum: 1 } } } },
  ]).toArray();
  const counts: Record<number, number> = {};
  for (const row of rows) counts[Number(row._id)] = Number(row.count);
  return {
    range: range.key,
    items: [
      { bucket: "0-10 min", count: counts[0] || 0 },
      { bucket: "10-20 min", count: counts[600] || 0 },
      { bucket: "20-30 min", count: counts[1200] || 0 },
      { bucket: "30+ min", count: counts[1800] || 0 },
    ],
  };
}

export async function getDoctorReportsTopPatients(
  user: SessionUser,
  rawRange: unknown,
) {
  const range = resolveRange(rawRange);
  const appointments = await dbConnect<Document>(collections.APPOINTMENTS);
  const rows = await appointments.aggregate([
    { $match: doctorScope(user) },
    { $addFields: normalizationFields() },
    { $match: { reportDate: { $gte: range.start, $lte: range.end } } },
    { $project: { patientKey: { $toString: "$patient" } } },
    { $group: { _id: "$patientKey", visits: { $sum: 1 } } },
    { $sort: { visits: -1 } },
    { $limit: 5 },
    {
      $lookup: {
        from: collections.USERS,
        let: { patientId: "$_id" },
        pipeline: [
          { $match: { $expr: { $eq: [{ $toString: "$_id" }, "$$patientId"] } } },
          { $project: { _id: 0, fullName: 1, email: 1 } },
        ],
        as: "patientInfo",
      },
    },
    { $unwind: { path: "$patientInfo", preserveNullAndEmptyArrays: true } },
    {
      $project: {
        _id: 0,
        patientId: "$_id",
        fullName: { $ifNull: ["$patientInfo.fullName", "Unknown Patient"] },
        email: { $ifNull: ["$patientInfo.email", ""] },
        visits: 1,
      },
    },
  ]).toArray();
  return {
    range: range.key,
    items: rows.map((row) => ({
      patientId: String(row.patientId || ""),
      fullName: String(row.fullName || "Unknown Patient"),
      email: String(row.email || ""),
      visits: Number(row.visits || 0),
    })),
  };
}
