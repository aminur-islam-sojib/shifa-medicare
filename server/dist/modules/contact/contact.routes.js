import { Router } from "express";
import { submitSupportTicket } from "./contact.service.js";
export function createContactRouter({ auth, sendEmailFn }) {
    const router = Router();
    router.post("/", async (req, res) => {
        const user = await auth.resolveUser(req);
        if (!user) {
            res.status(401).json({
                success: false,
                message: "Please login first",
            });
            return;
        }
        try {
            const result = await submitSupportTicket({
                user,
                body: req.body || {},
                sendEmailFn,
            });
            res.status(200).json(result);
        }
        catch (error) {
            console.error(error);
            res.status(500).json({
                success: false,
                message: "Something went wrong. Please try again.",
            });
        }
    });
    return router;
}
//# sourceMappingURL=contact.routes.js.map