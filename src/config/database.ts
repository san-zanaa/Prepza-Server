import { MongoClient, type Db } from "mongodb";
import { env } from "./env.js";
import { logger } from "../utils/logger.js";

/**
 * Single shared MongoClient for the whole process.
 *
 * MongoDB's driver already pools sockets, so one client is the correct shape:
 * creating clients per request would exhaust the Atlas connection limit.
 */
let client: MongoClient | null = null;
let connecting: Promise<MongoClient> | null = null;

export function getMongoClient(): MongoClient {
  if (!client) {
    client = new MongoClient(env.MONGODB_URI, {
      appName: "prepza-server",
      maxPoolSize: 10,
      minPoolSize: 0,
      serverSelectionTimeoutMS: 10000,
      socketTimeoutMS: 45000,
      connectTimeoutMS: 10000,
      retryWrites: true,
      retryReads: true,
    });
  }
  return client;
}

export function getDb(): Db {
  return getMongoClient().db(env.DB_NAME);
}

/** Share an in-flight connection and let later callers reconnect after a failed handshake. */
export async function connectDatabase(): Promise<void> {
  if (!connecting) {
    connecting = getMongoClient()
      .connect()
      .catch((error: unknown) => {
        logger.warn("MongoDB connection failed", {
          errorType: error instanceof Error ? error.name : "UnknownError",
        });
        throw error;
      })
      .finally(() => {
        connecting = null;
      });
  }
  await connecting;
}

/** Idempotent, safe to call from signal handlers. */
export async function closeDatabase(): Promise<void> {
  if (connecting) {
    try {
      await connecting;
    } catch {
      // Connection never established — nothing to close.
    }
  }
  if (client) {
    const toClose = client;
    client = null;
    await toClose.close();
  }
}

export async function pingDatabase(): Promise<boolean> {
  try {
    await connectDatabase();
    await getDb().command({ ping: 1 });
    return true;
  } catch {
    return false;
  }
}
