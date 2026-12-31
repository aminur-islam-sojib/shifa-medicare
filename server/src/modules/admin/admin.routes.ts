import { Router, type Response } from "express";
import { z } from "zod";
import type { createAuthMiddleware } from "../../middleware/auth.js";
import { HttpError } from "../../middleware/error-handler.js";
import bcrypt from "bcryptjs";
import { ObjectId } from "mongodb";
import { collections, dbConnect } from "../../db/mongo.js";
import {
  getAdminAppointments,
  getAdminAudit,
  getAdminDoctors,
  getAdminPatients,
  getAdminIntegrationsHealth,
  getAdminOverviewAnalytics,
  listDoctorApprovals,
  moderateDoctorApproval,
  moderateAdminDoctor,
  moderateAdminPatient,
  runAdminAppointmentAction,
} from "./admin.service.js";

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

export function createAdminRouter(
  auth: ReturnType<typeof createAuthMiddleware>,
) {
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
    } catch (error) {
      sendError(res, error);
    }
  });

  router.get("/appointments", auth.requireRole("admin"), async (req, res) => {
    try {
      const result = await getAdminAppointments(
        req.query as Record<string, unknown>,
      );
      res.setHeader("Cache-Control", "private, max-age=10, stale-while-revalidate=30");
      res.status(result.success ? 200 : 400).json(result);
    } catch (error) {
      sendError(res, error);
    }
  });

  router.get("/approve-doctor", auth.requireRole("admin"), async (req, res) => {
    try {
      res.status(200).json(
        await listDoctorApprovals(req.query as Record<string, unknown>),
      );
    } catch (error) {
      sendError(res, error);
    }
  });

  router.post("/approve-doctor", auth.requireRole("admin"), async (req, res) => {
    try {
      res.status(200).json(
        await moderateDoctorApproval(req.body, req.user!),
      );
    } catch (error) {
      sendError(res, error);
    }
  });

  router.get("/settings/integrations-health", auth.requireRole("admin"), async (req, res) => {
    try {
      const result = await getAdminIntegrationsHealth();
      res.setHeader("Cache-Control", "private, max-age=10, stale-while-revalidate=20");
      res.status(result.success ? 200 : 400).json(result);
    } catch (error) {
      sendError(res, error);
    }
  });

  router.get("/patients", auth.requireRole("admin"), async (req, res) => {
    try {
      res.status(200).json(await getAdminPatients(req.query as Record<string, unknown>));
    } catch (error) { sendError(res, error); }
  });

  router.post("/patients/:id/moderate", auth.requireRole("admin"), async (req, res) => {
    try {
      const body = req.body as { action?: string; reason?: string; durationDays?: number };
      res.status(200).json(await moderateAdminPatient(
        String(req.params.id),
        String(body.action),
        body.reason,
        body.durationDays,
      ));
    } catch (error) { sendError(res, error); }
  });

  router.post("/patients/bulk-moderate", auth.requireRole("admin"), async (req, res) => {
    try {
      const body = req.body as { ids?: unknown; action?: string; reason?: string; durationDays?: number };
      const parsedIds = bulkIdsSchema.safeParse(body.ids);
      if (!parsedIds.success) throw new HttpError(400, "ids must be a non-empty array (max 100)");
      if (!body.action) throw new HttpError(400, "Action is required");
      const results = await Promise.all(
        parsedIds.data.map((id) =>
          moderateAdminPatient(id, String(body.action), body.reason, body.durationDays),
        ),
      );
      res.status(200).json({ success: true, message: "Bulk patient moderation completed", data: results });
    } catch (error) { sendError(res, error); }
  });

  router.get("/patients/:id/audit", auth.requireRole("admin"), async (req, res) => {
    try {
      const limit = Number(req.query.limit || 30);
      res.status(200).json(await getAdminAudit("patient", String(req.params.id), limit));
    } catch (error) { sendError(res, error); }
  });

  router.post("/appointments/:id/action", auth.requireRole("admin"), async (req, res) => {
    try {
      const body = req.body as { action?: string; reason?: string };
      res.status(200).json(await runAdminAppointmentAction(
        String(req.params.id),
        String(body.action),
        body.reason,
      ));
    } catch (error) { sendError(res, error); }
  });

  router.post("/appointments/bulk-action", auth.requireRole("admin"), async (req, res) => {
    try {
      const body = req.body as { ids?: unknown; action?: string; reason?: string };
      const parsedIds = bulkIdsSchema.safeParse(body.ids);
      if (!parsedIds.success) throw new HttpError(400, "ids must be a non-empty array (max 100)");
      if (!body.action) throw new HttpError(400, "Action is required");
      const results = await Promise.all(
        parsedIds.data.map((id) =>
          runAdminAppointmentAction(id, String(body.action), body.reason),
        ),
      );
      res.status(200).json({ success: true, message: "Bulk appointment action completed", data: results });
    } catch (error) { sendError(res, error); }
  });

  router.get("/appointments/:id/audit", auth.requireRole("admin"), async (req, res) => {
    try {
      const limit = Number(req.query.limit || 40);
      res.status(200).json(await getAdminAudit("appointment", String(req.params.id), limit));
    } catch (error) { sendError(res, error); }
  });

  router.get("/doctors", auth.requireRole("admin"), async (req, res) => {
    try {
      res.status(200).json(await getAdminDoctors(req.query as Record<string, unknown>));
    } catch (error) { sendError(res, error); }
  });

  router.post("/doctors/:id/moderate", auth.requireRole("admin"), async (req, res) => {
    try {
      const body = req.body as { action?: "approve" | "reject" | "suspend" | "ban" | "reactivate"; reason?: string };
      if (!body.action) throw new HttpError(400, "Action is required");
      res.status(200).json(await moderateAdminDoctor(
        String(req.params.id),
        body.action,
        body.reason,
      ));
    } catch (error) { sendError(res, error); }
  });

  router.post("/doctors/bulk-moderate", auth.requireRole("admin"), async (req, res) => {
    try {
      const body = req.body as { ids?: unknown; action?: "approve" | "reject" | "suspend" | "ban" | "reactivate"; reason?: string };
      const parsedIds = bulkIdsSchema.safeParse(body.ids);
      if (!parsedIds.success) throw new HttpError(400, "ids must be a non-empty array (max 100)");
      if (!body.action) throw new HttpError(400, "Action is required");
      const results = await Promise.all(
        parsedIds.data.map((id) => moderateAdminDoctor(id, body.action!, body.reason)),
      );
      res.status(200).json({ success: true, message: "Bulk doctor moderation completed", data: results });
    } catch (error) { sendError(res, error); }
  });

  router.get("/doctors/:id/audit", auth.requireRole("admin"), async (req, res) => {
    try {
      const limit = Number(req.query.limit || 30);
      res.status(200).json(await getAdminAudit("doctor", String(req.params.id), limit));
    } catch (error) { sendError(res, error); }
  });

  router.get("/profile", auth.requireRole("admin"), async (req, res) => {
    try {
      const users = await dbConnect(collections.USERS);
      const admin = await users.findOne({ _id: new ObjectId(req.user!.id) });
      if (!admin) throw new HttpError(404, "Admin profile not found");
      res.status(200).json({
        success: true,
        message: "Profile loaded",
        data: {
          _id: String(admin._id),
          fullName: admin.fullName || "Admin",
          email: admin.email || "",
          phone: admin.phone || null,
          profileImage: admin.profileImage || null,
          timezone: admin.preferences?.timezone || "Asia/Dhaka",
          role: "admin",
          status: admin.status || "active",
          moderationState: admin.moderation?.state || "none",
          profileCompleted: Boolean(admin.profileCompleted),
          mfaEnabled: Boolean(admin.security?.mfaEnabled),
          notifications: {
            productUpdates: Boolean(admin.preferences?.notifications?.productUpdates),
            securityAlerts: admin.preferences?.notifications?.securityAlerts !== false,
            moderationDigest: Boolean(admin.preferences?.notifications?.moderationDigest),
          },
          stats: { totalActions: 0, actionsLast24h: 0, actionsLast7d: 0 },
        },
      });
    } catch (error) { sendError(res, error); }
  });

  router.patch("/profile", auth.requireRole("admin"), async (req, res) => {
    try {
      const parsed = adminProfilePatchSchema.safeParse(req.body);
      if (!parsed.success) {
        throw new HttpError(400, "Invalid profile payload");
      }
      const updates: Record<string, unknown> = { updatedAt: new Date() };
      if (parsed.data.fullName !== undefined) updates.fullName = parsed.data.fullName;
      if (parsed.data.phone !== undefined) updates.phone = parsed.data.phone;
      if (parsed.data.profileImage !== undefined) updates.profileImage = parsed.data.profileImage;
      if (parsed.data.timezone !== undefined) updates["preferences.timezone"] = parsed.data.timezone;
      if (parsed.data.notifications !== undefined) {
        updates["preferences.notifications"] = parsed.data.notifications;
      }
      const users = await dbConnect(collections.USERS);
      await users.updateOne(
        { _id: new ObjectId(req.user!.id) },
        { $set: updates },
      );
      const updated = await users.findOne(
        { _id: new ObjectId(req.user!.id) },
        { projection: { password: 0, resetPasswordToken: 0, resetPasswordExpires: 0 } },
      );
      res.status(200).json({ success: true, message: "Profile updated", data: updated });
    } catch (error) { sendError(res, error); }
  });

  router.post("/profile/password", auth.requireRole("admin"), async (req, res) => {
    try {
      const body = req.body as { currentPassword?: string; newPassword?: string };
      const users = await dbConnect(collections.USERS);
      const admin = await users.findOne({ _id: new ObjectId(req.user!.id) });
      if (!admin?.password || !(await bcrypt.compare(body.currentPassword || "", admin.password))) {
        throw new HttpError(400, "Current password is incorrect");
      }
      if (!body.newPassword || body.newPassword.length < 8) {
        throw new HttpError(400, "New password must be at least 8 characters");
      }
      await users.updateOne({ _id: admin._id }, { $set: { password: await bcrypt.hash(body.newPassword, 10), updatedAt: new Date() } });
      res.status(200).json({ success: true, message: "Password updated" });
    } catch (error) { sendError(res, error); }
  });

  router.get("/profile/security/activity", auth.requireRole("admin"), async (req, res) => {
    const audit = await dbConnect(collections.ADMIN_AUDIT_LOGS);
    const rows = await audit.find({ actorId: req.user!.id }).sort({ createdAt: -1 }).limit(Number(req.query.limit || 12)).toArray();
    res.status(200).json({ success: true, message: "Security activity loaded", data: rows.map((row) => ({ ...row, _id: String(row._id), actorId: String(row.actorId || ""), createdAt: row.createdAt })) });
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
      const body = req.body as { enabled?: boolean };
      const users = await dbConnect(collections.USERS);
      await users.updateOne(
        { _id: new ObjectId(req.user!.id) },
        { $set: { "security.mfaEnabled": Boolean(body.enabled), updatedAt: new Date() } },
      );
      res.status(200).json({ success: true, message: "MFA updated" });
    } catch (error) { sendError(res, error); }
  });

  router.post("/profile/quick-moderation", auth.requireRole("admin"), async (req, res) => {
    try {
      const body = req.body as { actorType?: "patient" | "doctor"; targetEmail?: string; action?: "suspend" | "ban" | "reactivate"; reason?: string; durationDays?: number };
      if (!body.targetEmail || !body.actorType || !body.action) throw new HttpError(400, "Invalid moderation payload");
      if (body.actorType === "patient") {
        const users = await dbConnect(collections.USERS);
        const patient = await users.findOne({ email: body.targetEmail.trim().toLowerCase(), role: "patient" });
        if (!patient) throw new HttpError(404, "Patient not found");
        const result = await moderateAdminPatient(String(patient._id), body.action, body.reason, body.durationDays);
        res.status(200).json(result);
        return;
      }
      const doctors = await dbConnect(collections.DOCTORS);
      const doctor = await doctors.findOne({ email: body.targetEmail.trim().toLowerCase() });
      if (!doctor) throw new HttpError(404, "Doctor not found");
      const action = body.action === "reactivate" ? "reactivate" : body.action;
      const result = await moderateAdminDoctor(String(doctor._id), action, body.reason);
      res.status(200).json(result);
    } catch (error) { sendError(res, error); }
  });

  router.get("/settings", auth.requireRole("admin"), async (req, res) => {
    try {
      const settings = await dbConnect(collections.ADMIN_SETTINGS);
      const doc = await settings.findOne({ key: "platform" });
      const defaults = {
        version: 1,
        featureFlags: { enableDoctorSelfOnboarding: false, enableRealtimeChat: true, enableVideoConsultation: true, enableSmartTriage: false },
        moderationPolicy: { requireReasonForBan: true, defaultSuspendDurationDays: 14, maxSuspendDurationDays: 90, autoExpireMode: "warn_only" },
        securityPrivacy: { maxActiveSessionsPerAdmin: 3, enforceStrictSessionIpCheck: false, retentionPeriodDays: 365, piiExportApprovalRequired: true },
        updatedAt: null,
        updatedBy: null,
      };
      res.status(200).json({ success: true, message: "Settings loaded", data: doc ? { version: doc.version, featureFlags: doc.featureFlags, moderationPolicy: doc.moderationPolicy, securityPrivacy: doc.securityPrivacy, updatedAt: doc.updatedAt || null, updatedBy: doc.updatedBy || null } : defaults });
    } catch (error) { sendError(res, error); }
  });

  router.patch("/settings/:section", auth.requireRole("admin"), async (req, res) => {
    try {
      const section = String(req.params.section);
      const allowed = ["featureFlags", "moderationPolicy", "securityPrivacy"];
      if (!allowed.includes(section)) throw new HttpError(400, "Invalid settings section");
      const body = req.body as Record<string, unknown>;
      const payload = section === "featureFlags" ? body.flags : body;
      const settings = await dbConnect(collections.ADMIN_SETTINGS);
      await settings.updateOne(
        { key: "platform" },
        { $set: { [section]: payload, version: 1, updatedAt: new Date(), updatedBy: new ObjectId(req.user!.id) }, $setOnInsert: { key: "platform" } },
        { upsert: true },
      );
      const doc = await settings.findOne({ key: "platform" });
      res.status(200).json({ success: true, message: "Settings updated", data: { version: doc?.version || 1, featureFlags: doc?.featureFlags, moderationPolicy: doc?.moderationPolicy, securityPrivacy: doc?.securityPrivacy, updatedAt: doc?.updatedAt || null, updatedBy: doc?.updatedBy || null } });
    } catch (error) { sendError(res, error); }
  });

  router.get("/reports", auth.requireRole("admin"), async (req, res) => {
    try {
      const range = typeof req.query.range === "string" ? req.query.range : "mtd";
      const analytics = await getAdminOverviewAnalytics(range);
      res.status(200).json({ success: true, message: "Admin reports fetched", data: { dateRange: analytics.dateRange, kpis: analytics.kpis, charts: analytics.charts, moderationSummary: { patientsSuspended: 0, patientsBanned: 0, doctorsSuspended: 0, doctorsBanned: 0, doctorsPendingApproval: 0 }, queues: { patients: [], doctors: [] } } });
    } catch (error) { sendError(res, error); }
  });

  return router;
}

function sendError(res: Response, error: unknown) {
  if (error instanceof HttpError) {
    res.status(error.status).json({ success: false, message: error.message, error: error.message });
    return;
  }
  console.error("[admin route]", error);
  res.status(500).json({ success: false, message: "Internal server error", error: "Internal server error" });
}
