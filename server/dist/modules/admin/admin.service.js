import { and, count, desc, eq, gte, ilike, lt, lte, or, sql } from "drizzle-orm";
import { isMongoObjectId, isUuid, resolvePgUserId } from "../../db/id.js";
import { getPg } from "../../db/postgres.js";
import { adminAuditLogs, adminSettings, appointmentAuditLogs, appointments, doctors, payments, users, } from "../../db/schema/index.js";
import { HttpError } from "../../middleware/error-handler.js";
const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function startOfDay(date) {
    const copy = new Date(date);
    copy.setUTCHours(0, 0, 0, 0);
    return copy;
}
function formatDayLabel(dateStr) {
    const [_, m, d] = dateStr.split("-").map(Number);
    if (!m || !d)
        return dateStr;
    return `${m}/${d}`;
}
function resolveRange(key) {
    const normalized = key === "24h" || key === "7d" || key === "30d" || key === "mtd"
        ? key
        : "mtd";
    const now = new Date();
    const end = now;
    const start = normalized === "24h"
        ? new Date(now.getTime() - 24 * 60 * 60 * 1000)
        : normalized === "7d"
            ? startOfDay(new Date(now.getTime() - 6 * 24 * 60 * 60 * 1000))
            : normalized === "30d"
                ? startOfDay(new Date(now.getTime() - 29 * 24 * 60 * 60 * 1000))
                : new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));
    return { key: normalized, start, end };
}
async function resolveDoctorIdOrThrow(rawId) {
    const id = rawId?.trim();
    if (!id || (!isUuid(id) && !isMongoObjectId(id))) {
        throw new HttpError(400, "Invalid doctor ID");
    }
    if (isUuid(id))
        return id;
    const db = getPg();
    const [row] = await db
        .select({ id: doctors.id })
        .from(doctors)
        .where(eq(doctors.mongoId, id))
        .limit(1);
    if (!row)
        throw new HttpError(404, "Doctor not found");
    return row.id;
}
async function resolvePatientIdOrThrow(rawId) {
    const id = rawId?.trim();
    if (!id || (!isUuid(id) && !isMongoObjectId(id))) {
        throw new HttpError(400, "Invalid patient ID");
    }
    if (isUuid(id))
        return id;
    const db = getPg();
    const [row] = await db
        .select({ id: users.id })
        .from(users)
        .where(eq(users.mongoId, id))
        .limit(1);
    if (!row)
        throw new HttpError(404, "Patient not found");
    return row.id;
}
async function resolveAppointmentIdOrThrow(rawId) {
    const id = rawId?.trim();
    if (!id || (!isUuid(id) && !isMongoObjectId(id))) {
        throw new HttpError(400, "Invalid appointment ID");
    }
    if (isUuid(id))
        return id;
    const db = getPg();
    const [row] = await db
        .select({ id: appointments.id })
        .from(appointments)
        .where(eq(appointments.mongoId, id))
        .limit(1);
    if (!row)
        throw new HttpError(404, "Appointment not found");
    return row.id;
}
export async function getAdminOverviewAnalytics(rawRange) {
    const range = resolveRange(rawRange);
    const { start, end } = range;
    const failuresWindowStart = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const failureThresholdDate = new Date(Date.now() - 60 * 60 * 1000);
    const db = getPg();
    const [[kpiCounts], [failures24hRow], [funnelRow], revenueTrendRows, transactionTrendRows, paymentStatusRows, specializationRows, heatmapRows, topDoctorRows,] = await Promise.all([
        db
            .select({
            totalTransactions: sql `count(${payments.id})::int`,
            completedTransactions: sql `count(*) filter (where ${appointments.paymentStatus} = 'paid')::int`,
            pendingTransactions: sql `count(*) filter (where ${appointments.paymentStatus} = 'unpaid' and ${payments.initiatedAt} is not null and ${appointments.updatedAt} >= ${failureThresholdDate})::int`,
            failedTransactions: sql `count(*) filter (where ${appointments.paymentStatus} = 'unpaid' and ${payments.initiatedAt} is not null and ${appointments.updatedAt} < ${failureThresholdDate})::int`,
            completedConsultations: sql `count(*) filter (where ${appointments.status} = 'completed')::int`,
            totalRevenue: sql `coalesce(sum(case when ${appointments.paymentStatus} = 'paid' then coalesce(${payments.amount}, 0) else 0 end), 0)::double precision`,
        })
            .from(appointments)
            .leftJoin(payments, eq(payments.appointmentId, appointments.id))
            .where(and(gte(appointments.createdAt, start), lte(appointments.createdAt, end))),
        db
            .select({
            count: sql `count(*)::int`,
        })
            .from(appointments)
            .innerJoin(payments, eq(payments.appointmentId, appointments.id))
            .where(and(gte(appointments.createdAt, failuresWindowStart), lte(appointments.createdAt, end), eq(appointments.paymentStatus, "unpaid"), lt(appointments.updatedAt, failureThresholdDate))),
        db
            .select({
            created: sql `count(*)::int`,
            initiated: sql `count(${payments.initiatedAt})::int`,
            paid: sql `count(*) filter (where ${appointments.paymentStatus} = 'paid')::int`,
            completed: sql `count(*) filter (where ${appointments.status} = 'completed')::int`,
        })
            .from(appointments)
            .leftJoin(payments, eq(payments.appointmentId, appointments.id))
            .where(and(gte(appointments.createdAt, start), lte(appointments.createdAt, end))),
        db
            .select({
            day: sql `to_char(${payments.completedAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
            revenue: sql `coalesce(sum(${payments.amount}), 0)::double precision`,
        })
            .from(payments)
            .innerJoin(appointments, eq(appointments.id, payments.appointmentId))
            .where(and(eq(appointments.paymentStatus, "paid"), gte(payments.completedAt, start), lte(payments.completedAt, end)))
            .groupBy(sql `to_char(${payments.completedAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`)
            .orderBy(sql `to_char(${payments.completedAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`),
        db
            .select({
            day: sql `to_char(${appointments.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`,
            transactions: sql `count(*)::int`,
        })
            .from(payments)
            .innerJoin(appointments, eq(appointments.id, payments.appointmentId))
            .where(and(gte(appointments.createdAt, start), lte(appointments.createdAt, end)))
            .groupBy(sql `to_char(${appointments.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`)
            .orderBy(sql `to_char(${appointments.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD')`),
        db
            .select({
            status: appointments.paymentStatus,
            value: sql `count(*)::int`,
        })
            .from(payments)
            .innerJoin(appointments, eq(appointments.id, payments.appointmentId))
            .where(and(gte(appointments.createdAt, start), lte(appointments.createdAt, end)))
            .groupBy(appointments.paymentStatus),
        db
            .select({
            specialization: sql `coalesce(${doctors.specialization}, 'Unknown')`,
            transactions: sql `count(*)::int`,
            revenue: sql `coalesce(sum(coalesce(${payments.amount}, 0)), 0)::double precision`,
        })
            .from(appointments)
            .leftJoin(payments, eq(payments.appointmentId, appointments.id))
            .leftJoin(doctors, eq(doctors.id, appointments.doctorId))
            .where(and(gte(appointments.createdAt, start), lte(appointments.createdAt, end), eq(appointments.paymentStatus, "paid")))
            .groupBy(doctors.specialization)
            .orderBy(desc(sql `count(*)`))
            .limit(8),
        db
            .select({
            dayOfWeek: sql `extract(dow from ${appointments.createdAt} AT TIME ZONE 'UTC')::int`,
            hour: sql `extract(hour from ${appointments.createdAt} AT TIME ZONE 'UTC')::int`,
            transactions: sql `count(*)::int`,
        })
            .from(payments)
            .innerJoin(appointments, eq(appointments.id, payments.appointmentId))
            .where(and(gte(appointments.createdAt, start), lte(appointments.createdAt, end)))
            .groupBy(sql `extract(dow from ${appointments.createdAt} AT TIME ZONE 'UTC')`, sql `extract(hour from ${appointments.createdAt} AT TIME ZONE 'UTC')`)
            .orderBy(sql `extract(dow from ${appointments.createdAt} AT TIME ZONE 'UTC')`, sql `extract(hour from ${appointments.createdAt} AT TIME ZONE 'UTC')`),
        db
            .select({
            doctorName: sql `coalesce(${doctors.fullName}, 'Unknown doctor')`,
            specialization: sql `coalesce(${doctors.specialization}, 'Unknown')`,
            transactions: sql `count(*)::int`,
            revenue: sql `coalesce(sum(coalesce(${payments.amount}, 0)), 0)::double precision`,
        })
            .from(appointments)
            .leftJoin(payments, eq(payments.appointmentId, appointments.id))
            .leftJoin(doctors, eq(doctors.id, appointments.doctorId))
            .where(and(gte(appointments.createdAt, start), lte(appointments.createdAt, end), eq(appointments.paymentStatus, "paid")))
            .groupBy(doctors.id, doctors.fullName, doctors.specialization)
            .orderBy(desc(sql `count(*)`))
            .limit(5),
    ]);
    const totalTransactions = Number(kpiCounts?.totalTransactions || 0);
    const completedTransactions = Number(kpiCounts?.completedTransactions || 0);
    const totalRevenue = Number(kpiCounts?.totalRevenue || 0);
    const averageTransactionValue = completedTransactions > 0
        ? Number((totalRevenue / completedTransactions).toFixed(2))
        : 0;
    const paymentSuccessRate = totalTransactions > 0
        ? Number(((completedTransactions / totalTransactions) * 100).toFixed(2))
        : 0;
    return {
        dateRange: {
            key: range.key,
            startDate: start.toISOString(),
            endDate: end.toISOString(),
        },
        kpis: {
            totalTransactions,
            completedTransactions,
            pendingTransactions: Number(kpiCounts?.pendingTransactions || 0),
            failedTransactions: Number(kpiCounts?.failedTransactions || 0),
            paymentFailures24h: Number(failures24hRow?.count || 0),
            completedConsultations: Number(kpiCounts?.completedConsultations || 0),
            totalRevenue,
            averageTransactionValue,
            paymentSuccessRate,
        },
        charts: {
            revenueTrend: revenueTrendRows.map((row) => ({
                label: formatDayLabel(row.day),
                revenue: Number(row.revenue || 0),
            })),
            transactionTrend: transactionTrendRows.map((row) => ({
                label: formatDayLabel(row.day),
                transactions: Number(row.transactions || 0),
            })),
            paymentStatus: paymentStatusRows.map((row) => ({
                label: String(row.status || "unknown"),
                value: Number(row.value || 0),
            })),
            paymentFunnel: [
                { label: "Created", value: Number(funnelRow?.created || 0) },
                { label: "Payment Initiated", value: Number(funnelRow?.initiated || 0) },
                { label: "Paid", value: Number(funnelRow?.paid || 0) },
                {
                    label: "Consultation Completed",
                    value: Number(funnelRow?.completed || 0),
                },
            ],
            specializationBreakdown: specializationRows.map((row) => ({
                specialization: row.specialization,
                transactions: Number(row.transactions || 0),
                revenue: Number(row.revenue || 0),
            })),
            transactionHeatmap: heatmapRows.map((row) => ({
                day: DAY_NAMES[Math.max(0, Math.min(6, Number(row.dayOfWeek || 0)))],
                hour: Number(row.hour || 0),
                transactions: Number(row.transactions || 0),
            })),
            topDoctors: topDoctorRows.map((row) => ({
                doctorName: row.doctorName,
                specialization: row.specialization,
                transactions: Number(row.transactions || 0),
                revenue: Number(row.revenue || 0),
            })),
        },
    };
}
export async function getAdminAppointments(rawQuery) {
    const page = Number(rawQuery.page || 1);
    const limit = Number(rawQuery.limit || 12);
    const safePage = Number.isFinite(page) && page > 0 ? Math.floor(page) : 1;
    const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.min(Math.floor(limit), 100) : 12;
    const status = typeof rawQuery.status === "string" ? rawQuery.status : "all";
    const paymentStatus = typeof rawQuery.paymentStatus === "string" ? rawQuery.paymentStatus : "all";
    const search = typeof rawQuery.search === "string" ? rawQuery.search.trim() : "";
    const conditions = [];
    if (status !== "all") {
        const normalized = status
            .trim()
            .toLowerCase()
            .replace(/[\s-]+/g, "_");
        conditions.push(eq(appointments.status, normalized));
    }
    if (paymentStatus !== "all") {
        conditions.push(eq(appointments.paymentStatus, paymentStatus));
    }
    if (search) {
        const pattern = `%${search}%`;
        conditions.push(or(ilike(appointments.appointmentCode, pattern), ilike(payments.transactionId, pattern)));
    }
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const db = getPg();
    const [rows, totalRows] = await Promise.all([
        db
            .select({ appt: appointments, payment: payments })
            .from(appointments)
            .leftJoin(payments, eq(payments.appointmentId, appointments.id))
            .where(whereClause)
            .orderBy(desc(appointments.appointmentDate), desc(appointments.createdAt))
            .limit(safeLimit)
            .offset((safePage - 1) * safeLimit),
        db
            .select({ total: count() })
            .from(appointments)
            .leftJoin(payments, eq(payments.appointmentId, appointments.id))
            .where(whereClause),
    ]);
    const total = Number(totalRows[0]?.total ?? 0);
    return {
        success: true,
        message: "Appointments fetched",
        data: rows.map(({ appt, payment }) => ({
            ...appt,
            _id: appt.id,
            appointmentId: appt.appointmentCode,
            payment: payment
                ? {
                    ...payment,
                    amount: Number(payment.amount),
                    doctorAmount: Number(payment.doctorAmount),
                    platformAmount: Number(payment.platformAmount),
                }
                : null,
        })),
        pagination: {
            page: safePage,
            limit: safeLimit,
            total,
            totalPages: Math.ceil(total / safeLimit),
        },
    };
}
export async function listDoctorApprovals(rawQuery) {
    const status = typeof rawQuery.status === "string" ? rawQuery.status : "pending";
    if (!["pending", "approved", "rejected"].includes(status)) {
        throw new HttpError(400, "Invalid status filter");
    }
    const page = Number(rawQuery.page || 1);
    const limit = Number(rawQuery.limit || 10);
    const safePage = Number.isFinite(page) && page > 0 ? Math.floor(page) : 1;
    const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.min(Math.floor(limit), 100) : 10;
    const db = getPg();
    const whereClause = eq(doctors.approvalStatus, status);
    const [rows, totalRows] = await Promise.all([
        db
            .select()
            .from(doctors)
            .where(whereClause)
            .orderBy(desc(doctors.createdAt))
            .limit(safeLimit)
            .offset((safePage - 1) * safeLimit),
        db.select({ total: count() }).from(doctors).where(whereClause),
    ]);
    const total = Number(totalRows[0]?.total ?? 0);
    return {
        success: true,
        data: rows.map((d) => ({
            ...d,
            _id: d.id,
            consultationFee: Number(d.consultationFee),
            rating: d.rating !== null ? Number(d.rating) : 0,
        })),
        pagination: {
            page: safePage,
            limit: safeLimit,
            total,
            totalPages: Math.ceil(total / safeLimit),
        },
    };
}
export async function moderateDoctorApproval(rawBody, user) {
    if (!rawBody || typeof rawBody !== "object") {
        throw new HttpError(400, "Validation error");
    }
    const body = rawBody;
    if (typeof body.doctorId !== "string" ||
        (body.action !== "approve" && body.action !== "reject")) {
        throw new HttpError(400, "Validation error");
    }
    const doctorId = await resolveDoctorIdOrThrow(body.doctorId);
    const actorId = await resolvePgUserId({ id: user.id, email: user.email });
    const db = getPg();
    const [doctor] = await db
        .select()
        .from(doctors)
        .where(eq(doctors.id, doctorId))
        .limit(1);
    if (!doctor)
        throw new HttpError(404, "Doctor not found");
    const now = new Date();
    const reason = typeof body.reason === "string" && body.reason.trim()
        ? body.reason.trim()
        : "No reason provided";
    await db.transaction(async (tx) => {
        if (body.action === "approve") {
            await tx
                .update(doctors)
                .set({
                approvalStatus: "approved",
                status: "active",
                isVerified: true,
                updatedAt: now,
            })
                .where(eq(doctors.id, doctor.id));
            if (doctor.userId) {
                await tx
                    .update(users)
                    .set({
                    role: "doctor",
                    status: "active",
                    isVerified: true,
                    profileCompleted: true,
                    updatedAt: now,
                })
                    .where(eq(users.id, doctor.userId));
            }
            else {
                await tx
                    .update(users)
                    .set({
                    role: "doctor",
                    status: "active",
                    isVerified: true,
                    profileCompleted: true,
                    updatedAt: now,
                })
                    .where(eq(users.email, doctor.email.toLowerCase()));
            }
        }
        else {
            await tx
                .update(doctors)
                .set({
                approvalStatus: "rejected",
                status: "inactive",
                moderation: {
                    ...(doctor.moderation || {}),
                    state: "rejected",
                    reason,
                    updatedAt: now.toISOString(),
                },
                updatedAt: now,
            })
                .where(eq(doctors.id, doctor.id));
        }
        await tx.insert(adminAuditLogs).values({
            actorId,
            entityType: "doctor",
            entityId: doctor.id,
            action: `doctor.${body.action}`,
            reason: body.action === "reject" ? reason : null,
            createdAt: now,
        });
    });
    return {
        success: true,
        message: body.action === "approve"
            ? `Doctor ${doctor.fullName} has been approved successfully!`
            : `Doctor ${doctor.fullName} application has been rejected.`,
        data: {
            doctorId: doctor.id,
            status: body.action === "approve" ? "approved" : "rejected",
            approvalStatus: body.action === "approve" ? "approved" : "rejected",
            reason: body.action === "reject" ? reason : undefined,
        },
    };
}
export async function getAdminIntegrationsHealth() {
    const db = getPg();
    const [[settingsDoc], [userCountRow]] = await Promise.all([
        db
            .select()
            .from(adminSettings)
            .where(eq(adminSettings.key, "platform"))
            .limit(1),
        db.select({ total: count() }).from(users),
    ]);
    return {
        success: true,
        message: "Integration health fetched",
        data: {
            checkedAt: new Date().toISOString(),
            database: {
                status: "healthy",
                detail: "PostgreSQL reachable",
                userCount: Number(userCountRow?.total ?? 0),
            },
            settings: {
                status: settingsDoc ? "configured" : "default",
                detail: settingsDoc
                    ? "Platform settings loaded"
                    : "Settings initialized by default",
            },
            gateway: {
                status: "unknown",
                detail: "SSLCommerz health requires an external probe",
            },
            stream: {
                status: "unknown",
                detail: "Stream health requires an external probe",
            },
        },
    };
}
export async function getAdminPatients(rawQuery) {
    const page = Number(rawQuery.page || 1);
    const limit = Number(rawQuery.limit || 12);
    const safePage = Number.isFinite(page) && page > 0 ? Math.floor(page) : 1;
    const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.min(Math.floor(limit), 100) : 12;
    const status = typeof rawQuery.status === "string" ? rawQuery.status : "all";
    const search = typeof rawQuery.search === "string" ? rawQuery.search.trim() : "";
    const conditions = [eq(users.role, "patient")];
    if (status !== "all") {
        conditions.push(eq(users.status, status));
    }
    if (search) {
        const pattern = `%${search}%`;
        conditions.push(or(ilike(users.fullName, pattern), ilike(users.email, pattern)));
    }
    const whereClause = and(...conditions);
    const db = getPg();
    const [rows, totalRows, [statsRow]] = await Promise.all([
        db
            .select({
            id: users.id,
            fullName: users.fullName,
            email: users.email,
            phone: users.phone,
            status: users.status,
            isVerified: users.isVerified,
            profileCompleted: users.profileCompleted,
            profileImage: users.profileImage,
            moderation: users.moderation,
            createdAt: users.createdAt,
            updatedAt: users.updatedAt,
        })
            .from(users)
            .where(whereClause)
            .orderBy(desc(users.createdAt))
            .limit(safeLimit)
            .offset((safePage - 1) * safeLimit),
        db.select({ total: count() }).from(users).where(whereClause),
        db
            .select({
            active: sql `count(*) filter (where ${users.status} = 'active')::int`,
            inactive: sql `count(*) filter (where ${users.status} = 'inactive')::int`,
            suspended: sql `count(*) filter (where ${users.status} = 'suspended' or coalesce(${users.moderation}->>'state', '') = 'suspended')::int`,
            banned: sql `count(*) filter (where ${users.status} = 'banned' or coalesce(${users.moderation}->>'state', '') = 'banned')::int`,
            unverified: sql `count(*) filter (where ${users.isVerified} = false)::int`,
        })
            .from(users)
            .where(eq(users.role, "patient")),
    ]);
    const total = Number(totalRows[0]?.total ?? 0);
    const data = await Promise.all(rows.map(async (row) => {
        const [activity] = await db
            .select({
            totalAppointments: sql `count(*)::int`,
            completedAppointments: sql `count(*) filter (where ${appointments.status} = 'completed')::int`,
            approvedAppointments: sql `count(*) filter (where ${appointments.status} = 'approved')::int`,
            lastAppointmentAt: sql `max(${appointments.appointmentDate})`,
        })
            .from(appointments)
            .where(eq(appointments.patientId, row.id));
        return {
            ...row,
            _id: row.id,
            activity: {
                totalAppointments: Number(activity?.totalAppointments || 0),
                completedAppointments: Number(activity?.completedAppointments || 0),
                approvedAppointments: Number(activity?.approvedAppointments || 0),
                lastAppointmentAt: activity?.lastAppointmentAt ?? null,
            },
            risk: { score: 10, level: "low", reasons: [] },
        };
    }));
    return {
        success: true,
        message: "Patients fetched",
        data,
        stats: {
            total,
            active: Number(statsRow?.active || 0),
            inactive: Number(statsRow?.inactive || 0),
            suspended: Number(statsRow?.suspended || 0),
            banned: Number(statsRow?.banned || 0),
            unverified: Number(statsRow?.unverified || 0),
        },
        pagination: {
            page: safePage,
            limit: safeLimit,
            total,
            totalPages: Math.ceil(total / safeLimit),
        },
    };
}
export async function moderateAdminPatient(patientId, action, reason, durationDays, actorUserId) {
    const pgPatientId = await resolvePatientIdOrThrow(patientId);
    const db = getPg();
    const [patient] = await db
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.id, pgPatientId), eq(users.role, "patient")))
        .limit(1);
    if (!patient)
        throw new HttpError(404, "Patient not found");
    const now = new Date();
    const nextStatus = action === "reactivate"
        ? "active"
        : action === "suspend"
            ? "suspended"
            : "banned";
    const moderationState = action === "reactivate"
        ? "none"
        : action === "suspend"
            ? "suspended"
            : "banned";
    const until = action === "suspend" && durationDays
        ? new Date(now.getTime() + durationDays * 24 * 60 * 60 * 1000).toISOString()
        : null;
    const updated = await db.transaction(async (tx) => {
        const [row] = await tx
            .update(users)
            .set({
            status: nextStatus,
            moderation: {
                state: moderationState,
                reason: reason || null,
                until,
                updatedAt: now.toISOString(),
                updatedBy: actorUserId ?? null,
            },
            updatedAt: now,
        })
            .where(eq(users.id, patient.id))
            .returning({
            id: users.id,
            fullName: users.fullName,
            email: users.email,
            status: users.status,
            moderation: users.moderation,
            updatedAt: users.updatedAt,
        });
        await tx.insert(adminAuditLogs).values({
            entityType: "patient",
            entityId: patient.id,
            action: `patient.${action}`,
            reason: reason || null,
            metadata: { durationDays: durationDays || null },
            actorId: actorUserId ?? null,
            createdAt: now,
        });
        return row;
    });
    return {
        success: true,
        message: `Patient ${action}d successfully`,
        data: { ...updated, _id: updated.id },
    };
}
export async function getAdminAudit(entityType, entityId, limit = 30) {
    const safeLimit = Math.min(Math.max(Number(limit || 30), 1), 100);
    const resolvedId = entityType === "patient"
        ? await resolvePatientIdOrThrow(entityId)
        : entityType === "doctor"
            ? await resolveDoctorIdOrThrow(entityId)
            : await resolveAppointmentIdOrThrow(entityId);
    const db = getPg();
    const rows = await db
        .select()
        .from(adminAuditLogs)
        .where(and(eq(adminAuditLogs.entityType, entityType), eq(adminAuditLogs.entityId, resolvedId)))
        .orderBy(desc(adminAuditLogs.createdAt))
        .limit(safeLimit);
    return {
        success: true,
        message: "Audit trail fetched",
        data: rows.map((r) => ({ ...r, _id: r.id })),
    };
}
export async function runAdminAppointmentAction(appointmentId, action, reason, actorUserId) {
    const pgAppointmentId = await resolveAppointmentIdOrThrow(appointmentId);
    const db = getPg();
    const [appointment] = await db
        .select()
        .from(appointments)
        .where(eq(appointments.id, pgAppointmentId))
        .limit(1);
    if (!appointment)
        throw new HttpError(404, "Appointment not found");
    const nextStatus = action === "cancel"
        ? "cancelled"
        : action === "complete"
            ? "completed"
            : appointment.status;
    const now = new Date();
    const updated = await db.transaction(async (tx) => {
        const [row] = await tx
            .update(appointments)
            .set({
            status: nextStatus,
            ...(action === "refund" ? { paymentStatus: "refunded" } : {}),
            updatedAt: now,
        })
            .where(eq(appointments.id, appointment.id))
            .returning();
        await tx.insert(appointmentAuditLogs).values({
            appointmentId: appointment.id,
            action: `Admin ${action}`,
            performedBy: "Admin",
            fromStatus: appointment.status,
            toStatus: nextStatus,
            createdAt: now,
        });
        await tx.insert(adminAuditLogs).values({
            actorId: actorUserId ?? null,
            entityType: "appointment",
            entityId: appointment.id,
            action: `appointment.${action}`,
            reason: reason || null,
            createdAt: now,
        });
        return row;
    });
    return {
        success: true,
        message: `Appointment ${action} action completed`,
        data: { ...updated, _id: updated.id, appointmentId: updated.appointmentCode },
    };
}
export async function getAdminDoctors(rawQuery) {
    const page = Number(rawQuery.page || 1);
    const limit = Number(rawQuery.limit || 12);
    const safePage = Number.isFinite(page) && page > 0 ? Math.floor(page) : 1;
    const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.min(Math.floor(limit), 100) : 12;
    const search = typeof rawQuery.search === "string" ? rawQuery.search.trim() : "";
    const conditions = [];
    if (typeof rawQuery.approvalStatus === "string" &&
        ["pending", "approved", "rejected"].includes(rawQuery.approvalStatus)) {
        conditions.push(eq(doctors.approvalStatus, rawQuery.approvalStatus));
    }
    if (search) {
        const pattern = `%${search}%`;
        conditions.push(or(ilike(doctors.fullName, pattern), ilike(doctors.email, pattern)));
    }
    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;
    const db = getPg();
    const [rows, totalRows] = await Promise.all([
        db
            .select()
            .from(doctors)
            .where(whereClause)
            .orderBy(desc(doctors.createdAt))
            .limit(safeLimit)
            .offset((safePage - 1) * safeLimit),
        db.select({ total: count() }).from(doctors).where(whereClause),
    ]);
    const total = Number(totalRows[0]?.total ?? 0);
    return {
        success: true,
        message: "Doctors fetched",
        data: rows.map((d) => ({
            ...d,
            _id: d.id,
            consultationFee: Number(d.consultationFee),
            rating: d.rating !== null ? Number(d.rating) : 0,
        })),
        pagination: {
            page: safePage,
            limit: safeLimit,
            total,
            totalPages: Math.ceil(total / safeLimit),
        },
    };
}
export async function moderateAdminDoctor(doctorId, action, reason, actorUserId) {
    const pgDoctorId = await resolveDoctorIdOrThrow(doctorId);
    const db = getPg();
    const [doctor] = await db
        .select()
        .from(doctors)
        .where(eq(doctors.id, pgDoctorId))
        .limit(1);
    if (!doctor)
        throw new HttpError(404, "Doctor not found");
    const now = new Date();
    let doctorUpdate;
    if (action === "approve") {
        doctorUpdate = {
            approvalStatus: "approved",
            status: "active",
            isVerified: true,
            updatedAt: now,
        };
    }
    else if (action === "reject") {
        doctorUpdate = {
            approvalStatus: "rejected",
            status: "inactive",
            moderation: {
                ...(doctor.moderation || {}),
                state: "rejected",
                reason: reason || "No reason provided",
                updatedAt: now.toISOString(),
            },
            updatedAt: now,
        };
    }
    else {
        const state = action === "reactivate"
            ? "none"
            : action === "suspend"
                ? "suspended"
                : "banned";
        doctorUpdate = {
            status: action === "reactivate"
                ? "active"
                : action === "suspend"
                    ? "suspended"
                    : "banned",
            moderation: {
                ...(doctor.moderation || {}),
                state,
                reason: reason || null,
                updatedAt: now.toISOString(),
            },
            updatedAt: now,
        };
    }
    const nextRole = action === "approve" || action === "reactivate" ? "doctor" : "patient";
    const nextUserStatus = doctorUpdate.status ?? "inactive";
    const updated = await db.transaction(async (tx) => {
        const [row] = await tx
            .update(doctors)
            .set(doctorUpdate)
            .where(eq(doctors.id, doctor.id))
            .returning();
        if (doctor.userId) {
            await tx
                .update(users)
                .set({ role: nextRole, status: nextUserStatus, updatedAt: now })
                .where(eq(users.id, doctor.userId));
        }
        else {
            await tx
                .update(users)
                .set({ role: nextRole, status: nextUserStatus, updatedAt: now })
                .where(eq(users.email, doctor.email.toLowerCase()));
        }
        await tx.insert(adminAuditLogs).values({
            entityType: "doctor",
            entityId: doctor.id,
            action: `doctor.${action}`,
            reason: reason || null,
            actorId: actorUserId ?? null,
            createdAt: now,
        });
        return row;
    });
    return {
        success: true,
        message: `Doctor ${action} action completed`,
        data: {
            ...updated,
            _id: updated.id,
            consultationFee: Number(updated.consultationFee),
            rating: updated.rating !== null ? Number(updated.rating) : 0,
        },
    };
}
export async function getAdminModerationSummary() {
    const db = getPg();
    const [[patientStats], [doctorStats]] = await Promise.all([
        db
            .select({
            suspended: sql `count(*) filter (where ${users.status} = 'suspended' or coalesce(${users.moderation}->>'state', '') = 'suspended')::int`,
            banned: sql `count(*) filter (where ${users.status} = 'banned' or coalesce(${users.moderation}->>'state', '') = 'banned')::int`,
        })
            .from(users)
            .where(eq(users.role, "patient")),
        db
            .select({
            suspended: sql `count(*) filter (where ${doctors.status} = 'suspended' or coalesce(${doctors.moderation}->>'state', '') = 'suspended')::int`,
            banned: sql `count(*) filter (where ${doctors.status} = 'banned' or coalesce(${doctors.moderation}->>'state', '') = 'banned')::int`,
            pendingApproval: sql `count(*) filter (where ${doctors.approvalStatus} = 'pending')::int`,
        })
            .from(doctors),
    ]);
    return {
        patientsSuspended: Number(patientStats?.suspended || 0),
        patientsBanned: Number(patientStats?.banned || 0),
        doctorsSuspended: Number(doctorStats?.suspended || 0),
        doctorsBanned: Number(doctorStats?.banned || 0),
        doctorsPendingApproval: Number(doctorStats?.pendingApproval || 0),
    };
}
//# sourceMappingURL=admin.service.js.map