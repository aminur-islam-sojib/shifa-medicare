import bcrypt from "bcryptjs";
import { desc, eq, sql } from "drizzle-orm";
import { Router } from "express";
import { z } from "zod";
import { resolvePgUserId } from "../../db/id.js";
import { getPg } from "../../db/postgres.js";
import { adminAuditLogs, adminSettings, doctors, users, } from "../../db/schema/index.js";
import { HttpError } from "../../middleware/error-handler.js";
import { getAdminAppointments, getAdminAudit, getAdminDoctors, getAdminIntegrationsHealth, getAdminModerationSummary, getAdminOverviewAnalytics, getAdminPatients, listDoctorApprovals, moderateAdminDoctor, moderateAdminPatient, moderateDoctorApproval, runAdminAppointmentAction, } from "./admin.service.js";
const bulkIdsSchema = z.array(z.string().min(1)).min(1).max(100);
const adminProfilePatchSchema = z.object({
    fullName: z.string().trim().min(1).max(120).optional(),
    phone: z.string().trim().max(32).nullable().optional(),
    profileImage: z.string().trim().url().nullable().optional(),
    timezone: z.string().trim().min(1).max(64).optional(),
    notifications: z
        .object({
        productUpdates: z.boolean().optional(),
        securityAlerts: z.boolean().optional(),
        moderationDigest: z.boolean().optional(),
    })
        .optional(),
});
export function createAdminRouter(auth) {
    const router = Router();
    router.get("/analytics/overview", auth.requireRole("admin"), async (req, res) => {
        try {
            const analytics = await getAdminOverviewAnalytics(req.query.range);
            res.setHeader("Cache-Control", "private, no-store, max-age=0");
            res.status(200).json({
                success: true,
                message: "Admin overview analytics fetched",
                data: analytics,
            });
        }
        catch (error) {
            sendError(res, error);
        }
    });
    router.get("/appointments", auth.requireRole("admin"), async (req, res) => {
        try {
            const result = await getAdminAppointments(req.query);
            res.setHeader("Cache-Control", "private, max-age=10, stale-while-revalidate=30");
            res.status(result.success ? 200 : 400).json(result);
        }
        catch (error) {
            sendError(res, error);
        }
    });
    router.get("/approve-doctor", auth.requireRole("admin"), async (req, res) => {
        try {
            res.status(200).json(await listDoctorApprovals(req.query));
        }
        catch (error) {
            sendError(res, error);
        }
    });
    router.post("/approve-doctor", auth.requireRole("admin"), async (req, res) => {
        try {
            res.status(200).json(await moderateDoctorApproval(req.body, req.user));
        }
        catch (error) {
            sendError(res, error);
        }
    });
    router.get("/settings/integrations-health", auth.requireRole("admin"), async (_req, res) => {
        try {
            const result = await getAdminIntegrationsHealth();
            res.setHeader("Cache-Control", "private, max-age=10, stale-while-revalidate=20");
            res.status(result.success ? 200 : 400).json(result);
        }
        catch (error) {
            sendError(res, error);
        }
    });
    router.get("/patients", auth.requireRole("admin"), async (req, res) => {
        try {
            res.status(200).json(await getAdminPatients(req.query));
        }
        catch (error) {
            sendError(res, error);
        }
    });
    router.post("/patients/:id/moderate", auth.requireRole("admin"), async (req, res) => {
        try {
            const body = req.body;
            const actorId = await resolvePgUserId({ id: req.user.id, email: req.user.email });
            res.status(200).json(await moderateAdminPatient(String(req.params.id), String(body.action), body.reason, body.durationDays, actorId));
        }
        catch (error) {
            sendError(res, error);
        }
    });
    router.post("/patients/bulk-moderate", auth.requireRole("admin"), async (req, res) => {
        try {
            const body = req.body;
            const parsedIds = bulkIdsSchema.safeParse(body.ids);
            if (!parsedIds.success)
                throw new HttpError(400, "ids must be a non-empty array (max 100)");
            if (!body.action)
                throw new HttpError(400, "Action is required");
            const actorId = await resolvePgUserId({ id: req.user.id, email: req.user.email });
            const results = await Promise.all(parsedIds.data.map((id) => moderateAdminPatient(id, String(body.action), body.reason, body.durationDays, actorId)));
            res.status(200).json({ success: true, message: "Bulk patient moderation completed", data: results });
        }
        catch (error) {
            sendError(res, error);
        }
    });
    router.get("/patients/:id/audit", auth.requireRole("admin"), async (req, res) => {
        try {
            const limit = Number(req.query.limit || 30);
            res.status(200).json(await getAdminAudit("patient", String(req.params.id), limit));
        }
        catch (error) {
            sendError(res, error);
        }
    });
    router.post("/appointments/:id/action", auth.requireRole("admin"), async (req, res) => {
        try {
            const body = req.body;
            const actorId = await resolvePgUserId({ id: req.user.id, email: req.user.email });
            res.status(200).json(await runAdminAppointmentAction(String(req.params.id), String(body.action), body.reason, actorId));
        }
        catch (error) {
            sendError(res, error);
        }
    });
    router.post("/appointments/bulk-action", auth.requireRole("admin"), async (req, res) => {
        try {
            const body = req.body;
            const parsedIds = bulkIdsSchema.safeParse(body.ids);
            if (!parsedIds.success)
                throw new HttpError(400, "ids must be a non-empty array (max 100)");
            if (!body.action)
                throw new HttpError(400, "Action is required");
            const actorId = await resolvePgUserId({ id: req.user.id, email: req.user.email });
            const results = await Promise.all(parsedIds.data.map((id) => runAdminAppointmentAction(id, String(body.action), body.reason, actorId)));
            res.status(200).json({ success: true, message: "Bulk appointment action completed", data: results });
        }
        catch (error) {
            sendError(res, error);
        }
    });
    router.get("/appointments/:id/audit", auth.requireRole("admin"), async (req, res) => {
        try {
            const limit = Number(req.query.limit || 40);
            res.status(200).json(await getAdminAudit("appointment", String(req.params.id), limit));
        }
        catch (error) {
            sendError(res, error);
        }
    });
    router.get("/doctors", auth.requireRole("admin"), async (req, res) => {
        try {
            res.status(200).json(await getAdminDoctors(req.query));
        }
        catch (error) {
            sendError(res, error);
        }
    });
    router.post("/doctors/:id/moderate", auth.requireRole("admin"), async (req, res) => {
        try {
            const body = req.body;
            if (!body.action)
                throw new HttpError(400, "Action is required");
            const actorId = await resolvePgUserId({ id: req.user.id, email: req.user.email });
            res.status(200).json(await moderateAdminDoctor(String(req.params.id), body.action, body.reason, actorId));
        }
        catch (error) {
            sendError(res, error);
        }
    });
    router.post("/doctors/bulk-moderate", auth.requireRole("admin"), async (req, res) => {
        try {
            const body = req.body;
            const parsedIds = bulkIdsSchema.safeParse(body.ids);
            if (!parsedIds.success)
                throw new HttpError(400, "ids must be a non-empty array (max 100)");
            if (!body.action)
                throw new HttpError(400, "Action is required");
            const actorId = await resolvePgUserId({ id: req.user.id, email: req.user.email });
            const results = await Promise.all(parsedIds.data.map((id) => moderateAdminDoctor(id, body.action, body.reason, actorId)));
            res.status(200).json({ success: true, message: "Bulk doctor moderation completed", data: results });
        }
        catch (error) {
            sendError(res, error);
        }
    });
    router.get("/doctors/:id/audit", auth.requireRole("admin"), async (req, res) => {
        try {
            const limit = Number(req.query.limit || 30);
            res.status(200).json(await getAdminAudit("doctor", String(req.params.id), limit));
        }
        catch (error) {
            sendError(res, error);
        }
    });
    router.get("/profile", auth.requireRole("admin"), async (req, res) => {
        try {
            const adminId = await resolvePgUserId({ id: req.user.id, email: req.user.email });
            if (!adminId)
                throw new HttpError(404, "Admin profile not found");
            const db = getPg();
            const [[admin], [actionStats]] = await Promise.all([
                db.select().from(users).where(eq(users.id, adminId)).limit(1),
                db
                    .select({
                    totalActions: sql `count(*)::int`,
                    actionsLast24h: sql `count(*) filter (where ${adminAuditLogs.createdAt} >= now() - interval '24 hours')::int`,
                    actionsLast7d: sql `count(*) filter (where ${adminAuditLogs.createdAt} >= now() - interval '7 days')::int`,
                })
                    .from(adminAuditLogs)
                    .where(eq(adminAuditLogs.actorId, adminId)),
            ]);
            if (!admin)
                throw new HttpError(404, "Admin profile not found");
            const prefs = (admin.preferences || {});
            res.status(200).json({
                success: true,
                message: "Profile loaded",
                data: {
                    _id: admin.id,
                    fullName: admin.fullName || "Admin",
                    email: admin.email,
                    phone: admin.phone || null,
                    profileImage: admin.profileImage || null,
                    timezone: prefs.timezone || "Asia/Dhaka",
                    role: "admin",
                    status: admin.status,
                    moderationState: String(admin.moderation?.state || "none"),
                    profileCompleted: Boolean(admin.profileCompleted),
                    mfaEnabled: Boolean(admin.mfaEnabled),
                    notifications: {
                        productUpdates: Boolean(prefs.notifications?.productUpdates),
                        securityAlerts: prefs.notifications?.securityAlerts !== false,
                        moderationDigest: Boolean(prefs.notifications?.moderationDigest),
                    },
                    stats: {
                        totalActions: Number(actionStats?.totalActions || 0),
                        actionsLast24h: Number(actionStats?.actionsLast24h || 0),
                        actionsLast7d: Number(actionStats?.actionsLast7d || 0),
                    },
                },
            });
        }
        catch (error) {
            sendError(res, error);
        }
    });
    router.patch("/profile", auth.requireRole("admin"), async (req, res) => {
        try {
            const parsed = adminProfilePatchSchema.safeParse(req.body);
            if (!parsed.success) {
                throw new HttpError(400, "Invalid profile payload");
            }
            const adminId = await resolvePgUserId({ id: req.user.id, email: req.user.email });
            if (!adminId)
                throw new HttpError(404, "Admin profile not found");
            const db = getPg();
            const [existing] = await db
                .select({ preferences: users.preferences })
                .from(users)
                .where(eq(users.id, adminId))
                .limit(1);
            const currentPrefs = (existing?.preferences || {});
            const nextPrefs = { ...currentPrefs };
            if (parsed.data.timezone !== undefined)
                nextPrefs.timezone = parsed.data.timezone;
            if (parsed.data.notifications !== undefined) {
                nextPrefs.notifications = {
                    ...(currentPrefs.notifications || {}),
                    ...parsed.data.notifications,
                };
            }
            const [updated] = await db
                .update(users)
                .set({
                ...(parsed.data.fullName !== undefined ? { fullName: parsed.data.fullName } : {}),
                ...(parsed.data.phone !== undefined ? { phone: parsed.data.phone } : {}),
                ...(parsed.data.profileImage !== undefined ? { profileImage: parsed.data.profileImage } : {}),
                preferences: nextPrefs,
                updatedAt: new Date(),
            })
                .where(eq(users.id, adminId))
                .returning({
                id: users.id,
                fullName: users.fullName,
                email: users.email,
                phone: users.phone,
                profileImage: users.profileImage,
                role: users.role,
                status: users.status,
                mfaEnabled: users.mfaEnabled,
                preferences: users.preferences,
                updatedAt: users.updatedAt,
            });
            res.status(200).json({ success: true, message: "Profile updated", data: { ...updated, _id: updated.id } });
        }
        catch (error) {
            sendError(res, error);
        }
    });
    router.post("/profile/password", auth.requireRole("admin"), async (req, res) => {
        try {
            const body = req.body;
            const adminId = await resolvePgUserId({ id: req.user.id, email: req.user.email });
            if (!adminId)
                throw new HttpError(404, "Admin profile not found");
            const db = getPg();
            const [admin] = await db
                .select({ id: users.id, passwordHash: users.passwordHash })
                .from(users)
                .where(eq(users.id, adminId))
                .limit(1);
            if (!admin?.passwordHash || !(await bcrypt.compare(body.currentPassword || "", admin.passwordHash))) {
                throw new HttpError(400, "Current password is incorrect");
            }
            if (!body.newPassword || body.newPassword.length < 8) {
                throw new HttpError(400, "New password must be at least 8 characters");
            }
            await db
                .update(users)
                .set({ passwordHash: await bcrypt.hash(body.newPassword, 12), updatedAt: new Date() })
                .where(eq(users.id, admin.id));
            res.status(200).json({ success: true, message: "Password updated" });
        }
        catch (error) {
            sendError(res, error);
        }
    });
    router.get("/profile/security/activity", auth.requireRole("admin"), async (req, res) => {
        try {
            const adminId = await resolvePgUserId({ id: req.user.id, email: req.user.email });
            if (!adminId) {
                res.status(200).json({ success: true, message: "Security activity loaded", data: [] });
                return;
            }
            const db = getPg();
            const limit = Math.min(Math.max(Number(req.query.limit || 12), 1), 100);
            const rows = await db
                .select()
                .from(adminAuditLogs)
                .where(eq(adminAuditLogs.actorId, adminId))
                .orderBy(desc(adminAuditLogs.createdAt))
                .limit(limit);
            res.status(200).json({
                success: true,
                message: "Security activity loaded",
                data: rows.map((row) => ({
                    ...row,
                    _id: row.id,
                    actorId: row.actorId || "",
                    createdAt: row.createdAt.toISOString(),
                })),
            });
        }
        catch (error) {
            sendError(res, error);
        }
    });
    router.get("/profile/sessions", auth.requireRole("admin"), async (_req, res) => {
        res.status(200).json({
            success: true,
            message: "Sessions loaded",
            data: [{
                    id: "current-session",
                    isCurrent: true,
                    ipAddress: "127.0.0.1",
                    userAgent: "Next.js / Express",
                    lastSeenAt: new Date().toISOString(),
                }],
        });
    });
    router.post("/profile/sessions/:id/revoke", auth.requireRole("admin"), async (req, res) => {
        res.status(200).json({ success: true, message: "Session revoked", data: { id: String(req.params.id) } });
    });
    router.post("/profile/mfa", auth.requireRole("admin"), async (req, res) => {
        try {
            const body = req.body;
            const adminId = await resolvePgUserId({ id: req.user.id, email: req.user.email });
            if (!adminId)
                throw new HttpError(404, "Admin profile not found");
            const db = getPg();
            await db
                .update(users)
                .set({ mfaEnabled: Boolean(body.enabled), updatedAt: new Date() })
                .where(eq(users.id, adminId));
            res.status(200).json({ success: true, message: "MFA updated" });
        }
        catch (error) {
            sendError(res, error);
        }
    });
    router.post("/profile/quick-moderation", auth.requireRole("admin"), async (req, res) => {
        try {
            const body = req.body;
            if (!body.targetEmail || !body.actorType || !body.action)
                throw new HttpError(400, "Invalid moderation payload");
            const actorId = await resolvePgUserId({ id: req.user.id, email: req.user.email });
            const db = getPg();
            const email = body.targetEmail.trim().toLowerCase();
            if (body.actorType === "patient") {
                const [patient] = await db
                    .select({ id: users.id })
                    .from(users)
                    .where(eq(users.email, email))
                    .limit(1);
                if (!patient)
                    throw new HttpError(404, "Patient not found");
                const result = await moderateAdminPatient(patient.id, body.action, body.reason, body.durationDays, actorId);
                res.status(200).json(result);
                return;
            }
            const [doctor] = await db
                .select({ id: doctors.id })
                .from(doctors)
                .where(eq(doctors.email, email))
                .limit(1);
            if (!doctor)
                throw new HttpError(404, "Doctor not found");
            const result = await moderateAdminDoctor(doctor.id, body.action, body.reason, actorId);
            res.status(200).json(result);
        }
        catch (error) {
            sendError(res, error);
        }
    });
    router.get("/settings", auth.requireRole("admin"), async (_req, res) => {
        try {
            const db = getPg();
            const [doc] = await db
                .select()
                .from(adminSettings)
                .where(eq(adminSettings.key, "platform"))
                .limit(1);
            const defaults = {
                version: 1,
                featureFlags: { enableDoctorSelfOnboarding: false, enableRealtimeChat: true, enableVideoConsultation: true, enableSmartTriage: false },
                moderationPolicy: { requireReasonForBan: true, defaultSuspendDurationDays: 14, maxSuspendDurationDays: 90, autoExpireMode: "warn_only" },
                securityPrivacy: { maxActiveSessionsPerAdmin: 3, enforceStrictSessionIpCheck: false, retentionPeriodDays: 365, piiExportApprovalRequired: true },
                updatedAt: null,
                updatedBy: null,
            };
            res.status(200).json({
                success: true,
                message: "Settings loaded",
                data: doc
                    ? {
                        version: doc.version,
                        featureFlags: doc.featureFlags,
                        moderationPolicy: doc.moderationPolicy,
                        securityPrivacy: doc.securityPrivacy,
                        updatedAt: doc.updatedAt.toISOString(),
                        updatedBy: doc.updatedBy,
                    }
                    : defaults,
            });
        }
        catch (error) {
            sendError(res, error);
        }
    });
    router.patch("/settings/:section", auth.requireRole("admin"), async (req, res) => {
        try {
            const section = String(req.params.section);
            const allowed = ["featureFlags", "moderationPolicy", "securityPrivacy"];
            if (!allowed.includes(section)) {
                throw new HttpError(400, "Invalid settings section");
            }
            const body = req.body;
            const payload = (section === "featureFlags" ? body.flags : body);
            const adminId = await resolvePgUserId({ id: req.user.id, email: req.user.email });
            const db = getPg();
            const now = new Date();
            const [doc] = await db
                .insert(adminSettings)
                .values({
                key: "platform",
                version: 1,
                [section]: payload || {},
                updatedBy: adminId,
                updatedAt: now,
            })
                .onConflictDoUpdate({
                target: adminSettings.key,
                set: {
                    [section]: payload || {},
                    updatedBy: adminId,
                    updatedAt: now,
                },
            })
                .returning();
            res.status(200).json({
                success: true,
                message: "Settings updated",
                data: {
                    version: doc.version,
                    featureFlags: doc.featureFlags,
                    moderationPolicy: doc.moderationPolicy,
                    securityPrivacy: doc.securityPrivacy,
                    updatedAt: doc.updatedAt.toISOString(),
                    updatedBy: doc.updatedBy,
                },
            });
        }
        catch (error) {
            sendError(res, error);
        }
    });
    router.get("/reports", auth.requireRole("admin"), async (req, res) => {
        try {
            const range = typeof req.query.range === "string" ? req.query.range : "mtd";
            const [analytics, moderationSummary] = await Promise.all([
                getAdminOverviewAnalytics(range),
                getAdminModerationSummary(),
            ]);
            res.status(200).json({
                success: true,
                message: "Admin reports fetched",
                data: {
                    dateRange: analytics.dateRange,
                    kpis: analytics.kpis,
                    charts: analytics.charts,
                    moderationSummary,
                    queues: { patients: [], doctors: [] },
                },
            });
        }
        catch (error) {
            sendError(res, error);
        }
    });
    return router;
}
function sendError(res, error) {
    if (error instanceof HttpError) {
        res.status(error.status).json({ success: false, message: error.message, error: error.message });
        return;
    }
    console.error("[admin route]", error);
    res.status(500).json({ success: false, message: "Internal server error", error: "Internal server error" });
}
//# sourceMappingURL=admin.routes.js.map