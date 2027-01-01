import { Router } from "express";
import { apiResponse } from "../../lib/api-response.js";
import { HttpError } from "../../middleware/error-handler.js";
import { getLoggedInUserProfile, getPatientProfile, updateLoggedInUserProfile, updatePatientProfile, } from "./user.service.js";
import { mapZodErrors, patientProfilePatchSchema } from "./user.validation.js";
export function createUsersProfileRouter(auth) {
    const router = Router();
    router.get("/", auth.requireRole("patient"), async (req, res) => {
        try {
            const profile = await getPatientProfile(req.user.id);
            apiResponse.success(res, profile);
        }
        catch (error) {
            if (error instanceof HttpError) {
                apiResponse.error(res, error.message, error.status);
                return;
            }
            throw error;
        }
    });
    router.patch("/", auth.requireRole("patient"), async (req, res) => {
        if (!req.body || Object.keys(req.body).length === 0) {
            apiResponse.validationError(res, "Validation failed", [
                { field: "body", message: "Request body is required" },
            ]);
            return;
        }
        const parsed = patientProfilePatchSchema.safeParse(req.body);
        if (!parsed.success) {
            apiResponse.validationError(res, "Validation failed", mapZodErrors(parsed.error));
            return;
        }
        try {
            const profile = await updatePatientProfile(req.user.id, parsed.data);
            apiResponse.success(res, profile, "Profile updated successfully");
        }
        catch (error) {
            if (error instanceof HttpError) {
                apiResponse.error(res, error.message, error.status);
                return;
            }
            throw error;
        }
    });
    return router;
}
export function createProfileRouter(auth) {
    const router = Router();
    router.get("/", async (req, res) => {
        const user = await auth.resolveUser(req);
        if (!user?.email) {
            res.status(401).json({ error: "Unauthorized" });
            return;
        }
        try {
            const profile = await getLoggedInUserProfile(user.email);
            if (!profile) {
                res.status(404).json({ error: "User not found" });
                return;
            }
            res.status(200).json(profile);
        }
        catch (err) {
            console.error("GET /api/profile error:", err);
            res.status(500).json({ error: "Server error" });
        }
    });
    router.patch("/", async (req, res) => {
        const user = await auth.resolveUser(req);
        if (!user?.email) {
            res.status(401).json({ error: "Unauthorized" });
            return;
        }
        try {
            const result = await updateLoggedInUserProfile(user.email, req.body || {});
            res.status(200).json(result);
        }
        catch (err) {
            console.error("PATCH /api/profile error:", err);
            res.status(500).json({ error: "Server error" });
        }
    });
    return router;
}
//# sourceMappingURL=user.routes.js.map