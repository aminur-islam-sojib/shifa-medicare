import { ZodError } from "zod";
export class HttpError extends Error {
    status;
    details;
    constructor(status, message, details) {
        super(message);
        this.name = "HttpError";
        this.status = status;
        this.details = details;
    }
}
export function notFoundHandler(req, res) {
    res.status(404).json({
        error: `Route not found: ${req.method} ${req.originalUrl}`,
    });
}
export function errorHandler(err, _req, res, _next) {
    if (err instanceof HttpError) {
        const payload = { error: err.message };
        if (err.details !== undefined) {
            payload.details = err.details;
        }
        res.status(err.status).json(payload);
        return;
    }
    if (err instanceof ZodError) {
        res.status(400).json({
            error: "Validation failed",
            details: err.issues.map((issue) => ({
                field: issue.path.join("."),
                message: issue.message,
            })),
        });
        return;
    }
    const anyErr = err;
    if (anyErr?.code === "ECONNREFUSED") {
        res.status(503).json({ error: "Database connection failed" });
        return;
    }
    if (anyErr?.name === "MongoError" || anyErr?.name === "MongoServerError") {
        res.status(500).json({ error: "Database operation failed" });
        return;
    }
    const status = typeof anyErr?.status === "number" &&
        anyErr.status >= 400 &&
        anyErr.status < 600
        ? anyErr.status
        : 500;
    if (status >= 500) {
        console.error("[server:error]", err);
    }
    res.status(status).json({
        error: status >= 500 ? "Internal server error" : anyErr?.message || "Error",
    });
}
//# sourceMappingURL=error-handler.js.map