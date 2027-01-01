export function createRateLimiter(options) {
    const { windowMs, maxRequests, skip } = options;
    const buckets = new Map();
    return function rateLimit(req, res, next) {
        if (skip?.(req)) {
            next();
            return;
        }
        const forwarded = req.headers["x-forwarded-for"];
        const ip = (Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(",")[0])
            ?.trim() ||
            req.ip ||
            "unknown";
        const now = Date.now();
        const existing = buckets.get(ip);
        if (!existing || now > existing.resetAt) {
            buckets.set(ip, { count: 1, resetAt: now + windowMs });
        }
        else {
            existing.count += 1;
            if (existing.count > maxRequests) {
                const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
                res.setHeader("Retry-After", String(retryAfterSeconds));
                res.status(429).json({ error: "Too many requests" });
                return;
            }
        }
        if (buckets.size > 1000 && Math.random() < 0.05) {
            for (const [key, value] of buckets.entries()) {
                if (now > value.resetAt) {
                    buckets.delete(key);
                }
            }
        }
        next();
    };
}
//# sourceMappingURL=rate-limit.js.map