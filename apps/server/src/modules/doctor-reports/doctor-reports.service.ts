import { and, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { isMongoObjectId, isUuid, resolvePgUserId } from "../../db/id.js";
import { getPg } from "../../db/postgres.js";
import {
  appointments,
  doctors,
  payments,
  users,
} from "../../db/schema/index.js";
import type { SessionUser } from "../../middleware/auth.js";
import { HttpError } from "../../middleware/error-handler.js";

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

function round2(n: number) {
  return Math.round(n * 100) / 100;
}

async function resolveDoctorIdsForReports(user: SessionUser): Promise<string[]> {
  const db = getPg();
  const ids = new Set<string>();

  if (user.doctorId) {
    const raw = user.doctorId.trim();
    if (isUuid(raw)) {
      ids.add(raw);
    } else if (isMongoObjectId(raw)) {
      const [row] = await db
        .select({ id: doctors.id })
        .from(doctors)
        .where(eq(doctors.mongoId, raw))
        .limit(1);
      if (row) ids.add(row.id);
    }
  }

  const pgUserId = await resolvePgUserId({ id: user.id, email: user.email });
  if (pgUserId) {
    const [byUser] = await db
      .select({ id: doctors.id })
      .from(doctors)
      .where(eq(doctors.userId, pgUserId))
      .limit(1);
    if (byUser) ids.add(byUser.id);
  }

  if (ids.size === 0 && user.email) {
    const [byEmail] = await db
      .select({ id: doctors.id })
      .from(doctors)
      .where(eq(doctors.email, user.email.trim().toLowerCase()))
      .limit(1);
    if (byEmail) ids.add(byEmail.id);
  }

  if (ids.size === 0) {
    throw new HttpError(401, "Missing authenticated doctor id");
  }
  return Array.from(ids);
}

export async function getDoctorReportsOverview(
  user: SessionUser,
  rawRange: unknown,
) {
  const range = resolveRange(rawRange);
  const doctorIds = await resolveDoctorIdsForReports(user);
  const db = getPg();

  const [row] = await db
    .select({
      totalAppointments: sql<number>`count(*)::int`,
      completed: sql<number>`count(*) filter (where ${appointments.status} = 'completed')::int`,
      cancelled: sql<number>`count(*) filter (where ${appointments.status} in ('cancelled', 'expired'))::int`,
      noShow: sql<number>`count(*) filter (where ${appointments.status} = 'no_show')::int`,
      grossEarnings: sql<number>`coalesce(sum(case when ${appointments.status} = 'completed' then coalesce(${payments.amount}, 0) else 0 end), 0)::double precision`,
      doctorEarnings: sql<number>`coalesce(sum(case when ${appointments.status} = 'completed' then coalesce(${payments.doctorAmount}, coalesce(${payments.amount}, 0) * 0.8) else 0 end), 0)::double precision`,
      platformEarnings: sql<number>`coalesce(sum(case when ${appointments.status} = 'completed' then coalesce(${payments.platformAmount}, coalesce(${payments.amount}, 0) * 0.2) else 0 end), 0)::double precision`,
      avgDuration: sql<number>`coalesce(avg(case when ${appointments.status} = 'completed' and ${appointments.videoDurationSeconds} > 0 then ${appointments.videoDurationSeconds} end), 0)::double precision`,
    })
    .from(appointments)
    .leftJoin(payments, eq(payments.appointmentId, appointments.id))
    .where(
      and(
        inArray(appointments.doctorId, doctorIds),
        gte(appointments.appointmentDate, range.start),
        lte(appointments.appointmentDate, range.end),
      ),
    );

  const doctorEarnings = round2(Number(row?.doctorEarnings || 0));
  return {
    totalAppointments: Number(row?.totalAppointments || 0),
    completed: Number(row?.completed || 0),
    cancelled: Number(row?.cancelled || 0),
    noShow: Number(row?.noShow || 0),
    totalEarnings: doctorEarnings,
    grossEarnings: round2(Number(row?.grossEarnings || 0)),
    doctorEarnings,
    platformEarnings: round2(Number(row?.platformEarnings || 0)),
    doctorShareRate: 0.8,
    platformShareRate: 0.2,
    avgConsultationDuration: round2(Number(row?.avgDuration || 0)),
  };
}

export async function getDoctorReportsTrends(
  user: SessionUser,
  rawRange: unknown,
) {
  const range = resolveRange(rawRange);
  const doctorIds = await resolveDoctorIdsForReports(user);
  const db = getPg();

  const rows = await db
    .select({
      date: sql<string>`to_char(${appointments.appointmentDate} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
      status: appointments.status,
      count: sql<number>`count(*)::int`,
    })
    .from(appointments)
    .where(
      and(
        inArray(appointments.doctorId, doctorIds),
        gte(appointments.appointmentDate, range.start),
        lte(appointments.appointmentDate, range.end),
      ),
    )
    .groupBy(
      sql`to_char(${appointments.appointmentDate} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
      appointments.status,
    );

  const map = new Map<
    string,
    { completed: number; cancelled: number; noShow: number }
  >();
  for (const row of rows) {
    const item = map.get(row.date) || { completed: 0, cancelled: 0, noShow: 0 };
    if (row.status === "completed") item.completed += Number(row.count);
    if (row.status === "cancelled" || row.status === "expired") {
      item.cancelled += Number(row.count);
    }
    if (row.status === "no_show") item.noShow += Number(row.count);
    map.set(row.date, item);
  }

  const items: Array<{
    date: string;
    completed: number;
    cancelled: number;
    noShow: number;
  }> = [];
  const cursor = new Date(range.start);
  while (cursor <= range.end) {
    const date = `${cursor.getUTCFullYear()}-${String(cursor.getUTCMonth() + 1).padStart(2, "0")}-${String(cursor.getUTCDate()).padStart(2, "0")}`;
    items.push({
      date,
      ...(map.get(date) || { completed: 0, cancelled: 0, noShow: 0 }),
    });
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return { range: range.key, items };
}

export async function getDoctorReportsEarnings(
  user: SessionUser,
  rawRange: unknown,
) {
  const range = resolveRange(rawRange);
  const doctorIds = await resolveDoctorIdsForReports(user);
  const db = getPg();
  const rangeDays =
    Math.max(1, Math.ceil((range.end.getTime() - range.start.getTime()) / 86400000)) +
    1;
  const groupBy = rangeDays > 30 ? "week" : "day";

  const labelExpr =
    groupBy === "day"
      ? sql<string>`to_char(coalesce(${payments.completedAt}, ${appointments.updatedAt}, ${appointments.appointmentDate}) AT TIME ZONE 'UTC', 'YYYY-MM-DD')`
      : sql<string>`to_char(coalesce(${payments.completedAt}, ${appointments.updatedAt}, ${appointments.appointmentDate}) AT TIME ZONE 'UTC', 'IYYY-"W"IW')`;

  const completionDateExpr = sql`coalesce(${payments.completedAt}, ${appointments.updatedAt}, ${appointments.appointmentDate})`;

  const rows = await db
    .select({
      label: labelExpr,
      grossEarnings: sql<number>`coalesce(sum(coalesce(${payments.amount}, 0)), 0)::double precision`,
      doctorEarnings: sql<number>`coalesce(sum(coalesce(${payments.doctorAmount}, coalesce(${payments.amount}, 0) * 0.8)), 0)::double precision`,
      platformEarnings: sql<number>`coalesce(sum(coalesce(${payments.platformAmount}, coalesce(${payments.amount}, 0) * 0.2)), 0)::double precision`,
    })
    .from(appointments)
    .leftJoin(payments, eq(payments.appointmentId, appointments.id))
    .where(
      and(
        inArray(appointments.doctorId, doctorIds),
        eq(appointments.status, "completed"),
        gte(completionDateExpr, range.start),
        lte(completionDateExpr, range.end),
      ),
    )
    .groupBy(labelExpr)
    .orderBy(labelExpr);

  const items = rows.map((row) => {
    const doctorEarnings = round2(Number(row.doctorEarnings || 0));
    return {
      label: row.label,
      grossEarnings: round2(Number(row.grossEarnings || 0)),
      doctorEarnings,
      platformEarnings: round2(Number(row.platformEarnings || 0)),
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
  const doctorIds = await resolveDoctorIdsForReports(user);
  const db = getPg();

  const [row] = await db
    .select({
      completed: sql<number>`count(*) filter (where ${appointments.status} = 'completed')::int`,
      cancelled: sql<number>`count(*) filter (where ${appointments.status} in ('cancelled', 'expired'))::int`,
      noShow: sql<number>`count(*) filter (where ${appointments.status} = 'no_show')::int`,
    })
    .from(appointments)
    .where(
      and(
        inArray(appointments.doctorId, doctorIds),
        gte(appointments.appointmentDate, range.start),
        lte(appointments.appointmentDate, range.end),
      ),
    );

  const data = {
    completed: Number(row?.completed || 0),
    cancelled: Number(row?.cancelled || 0),
    noShow: Number(row?.noShow || 0),
  };
  const total = data.completed + data.cancelled + data.noShow;

  return {
    range: range.key,
    ...data,
    total,
    percentages: {
      completed: total ? round2((data.completed / total) * 100) : 0,
      cancelled: total ? round2((data.cancelled / total) * 100) : 0,
      noShow: total ? round2((data.noShow / total) * 100) : 0,
    },
  };
}

export async function getDoctorReportsDuration(
  user: SessionUser,
  rawRange: unknown,
) {
  const range = resolveRange(rawRange);
  const doctorIds = await resolveDoctorIdsForReports(user);
  const db = getPg();

  const [row] = await db
    .select({
      b0: sql<number>`count(*) filter (where ${appointments.videoDurationSeconds} > 0 and ${appointments.videoDurationSeconds} < 600)::int`,
      b600: sql<number>`count(*) filter (where ${appointments.videoDurationSeconds} >= 600 and ${appointments.videoDurationSeconds} < 1200)::int`,
      b1200: sql<number>`count(*) filter (where ${appointments.videoDurationSeconds} >= 1200 and ${appointments.videoDurationSeconds} < 1800)::int`,
      b1800: sql<number>`count(*) filter (where ${appointments.videoDurationSeconds} >= 1800)::int`,
    })
    .from(appointments)
    .where(
      and(
        inArray(appointments.doctorId, doctorIds),
        eq(appointments.status, "completed"),
        gte(appointments.appointmentDate, range.start),
        lte(appointments.appointmentDate, range.end),
      ),
    );

  return {
    range: range.key,
    items: [
      { bucket: "0-10 min", count: Number(row?.b0 || 0) },
      { bucket: "10-20 min", count: Number(row?.b600 || 0) },
      { bucket: "20-30 min", count: Number(row?.b1200 || 0) },
      { bucket: "30+ min", count: Number(row?.b1800 || 0) },
    ],
  };
}

export async function getDoctorReportsTopPatients(
  user: SessionUser,
  rawRange: unknown,
) {
  const range = resolveRange(rawRange);
  const doctorIds = await resolveDoctorIdsForReports(user);
  const db = getPg();

  const rows = await db
    .select({
      patientId: users.id,
      fullName: users.fullName,
      email: users.email,
      visits: sql<number>`count(*)::int`,
    })
    .from(appointments)
    .innerJoin(users, eq(users.id, appointments.patientId))
    .where(
      and(
        inArray(appointments.doctorId, doctorIds),
        gte(appointments.appointmentDate, range.start),
        lte(appointments.appointmentDate, range.end),
      ),
    )
    .groupBy(users.id, users.fullName, users.email)
    .orderBy(desc(sql`count(*)`))
    .limit(5);

  return {
    range: range.key,
    items: rows.map((row) => ({
      patientId: row.patientId,
      fullName: row.fullName || "Unknown Patient",
      email: row.email || "",
      visits: Number(row.visits || 0),
    })),
  };
}
