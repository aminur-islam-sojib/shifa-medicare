import { Router } from "express";
import { apiResponse } from "../../lib/api-response.js";
import { HttpError } from "../../middleware/error-handler.js";
import { getDoctorProfile, updateDoctorProfile, } from "./doctor-profile.service.js";
import { doctorProfilePatchSchema, mapZodErrors, } from "./doctor-profile.validation.js";
export function createDoctorProfileRouter(auth) {
    const router = Router();
    router.get("/", auth.requireRole("doctor"), async (req, res) => {
        try {
            const profile = await getDoctorProfile(req.user);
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
    router.patch("/", auth.requireRole("doctor"), async (req, res) => {
        if (!req.body || Object.keys(req.body).length === 0) {
            apiResponse.validationError(res, "Validation failed", [
                { field: "body", message: "Request body is required" },
            ]);
            return;
        }
        const parsed = doctorProfilePatchSchema.safeParse(req.body);
        if (!parsed.success) {
            apiResponse.validationError(res, "Validation failed", mapZodErrors(parsed.error));
            return;
        }
        try {
            const profile = await updateDoctorProfile(req.user, parsed.data);
            apiResponse.success(res, profile, "Doctor profile updated successfully");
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
//# sourceMappingURL=doctor-profile.routes.js.map