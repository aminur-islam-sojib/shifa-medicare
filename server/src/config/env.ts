import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  NEXTAUTH_SECRET: z.string().min(1, "NEXTAUTH_SECRET is required"),
  CORS_ORIGIN: z.string().default("http://localhost:3000"),
  MONGO_URI: z.string().min(1).optional(),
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
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const parsed = envSchema.safeParse(source);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join(".")}: ${issue.message}`)
      .join("; ");
    throw new Error(`Invalid server environment: ${details}`);
  }
  return parsed.data;
}
