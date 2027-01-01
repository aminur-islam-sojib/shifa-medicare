import { z } from "zod";
const envSchema = z.object({
    NODE_ENV: z
        .enum(["development", "test", "production"])
        .default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    NEXTAUTH_SECRET: z.string().min(1, "NEXTAUTH_SECRET is required"),
    CORS_ORIGIN: z.string().default("http://localhost:3000"),
    /** @deprecated Only used by the one-time migrate:mongo-to-pg script. */
    MONGO_URI: z.string().min(1).optional(),
    /** @deprecated Only used by the one-time migrate:mongo-to-pg script. */
    DB_NAME: z.string().min(1).optional(),
    EMAIL_USER: z.string().min(1).optional(),
    EMAIL_PASS: z.string().min(1).optional(),
    STORE_ID: z.string().min(1).optional(),
    STORE_PASSWD: z.string().min(1).optional(),
    SSL_MODE: z.enum(["sandbox", "production"]).default("sandbox"),
    NEXT_PUBLIC_APP_URL: z.string().url().optional(),
    STREAM_API_KEY: z.string().min(1).optional(),
    STREAM_SECRET: z.string().min(1).optional(),
    STREAM_WEBHOOK_SECRET: z.string().min(1).optional(),
    CRON_SECRET: z.string().min(1).optional(),
    RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
    RATE_LIMIT_MAX: z.coerce.number().int().positive().default(100),
    GEMINI_API_KEY: z.string().min(1).optional(),
    GEMINI_MODEL: z.string().min(1).optional(),
    GOOGLE_MAPS_API_KEY: z.string().min(1).optional(),
    OVERPASS_URL: z.string().url().optional(),
    HOSPITALS_DEFAULT_RADIUS_M: z.coerce.number().int().positive().default(5000),
    HOSPITALS_MAX_RADIUS_M: z.coerce.number().int().positive().default(20000),
    HOSPITALS_CACHE_TTL_S: z.coerce.number().int().positive().default(600),
    HOSPITALS_REQUEST_TIMEOUT_MS: z.coerce.number().int().positive().default(5000),
    INTERNAL_API_SECRET: z.string().min(1).optional(),
    DATABASE_URL: z.string().min(1).optional(),
    BACKGROUND_JOBS_ENABLED: z.coerce.boolean().optional(),
});
export function loadEnv(source = process.env) {
    const parsed = envSchema.safeParse(source);
    if (!parsed.success) {
        const details = parsed.error.issues
            .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
            .join("; ");
        throw new Error(`Invalid server environment: ${details}`);
    }
    return parsed.data;
}
//# sourceMappingURL=env.js.map