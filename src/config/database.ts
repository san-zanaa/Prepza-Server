import { MongoClient, type Db } from "mongodb";
import { env } from "./env.js";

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

/** Connect before listening so the first request never races the handshake. */
export async function connectDatabase(): Promise<void> {
  if (!connecting) {
    connecting = getMongoClient()
      .connect()
      .then((connected) => {
        // Touch the target database so a bad DB name fails at startup.
        return connected.db(env.DB_NAME).command({ ping: 1 }).then(() => connected);
      })
      .catch((error: unknown) => {
        connecting = null;
        throw error;
      });
  }
  await connecting;
}

/** Idempotent, safe to call from signal handlers. */
export async function closeDatabase(): Promise<void> {
  const pending = connecting;
  connecting = null;
  if (pending) {
    try {
      await pending;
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
    await getDb().command({ ping: 1 });
    return true;
  } catch {
    return false;
  }
}
