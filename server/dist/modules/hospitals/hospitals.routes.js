import { Router } from "express";
import { z } from "zod";
import { HttpError } from "../../middleware/error-handler.js";
import { getNearbyHospitals } from "./hospitals.service.js";
export function createHospitalsRouter(env) {
    const router = Router();
    const querySchema = z.object({
        lat: z.coerce.number().min(-90).max(90),
        lng: z.coerce.number().min(-180).max(180),
        radius: z.coerce
            .number()
            .int()
            .positive()
            .max(env.HOSPITALS_MAX_RADIUS_M)
            .optional(),
    });
    router.get("/nearby", async (req, res) => {
        try {
            const parsed = querySchema.safeParse({
                lat: req.query.lat,
                lng: req.query.lng,
                radius: req.query.radius || env.HOSPITALS_DEFAULT_RADIUS_M,
            });
            if (!parsed.success) {
                res.status(400).json({
                    success: false,
                    message: "Invalid location parameters",
                    errors: parsed.error.issues.map((issue) => ({
                        field: issue.path.join("."),
                        message: issue.message,
                    })),
                });
                return;
            }
            const data = await getNearbyHospitals(parsed.data, env);
            res.status(200).json({
                success: true,
                message: "Nearby hospitals fetched successfully",
                data,
            });
        }
        catch (error) {
            if (error instanceof HttpError) {
                res.status(error.status).json({
                    success: false,
                    message: error.message,
                });
                return;
            }
            console.error("GET /api/hospitals/nearby failed:", error);
            res.status(500).json({
                success: false,
                message: "Internal server error",
            });
        }
    });
    return router;
}
//# sourceMappingURL=hospitals.routes.js.map