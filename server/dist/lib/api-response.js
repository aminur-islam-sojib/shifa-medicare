export const apiResponse = {
    success(res, data, message = "Request successful", status = 200) {
        res.status(status).json({ success: true, message, data });
    },
    created(res, data, message = "Resource created successfully") {
        this.success(res, data, message, 201);
    },
    error(res, message, status = 500, details) {
        res.status(status).json({ success: false, error: message, details });
    },
    validationError(res, message, errors) {
        res.status(400).json({ success: false, error: message, validationErrors: errors });
    },
    unauthorized(res, message = "Unauthorized access") {
        res.status(401).json({ success: false, error: message });
    },
    forbidden(res, message = "Access forbidden") {
        res.status(403).json({ success: false, error: message });
    },
    notFound(res, resource = "Resource") {
        res.status(404).json({ success: false, error: `${resource} not found` });
    },
    conflict(res, message) {
        res.status(409).json({ success: false, error: message });
    },
};
//# sourceMappingURL=api-response.js.map