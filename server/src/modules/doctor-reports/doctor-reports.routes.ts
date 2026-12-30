import { Router } from "express";
import type { createAuthMiddleware } from "../../middleware/auth.js";
import { HttpError } from "../../middleware/error-handler.js";
import {
  getDoctorReportsDuration,
  getDoctorReportsEarnings,
  getDoctorReportsOverview,
  getDoctorReportsStatusDistribution,
  getDoctorReportsTopPatients,
  getDoctorReportsTrends,
} from "./doctor-reports.service.js";

export function createDoctorReportsRouter(
  auth: ReturnType<typeof createAuthMiddleware>,
) {
  const router = Router();

  async function report(
    req: Parameters<Router["use"]>[1] extends never ? never : any,
    res: any,
    handler: (range: unknown) => Promise<unknown>,
  ) {
    try {
      const result = await handler(req.query.range);
      res.status(200).json({
        success: true,
        data: result,
        message: "Doctor report fetched successfully",
      });
    } catch (error) {
      if (error instanceof HttpError) {
        res.status(error.status).json({ success: false, error: error.message });
        return;
      }
      throw error;
    }
  }

  router.get("/overview", auth.requireRole("doctor"), async (req, res) => {
    await report(req, res, (range) =>
      getDoctorReportsOverview(req.user!, range),
    );
  });
  router.get("/trends", auth.requireRole("doctor"), async (req, res) => {
    await report(req, res, (range) =>
      getDoctorReportsTrends(req.user!, range),
    );
  });
  router.get("/earnings", auth.requireRole("doctor"), async (req, res) => {
    await report(req, res, (range) =>
      getDoctorReportsEarnings(req.user!, range),
    );
  });
  router.get("/status-distribution", auth.requireRole("doctor"), async (req, res) => {
    await report(req, res, (range) =>
      getDoctorReportsStatusDistribution(req.user!, range),
    );
  });
  router.get("/duration", auth.requireRole("doctor"), async (req, res) => {
    await report(req, res, (range) =>
      getDoctorReportsDuration(req.user!, range),
    );
  });
  router.get("/top-patients", auth.requireRole("doctor"), async (req, res) => {
    await report(req, res, (range) =>
      getDoctorReportsTopPatients(req.user!, range),
    );
  });

  return router;
}
