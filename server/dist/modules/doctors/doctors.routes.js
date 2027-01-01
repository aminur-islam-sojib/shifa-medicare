import { Router } from "express";
import { ZodError } from "zod";
import { HttpError } from "../../middleware/error-handler.js";
import { checkAvailabilityConflicts, getDoctorAvailabilityByDoctorId, getDoctorById, getDoctors, submitBecomeDoctorApplication, updateDoctorAvailability, } from "./doctors.service.js";
export function createDoctorsRouter(auth) {
    const router = Router();
    router.get("/", async (req, res) => {
        try {
            const page = Number(req.query.page ?? "1");
            const limit = Number(req.query.limit ?? "20");
            const specialization = typeof req.query.specialization === "string"
                ? req.query.specialization
                : undefined;
            const isVerifiedParam = req.query.isVerified;
            const isVerified = isVerifiedParam === undefined
                ? undefined
                : String(isVerifiedParam) === "true";
            const result = await getDoctors({
                page: Number.isFinite(page) && page > 0 ? page : 1,
                limit: Number.isFinite(limit) && limit > 0 ? limit : 20,
                specialization,
                isVerified,
            });
            res.status(200).json(result);
        }
        catch (error) {
            console.error("GET /api/doctors failed:", error);
            res.status(500).json({ error: "Failed to fetch doctors" });
        }
    });
    router.get("/:doctorId/availability", auth.requireAuth, async (req, res) => {
        const data = await getDoctorAvailabilityByDoctorId(String(req.params.doctorId));
        res.status(200).json({ data });
    });
    router.put("/availability", async (req, res) => {
        const user = await auth.resolveUser(req);
        if (!user || user.role !== "doctor") {
            res.status(401).json({ error: "Unauthorized" });
            return;
        }
        try {
            const result = await updateDoctorAvailability(user, req.body || {});
            res.status(200).json(result);
        }
        catch (error) {
            if (error instanceof HttpError) {
                res.status(error.status).json({ error: error.message });
                return;
            }
            console.error("Failed to update availability:", error);
            res.status(500).json({ error: "Failed to update schedule" });
        }
    });
    router.post("/availability/check", async (req, res) => {
        const result = await checkAvailabilityConflicts(req.body || {});
        res.status(200).json(result);
    });
    router.post("/become-doctor", async (req, res) => {
        const user = await auth.resolveUser(req);
        if (!user?.email) {
            res.status(401).json({ success: false, message: "Unauthorized" });
            return;
        }
        try {
            const result = await submitBecomeDoctorApplication(user, req.body);
            res.status(201).json(result);
        }
        catch (error) {
            if (error instanceof ZodError) {
                res.status(400).json({
                    success: false,
                    message: "Validation error",
                    errors: error.issues,
                });
                return;
            }
            if (error instanceof HttpError) {
                res.status(error.status).json({
                    success: false,
                    message: error.message,
                });
                return;
            }
            console.error("Error in become-doctor:", error);
            res.status(500).json({
                success: false,
                message: "Failed to submit application",
            });
        }
    });
    router.get("/:id", async (req, res) => {
        try {
            const doctor = await getDoctorById(String(req.params.id));
            res.status(200).json(doctor);
        }
        catch (error) {
            if (error instanceof HttpError) {
                res.status(error.status).json({ error: error.message });
                return;
            }
            console.error("GET /api/doctors/:id failed:", error);
            res.status(500).json({ error: "Failed to fetch doctor" });
        }
    });
    return router;
}
//# sourceMappingURL=doctors.routes.js.map