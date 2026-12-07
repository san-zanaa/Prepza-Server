import http from "node:http";
import { createApp } from "./app";
import { closeDatabase, connectDatabase } from "./config/database";
import { env, isProduction } from "./config/env";
import { createStudyIndexes } from "./modules/study/study.service";
import { logger } from "./utils/logger";

const SHUTDOWN_TIMEOUT_MS = 10_000;

async function main(): Promise<void> {
  // Fail fast on a bad connection string / unreachable cluster BEFORE binding
  // the port, so orchestrators never route traffic to a dead instance.
  await connectDatabase();
  await createStudyIndexes();
  logger.info("Database connected", { database: env.DB_NAME, environment: env.NODE_ENV });

  const app = createApp();
  const server = http.createServer(app);

  // Slowloris / stalled-client protection.
  server.headersTimeout = Math.min(env.REQUEST_TIMEOUT_MS, 60_000);
  server.requestTimeout = env.REQUEST_TIMEOUT_MS;
  server.keepAliveTimeout = 65_000;

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(env.PORT, () => {
      server.removeListener("error", reject);
      resolve();
    });
  });

  const address = server.address();
  const port = typeof address === "object" && address ? address.port : env.PORT;
  logger.info("Server listening", {
    url: `http://localhost:${port}`,
    authBase: env.BETTER_AUTH_URL,
    frontend: env.FRONTEND_URL,
  });

  // --- Graceful shutdown --------------------------------------------------
  let shuttingDown = false;
  const shutdown = async (signal: string): Promise<void> => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info("Shutdown started", { signal });

    const forceExit = setTimeout(() => {
      logger.error("Forced shutdown: timeout elapsed");
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    forceExit.unref();

    try {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      await closeDatabase();
      clearTimeout(forceExit);
      logger.info("Shutdown complete");
      process.exit(0);
    } catch (error) {
      logger.error("Shutdown failed", { err: error instanceof Error ? error : String(error) });
      process.exit(1);
    }
  };

  process.on("SIGINT", () => void shutdown("SIGINT"));
  process.on("SIGTERM", () => void shutdown("SIGTERM"));

  process.on("unhandledRejection", (reason) => {
    logger.error("Unhandled promise rejection", {
      err: reason instanceof Error ? reason : String(reason),
    });
    if (isProduction) void shutdown("unhandledRejection");
  });

  process.on("uncaughtException", (error) => {
    logger.error("Uncaught exception", { err: error });
    void shutdown("uncaughtException");
  });
}

main().catch((error: unknown) => {
  // Nothing is listening yet, so print the reason directly. `env` validation
  // errors only contain field names, never values.
  logger.error("Failed to start server", {
    err: error instanceof Error ? error : String(error),
  });
  process.exitCode = 1;
  void closeDatabase().finally(() => process.exit(1));
});
