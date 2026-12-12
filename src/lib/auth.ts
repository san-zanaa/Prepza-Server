import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { getSessionCookie } from "better-auth/cookies";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { allowedOrigins, authOrigin, env } from "../config/env.js";
import { connectDatabase, getDb, getMongoClient } from "../config/database.js";

export const AUTH_ROUTES_BASE = "/api/auth";

function oauthCredentials(clientId?: string, clientSecret?: string) {
  return clientId && clientSecret ? { clientId, clientSecret } : undefined;
}

/** The Next.js frontend proxies sign-in to this Better Auth instance. */
export const auth = betterAuth({
  appName: "Prepza",
  baseURL: authOrigin,
  basePath: AUTH_ROUTES_BASE,
  secret: env.BETTER_AUTH_SECRET,

  trustedOrigins: allowedOrigins,

  database: mongodbAdapter(getDb(), { client: getMongoClient() }),

  hooks: {
    before: createAuthMiddleware(async ({ path, headers }) => {
      if (path === "/get-session" && (!headers || !getSessionCookie(headers))) return;
      if (path === "/error" || path === "/ok") return;

      try {
        await connectDatabase();
      } catch {
        throw new APIError("SERVICE_UNAVAILABLE", {
          message: "Authentication is temporarily unavailable. Please try again shortly.",
        });
      }
    }),
  },

  socialProviders: {
    // Google is the only social provider. Email/password sign-in keeps
    // working when GOOGLE_CLIENT_ID / GOOGLE_CLIENT_SECRET are unset.
    google: oauthCredentials(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET),
  },

  account: {
    accountLinking: {
      requireLocalEmailVerified: false,
      // Google vouches for the address it returns, so a Google identity can
      // be linked into an existing Prepza account on first sign-in instead of
      // failing with "account not linked".
      trustedProviders: ["google"],
    },
  },

  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    autoSignIn: true,
  },
});

export type Auth = typeof auth;
