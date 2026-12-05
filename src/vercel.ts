import { createApp } from "./app";
import { connectDatabase } from "./config/database";
import { logger } from "./utils/logger";

const app = createApp();

let dbReady: Promise<void> | null = null;

/**
 * Connect once per warm instance. On failure the promise is cleared so the
 * next request retries instead of caching a broken state forever.
 */
function ensureDatabase(): Promise<void> {
  if (!dbReady) {
    dbReady = connectDatabase().catch((error: unknown) => {
      dbReady = null;
      logger.error("Database connection failed (serverless)", {
        err: error instanceof Error ? error : String(error),
      });
      throw error;
    });
  }
  return dbReady;
}

/**
 * Vercel serverless entry point.
 *
 * Vercel invokes this exported function per request. We keep a single Express
 * app + a single cached MongoDB connection per warm lambda instance.
 */
export default async function handler(req: unknown, res: unknown): Promise<void> {
  await ensureDatabase();
  return (app as unknown as (request: unknown, response: unknown) => void)(req, res);
}
