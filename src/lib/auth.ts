import { betterAuth } from "better-auth";
import { mongodbAdapter } from "@better-auth/mongo-adapter";
import { allowedOrigins, env } from "../config/env";
import { getDb, getMongoClient } from "../config/database";

export const AUTH_ROUTES_BASE = "/api/auth";
export const APPLE_ORIGIN = "https://appleid.apple.com";

function oauthCredentials(clientId?: string, clientSecret?: string) {
  return clientId && clientSecret ? { clientId, clientSecret } : undefined;
}

const apple = oauthCredentials(env.APPLE_CLIENT_ID, env.APPLE_CLIENT_SECRET);
export const appleSignInEnabled = Boolean(apple);

/** The Next.js frontend proxies sign-in to this Better Auth instance. */
export const auth = betterAuth({
  appName: "Prepza",
  baseURL: env.BETTER_AUTH_URL,
  secret: env.BETTER_AUTH_SECRET,

  // Apple sends its OAuth callback from a separate origin.
  trustedOrigins: apple ? [...allowedOrigins, APPLE_ORIGIN] : allowedOrigins,

  database: mongodbAdapter(getDb(), { client: getMongoClient() }),

  socialProviders: {
    google: oauthCredentials(env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET),
    apple,
    github: oauthCredentials(env.GITHUB_CLIENT_ID, env.GITHUB_CLIENT_SECRET),
  },

  emailAndPassword: {
    enabled: true,
    minPasswordLength: 8,
    autoSignIn: true,
  },
});

export type Auth = typeof auth;
