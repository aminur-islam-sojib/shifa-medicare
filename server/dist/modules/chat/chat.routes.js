import { Router } from "express";
import { HttpError } from "../../middleware/error-handler.js";
import { handleChat } from "./chat.service.js";
export function createChatRouter(env) {
    const router = Router();
    router.post("/", async (req, res) => {
        try {
            const message = typeof req.body?.message === "string" ? req.body.message.trim() : "";
            if (!message || message.length < 5) {
                res.status(400).json({
                    success: false,
                    message: "Please provide a symptom message with at least 5 characters",
                });
                return;
            }
            const result = await handleChat(message, env);
            res.status(200).json(result);
        }
        catch (error) {
            if (error instanceof HttpError) {
                res.status(error.status).json({
                    success: false,
                    message: error.message,
                });
                return;
            }
            console.error("POST /api/chat failed:", error);
            res.status(500).json({
                success: false,
                message: "Failed to process chat request",
            });
        }
    });
    return router;
}
//# sourceMappingURL=chat.routes.js.map