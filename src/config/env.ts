import path from "node:path";
import dotenv from "dotenv";
import { z } from "zod";

// Load `.env` before anything reads process.env. Path is resolved relative to
// the project root so it works from any cwd (dev, build output, tests).
dotenv.config({ path: path.resolve(process.cwd(), ".env") });

const booleanish = z
  .union([z.boolean(), z.enum(["true", "false", "1", "0"])])
  .transform((value) => value === true || value === "true" || value === "1");

const EnvSchema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
    PORT: z.coerce.number().int().min(1).max(65535).default(5000),

    MONGODB_URI: z
      .string()
      .min(1, "MONGODB_URI is required")
      .refine((value) => /^mongodb(\+srv)?:\/\//.test(value), {
        message: "MONGODB_URI must be a mongodb:// or mongodb+srv:// connection string",
      }),
    DB_NAME: z
      .string()
      .min(1)
      .regex(/^[A-Za-z0-9_$.()-]+$/, "DB_NAME contains invalid characters")
      .default("tools"),

    BETTER_AUTH_SECRET: z
      .string()
      .min(32, "BETTER_AUTH_SECRET must be at least 32 characters"),
    BETTER_AUTH_URL: z.url({ protocol: /^https?$/ }),
    FRONTEND_URL: z.url({ protocol: /^https?$/ }),
    GOOGLE_CLIENT_ID: z.string().trim().optional(),
    GOOGLE_CLIENT_SECRET: z.string().trim().optional(),
    APPLE_CLIENT_ID: z.string().trim().optional(),
    APPLE_CLIENT_SECRET: z.string().trim().optional(),
    GITHUB_CLIENT_ID: z.string().trim().optional(),
    GITHUB_CLIENT_SECRET: z.string().trim().optional(),

    REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(10000),

    // Optional, advanced -------------------------------------------------
    CORS_CREDENTIALS: booleanish.default(true),
    TRUST_PROXY: booleanish.optional(),
  })
  .strict();

export type Env = z.infer<typeof EnvSchema>;

/**
 * Parse ONLY the keys we declare. `process.env` on a real machine contains
 * dozens of unrelated OS/npm variables, and `.strict()` must not reject those.
 */
function pickDeclaredEnv(): Record<string, string | undefined> {
  const shape = EnvSchema.shape as Record<string, unknown>;
  const picked: Record<string, string | undefined> = {};
  for (const key of Object.keys(shape)) {
    const value = process.env[key];
    if (value !== undefined) picked[key] = value;
  }
  return picked;
}

function loadEnv(): Env {
  const parsed = EnvSchema.safeParse(pickDeclaredEnv());
  if (!parsed.success) {
    // Never print process.env here — it contains secrets. Only field names and
    // zod's own messages are safe to surface.
    const issues = parsed.error.issues
      .map((issue) => `  - ${issue.path.join(".") || "(root)"}: ${issue.message}`)
      .join("\n");
    throw new Error(`Invalid environment configuration:\n${issues}`);
  }
  return Object.freeze(parsed.data);
}

export const env: Env = loadEnv();

export const isProduction = env.NODE_ENV === "production";
export const isTest = env.NODE_ENV === "test";

/** Normalised origins (no trailing slash) for CORS + Better Auth trust list. */
export const allowedOrigins: string[] = Array.from(
  new Set([env.FRONTEND_URL, env.BETTER_AUTH_URL].map((origin) => origin.replace(/\/$/, "")))
);

/** Origin of the backend itself — also always trusted by Better Auth. */
export const serverOrigin = env.BETTER_AUTH_URL.replace(/\/$/, "");
