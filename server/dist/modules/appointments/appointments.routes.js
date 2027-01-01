import { Router } from "express";
import { ZodError } from "zod";
import { HttpError } from "../../middleware/error-handler.js";
import { completeAppointment, createAppointment, expirePatientAppointments, getDoctorAppointmentDetail, getDoctorAppointments, getDoctorPatientHistory, getDoctorPatients, getPatientAppointmentCounts, getPatientAppointmentDetail, getPatientAppointments, patchAppointmentStatus, saveDoctorFollowUp, } from "./appointments.service.js";
import { appointmentStatusSchema, completeAppointmentSchema, createAppointmentSchema, followUpSchema, } from "./appointments.validation.js";
function handleError(res, error) {
    if (error instanceof ZodError) {
        res.status(400).json({ error: "Validation failed", details: error.issues });
        return;
    }
    if (error instanceof HttpError) {
        res.status(error.status).json({
            error: error.message,
            ...(error.details ? { details: error.details } : {}),
        });
        return;
    }
    throw error;
}
export function createAppointmentsRouter(auth) {
    const router = Router();
    router.post("/", auth.requireAuth, async (req, res) => {
        try {
            const parsed = createAppointmentSchema.parse(req.body);
            const result = await createAppointment(req.user, parsed);
            res.status(200).json(result);
        }
        catch (error) {
            try {
                handleError(res, error);
            }
            catch (thrown) {
                console.error("POST /api/appointments failed:", thrown);
                res.status(500).json({ error: "Internal server error" });
            }
        }
    });
    router.patch("/:id/status", auth.requireAuth, async (req, res) => {
        try {
            const parsed = appointmentStatusSchema.parse(req.body);
            const result = await patchAppointmentStatus(req.user, String(req.params.id), parsed.newStatus);
            res.status(200).json(result);
        }
        catch (error) {
            try {
                handleError(res, error);
            }
            catch (thrown) {
                console.error("PATCH appointment status failed:", thrown);
                res.status(500).json({ error: "Internal server error" });
            }
        }
    });
    router.post("/:id/complete", auth.requireRole("doctor"), async (req, res) => {
        try {
            const parsed = completeAppointmentSchema.parse(req.body);
            const result = await completeAppointment(req.user, String(req.params.id), parsed);
            res.status(200).json(result);
        }
        catch (error) {
            try {
                handleError(res, error);
            }
            catch (thrown) {
                console.error("POST appointment complete failed:", thrown);
                res.status(500).json({ error: "Internal server error" });
            }
        }
    });
    router.post("/:id/follow-up", auth.requireRole("doctor"), async (req, res) => {
        try {
            const parsed = followUpSchema.parse(req.body);
            const result = await saveDoctorFollowUp(req.user, String(req.params.id), parsed);
            res.status(200).json({
                success: true,
                data: result,
                message: "Follow-up instructions saved successfully",
            });
        }
        catch (error) {
            try {
                handleError(res, error);
            }
            catch (thrown) {
                console.error("POST appointment follow-up failed:", thrown);
                res.status(500).json({ error: "Internal server error" });
            }
        }
    });
    router.get("/doctor/patients", auth.requireRole("doctor"), async (req, res) => {
        try {
            res.status(200).json(await getDoctorPatients(req.user));
        }
        catch (error) {
            try {
                handleError(res, error);
            }
            catch (thrown) {
                console.error("GET doctor patients failed:", thrown);
                res.status(500).json({ error: "Internal server error" });
            }
        }
    });
    router.get("/doctor/patient/:patientId/history", auth.requireRole("doctor"), async (req, res) => {
        try {
            const data = await getDoctorPatientHistory(req.user, String(req.params.patientId));
            res.status(200).json({
                success: true,
                data,
                message: "Patient consultation history fetched successfully",
            });
        }
        catch (error) {
            try {
                handleError(res, error);
            }
            catch (thrown) {
                res.status(500).json({ error: "Internal server error" });
            }
        }
    });
    router.get("/doctor/:id", auth.requireRole("doctor"), async (req, res) => {
        try {
            const data = await getDoctorAppointmentDetail(req.user, String(req.params.id));
            res.status(200).json({
                success: true,
                data,
                message: "Doctor appointment detail fetched successfully",
            });
        }
        catch (error) {
            try {
                handleError(res, error);
            }
            catch (thrown) {
                res.status(500).json({ error: "Internal server error" });
            }
        }
    });
    router.get("/doctor", auth.requireRole("doctor"), async (req, res) => {
        try {
            const data = await getDoctorAppointments(req.user);
            res.status(200).json({
                success: true,
                data,
                message: "Doctor appointments fetched successfully",
            });
        }
        catch (error) {
            try {
                handleError(res, error);
            }
            catch (thrown) {
                res.status(500).json({ error: "Internal server error" });
            }
        }
    });
    router.post("/patient/expire", auth.requireAuth, async (req, res) => {
        try {
            res.status(200).json(await expirePatientAppointments(req.user.id));
        }
        catch (error) {
            try {
                handleError(res, error);
            }
            catch {
                res.status(500).json({ error: "Internal server error" });
            }
        }
    });
    router.get("/patient/counts", auth.requireAuth, async (req, res) => {
        try {
            res.status(200).json(await getPatientAppointmentCounts(req.user.id));
        }
        catch (error) {
            try {
                handleError(res, error);
            }
            catch {
                res.status(500).json({ error: "Internal server error" });
            }
        }
    });
    router.get("/patient/:id", auth.requireAuth, async (req, res) => {
        try {
            const data = await getPatientAppointmentDetail(req.user.id, String(req.params.id));
            res.status(200).json(data);
        }
        catch (error) {
            try {
                handleError(res, error);
            }
            catch {
                res.status(500).json({ error: "Internal server error" });
            }
        }
    });
    router.get("/patient", auth.requireAuth, async (req, res) => {
        try {
            const tab = typeof req.query.tab === "string" ? req.query.tab : undefined;
            const limit = typeof req.query.limit === "string" &&
                Number.isFinite(Number(req.query.limit))
                ? Number(req.query.limit)
                : undefined;
            res.status(200).json(await getPatientAppointments(req.user.id, tab, limit));
        }
        catch (error) {
            try {
                handleError(res, error);
            }
            catch {
                res.status(500).json({ error: "Internal server error" });
            }
        }
    });
    return router;
}
//# sourceMappingURL=appointments.routes.js.map