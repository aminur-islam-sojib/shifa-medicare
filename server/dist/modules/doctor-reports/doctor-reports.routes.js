import { Router } from "express";
import { HttpError } from "../../middleware/error-handler.js";
import { getDoctorReportsDuration, getDoctorReportsEarnings, getDoctorReportsOverview, getDoctorReportsStatusDistribution, getDoctorReportsTopPatients, getDoctorReportsTrends, } from "./doctor-reports.service.js";
export function createDoctorReportsRouter(auth) {
    const router = Router();
    async function report(req, res, handler) {
        try {
            const result = await handler(req.query.range);
            res.status(200).json({
                success: true,
                data: result,
                message: "Doctor report fetched successfully",
            });
        }
        catch (error) {
            if (error instanceof HttpError) {
                res.status(error.status).json({ success: false, error: error.message });
                return;
            }
            throw error;
        }
    }
    router.get("/overview", auth.requireRole("doctor"), async (req, res) => {
        await report(req, res, (range) => getDoctorReportsOverview(req.user, range));
    });
    router.get("/trends", auth.requireRole("doctor"), async (req, res) => {
        await report(req, res, (range) => getDoctorReportsTrends(req.user, range));
    });
    router.get("/earnings", auth.requireRole("doctor"), async (req, res) => {
        await report(req, res, (range) => getDoctorReportsEarnings(req.user, range));
    });
    router.get("/status-distribution", auth.requireRole("doctor"), async (req, res) => {
        await report(req, res, (range) => getDoctorReportsStatusDistribution(req.user, range));
    });
    router.get("/duration", auth.requireRole("doctor"), async (req, res) => {
        await report(req, res, (range) => getDoctorReportsDuration(req.user, range));
    });
    router.get("/top-patients", auth.requireRole("doctor"), async (req, res) => {
        await report(req, res, (range) => getDoctorReportsTopPatients(req.user, range));
    });
    return router;
}
//# sourceMappingURL=doctor-reports.routes.js.map