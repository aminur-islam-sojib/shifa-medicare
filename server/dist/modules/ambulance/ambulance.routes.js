import { Router } from "express";
import { ZodError } from "zod";
import { HttpError } from "../../middleware/error-handler.js";
import { acceptBooking, applyProvider, cancelBooking, createBooking, getBooking, getProviderProfile, getTracking, listAdminProviders, listBookings, moderateProvider, rejectBooking, searchAmbulances, updateAvailability, updateLocation, updateProviderProfile, updateStatus, } from "./ambulance.service.js";
function sendError(res, error) {
    if (error instanceof ZodError) {
        res.status(400).json({
            success: false,
            error: "Validation failed",
            validationErrors: error.issues.map((issue) => ({
                field: issue.path.join("."),
                message: issue.message,
            })),
        });
        return;
    }
    if (error instanceof HttpError) {
        res.status(error.status).json({ success: false, error: error.message });
        return;
    }
    throw error;
}
export function createAmbulanceRouter(auth) {
    const router = Router();
    router.get("/search", async (req, res) => {
        try {
            res.status(200).json({
                success: true,
                data: await searchAmbulances(req.query),
                message: "Ambulances found",
            });
        }
        catch (error) {
            try {
                sendError(res, error);
            }
            catch {
                res.status(500).json({ success: false, error: "Internal server error" });
            }
        }
    });
    router.post("/providers/apply", auth.requireRole("patient"), async (req, res) => {
        try {
            res.status(201).json({
                success: true,
                data: await applyProvider(req.user.id, req.body),
                message: "Ambulance provider application submitted",
            });
        }
        catch (error) {
            try {
                sendError(res, error);
            }
            catch {
                res.status(500).json({ success: false, error: "Internal server error" });
            }
        }
    });
    router.get("/providers/me", auth.requireRole(["ambulance_provider", "patient"]), async (req, res) => {
        try {
            res.status(200).json({ success: true, data: await getProviderProfile(req.user.id) });
        }
        catch (error) {
            try {
                sendError(res, error);
            }
            catch {
                res.status(500).json({ success: false, error: "Internal server error" });
            }
        }
    });
    router.patch("/providers/me", auth.requireRole(["ambulance_provider", "patient"]), async (req, res) => {
        try {
            res.status(200).json({
                success: true,
                data: await updateProviderProfile(req.user.id, req.body),
                message: "Ambulance provider profile updated",
            });
        }
        catch (error) {
            try {
                sendError(res, error);
            }
            catch {
                res.status(500).json({ success: false, error: "Internal server error" });
            }
        }
    });
    router.patch("/providers/me/availability", auth.requireRole(["ambulance_provider", "patient"]), async (req, res) => {
        try {
            res.status(200).json({ success: true, data: await updateAvailability(req.user.id, req.body) });
        }
        catch (error) {
            try {
                sendError(res, error);
            }
            catch {
                res.status(500).json({ success: false, error: "Internal server error" });
            }
        }
    });
    router.post("/providers/me/location", auth.requireRole(["ambulance_provider", "patient"]), async (req, res) => {
        try {
            res.status(200).json({ success: true, data: await updateLocation(req.user.id, req.body) });
        }
        catch (error) {
            try {
                sendError(res, error);
            }
            catch {
                res.status(500).json({ success: false, error: "Internal server error" });
            }
        }
    });
    router.get("/bookings", auth.requireRole(["patient", "ambulance_provider", "admin"]), async (req, res) => {
        try {
            res.status(200).json({ success: true, data: await listBookings(req.user) });
        }
        catch (error) {
            try {
                sendError(res, error);
            }
            catch {
                res.status(500).json({ success: false, error: "Internal server error" });
            }
        }
    });
    router.post("/bookings", auth.requireRole("patient"), async (req, res) => {
        try {
            res.status(201).json({
                success: true,
                data: await createBooking(req.user, req.body),
                message: "Ambulance booking created",
            });
        }
        catch (error) {
            try {
                sendError(res, error);
            }
            catch {
                res.status(500).json({ success: false, error: "Internal server error" });
            }
        }
    });
    router.get("/bookings/:id", auth.requireRole(["patient", "ambulance_provider", "admin"]), async (req, res) => {
        try {
            res.status(200).json({ success: true, data: await getBooking(req.user, String(req.params.id)) });
        }
        catch (error) {
            try {
                sendError(res, error);
            }
            catch {
                res.status(500).json({ success: false, error: "Internal server error" });
            }
        }
    });
    router.get("/bookings/:id/tracking", auth.requireRole(["patient", "ambulance_provider", "admin"]), async (req, res) => {
        try {
            res.status(200).json({ success: true, data: await getTracking(req.user, String(req.params.id)) });
        }
        catch (error) {
            try {
                sendError(res, error);
            }
            catch {
                res.status(500).json({ success: false, error: "Internal server error" });
            }
        }
    });
    router.post("/bookings/:id/accept", auth.requireRole("ambulance_provider"), async (req, res) => {
        try {
            res.status(200).json({ success: true, data: await acceptBooking(req.user, String(req.params.id), req.body) });
        }
        catch (error) {
            try {
                sendError(res, error);
            }
            catch {
                res.status(500).json({ success: false, error: "Internal server error" });
            }
        }
    });
    router.post("/bookings/:id/reject", auth.requireRole("ambulance_provider"), async (req, res) => {
        try {
            res.status(200).json({ success: true, data: await rejectBooking(req.user, String(req.params.id), req.body) });
        }
        catch (error) {
            try {
                sendError(res, error);
            }
            catch {
                res.status(500).json({ success: false, error: "Internal server error" });
            }
        }
    });
    router.post("/bookings/:id/cancel", auth.requireRole(["patient", "admin"]), async (req, res) => {
        try {
            res.status(200).json({ success: true, data: await cancelBooking(req.user, String(req.params.id), req.body) });
        }
        catch (error) {
            try {
                sendError(res, error);
            }
            catch {
                res.status(500).json({ success: false, error: "Internal server error" });
            }
        }
    });
    router.post("/bookings/:id/status", auth.requireRole(["ambulance_provider", "admin"]), async (req, res) => {
        try {
            res.status(200).json({ success: true, data: await updateStatus(req.user, String(req.params.id), req.body) });
        }
        catch (error) {
            try {
                sendError(res, error);
            }
            catch {
                res.status(500).json({ success: false, error: "Internal server error" });
            }
        }
    });
    return router;
}
export function createAdminAmbulanceRouter(auth) {
    const router = Router();
    router.get("/providers", auth.requireRole("admin"), async (req, res) => {
        try {
            const status = typeof req.query.status === "string" ? req.query.status : undefined;
            res.status(200).json({ success: true, data: await listAdminProviders(status) });
        }
        catch (error) {
            try {
                sendError(res, error);
            }
            catch {
                res.status(500).json({ success: false, error: "Internal server error" });
            }
        }
    });
    router.post("/providers/:id/moderate", auth.requireRole("admin"), async (req, res) => {
        try {
            res.status(200).json({
                success: true,
                data: await moderateProvider(String(req.params.id), req.user.id, req.body),
                message: "Ambulance provider moderated",
            });
        }
        catch (error) {
            try {
                sendError(res, error);
            }
            catch {
                res.status(500).json({ success: false, error: "Internal server error" });
            }
        }
    });
    return router;
}
//# sourceMappingURL=ambulance.routes.js.map