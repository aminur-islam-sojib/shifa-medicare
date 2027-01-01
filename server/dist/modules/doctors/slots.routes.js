import { Router } from "express";
import { getDoctorSlots } from "./doctors.service.js";
export function createSlotsRouter() {
    const router = Router();
    router.get("/:doctorId", async (req, res) => {
        const date = typeof req.query.date === "string" ? req.query.date : null;
        const result = await getDoctorSlots(String(req.params.doctorId), date);
        res.status(200).json(result);
    });
    return router;
}
//# sourceMappingURL=slots.routes.js.map