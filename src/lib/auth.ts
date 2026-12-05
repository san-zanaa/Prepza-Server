import { betterAuth } from "better-auth";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { allowedOrigins, env } from "../config/env";
import { getDb, getMongoClient } from "../config/database";

/**
 * Better Auth instance shared by this server.
 *
 * IMPORTANT: this config must stay in lockstep with the Next.js frontend's
 * `lib/auth.ts`:
 *  - same `MONGODB_URI` + `DB_NAME` (`tools`) so both apps read the same
 *    `user` / `session` / `account` collections;
 *  - same `secret` so a session cookie minted by one app verifies in the other;
 *  - same `emailAndPassword` rules so password hashes are interchangeable.
 */
export const auth = betterAuth({
  appName: "Prepza",
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,

  // The frontend origin (and this server's own origin) may call the auth API
  // cross-origin with credentials. Better Auth rejects any other Origin.
  trustedOrigins: allowedOrigins,

  database: mongodbAdapter(getDb(), { client: getMongoClient() }),

  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    autoSignIn: true,
  },
});

export type Auth = typeof auth;

/** Routes Better Auth owns. Mounted verbatim, never re-wrapped. */
export const AUTH_ROUTES_BASE = "/api/auth";
