import type { Response } from "express";

export const apiResponse = {
  success<T>(res: Response, data: T, message = "Request successful", status = 200) {
    res.status(status).json({ success: true, message, data });
  },
  created<T>(res: Response, data: T, message = "Resource created successfully") {
    this.success(res, data, message, 201);
  },
  error(res: Response, message: string, status = 500, details?: unknown) {
    res.status(status).json({ success: false, error: message, details });
  },
  validationError(res: Response, message: string, errors: unknown[]) {
    res.status(400).json({ success: false, error: message, validationErrors: errors });
  },
  unauthorized(res: Response, message = "Unauthorized access") {
    res.status(401).json({ success: false, error: message });
  },
  forbidden(res: Response, message = "Access forbidden") {
    res.status(403).json({ success: false, error: message });
  },
  notFound(res: Response, resource = "Resource") {
    res.status(404).json({ success: false, error: `${resource} not found` });
  },
  conflict(res: Response, message: string) {
    res.status(409).json({ success: false, error: message });
  },
};
