import express, { type Express, type Request, type Response } from "express";
import cors from "cors";
import helmet from "helmet";
import morgan from "morgan";
import { toNodeHandler } from "better-auth/node";
import { allowedOrigins, env, isProduction } from "./config/env";
import { APPLE_ORIGIN, appleSignInEnabled, auth, AUTH_ROUTES_BASE } from "./lib/auth";
import { apiRouter } from "./routes/index";
import { ApiError } from "./utils/ApiError";
import { errorHandler } from "./middlewares/error.middleware";
import { notFoundHandler } from "./middlewares/not-found.middleware";
import { logger } from "./utils/logger";

/** Strips the query string — it can carry tokens (`?token=…`). */
function safeUrl(originalUrl: string): string {
  const index = originalUrl.indexOf("?");
  return index === -1 ? originalUrl : `${originalUrl.slice(0, index)}?…`;
}

/**
 * Access log through morgan, emitted as structured JSON by our logger.
 * Returning `null` from the format function suppresses morgan's own write so
 * each request is logged exactly once.
 */
const accessLogFormat: morgan.FormatFn<Request, Response> = (tokens, req, res) => {
  const status = Number(tokens.status?.(req, res) ?? 0);
  const url = tokens.url?.(req, res);
  logger.info("http request", {
    method: tokens.method?.(req, res),
    path: url ? safeUrl(url) : undefined,
    status,
    responseTimeMs: tokens["response-time"]?.(req, res),
    contentLength: tokens["res-content-length"]?.(req, res),
    userAgent: req.headers["user-agent"],
    // Never log `cookie` / `authorization` — only whether they were present.
    hasSessionCookie: Boolean(req.headers.cookie),
    ip: req.ip,
  });
  return null;
};

export function createApp(): Express {
  const app = express();

  // Behind a reverse proxy (nginx, Cloudflare) this makes `req.ip` and
  // Better Auth's IP-based logic read the real client address.
  if (env.TRUST_PROXY) {
    app.set("trust proxy", 1);
  }
  app.disable("x-powered-by");
  app.set("etag", false);

  // --- Security headers ---------------------------------------------------
  app.use(
    helmet({
      // This is a JSON API consumed by a browser on another origin; the
      // API responses themselves must be readable cross-origin.
      crossOriginResourcePolicy: { policy: "cross-origin" },
      // The frontend runs on a different port in dev, so COEP/CORP must not
      // block credentialed fetches.
      crossOriginOpenerPolicy: { policy: "unsafe-none" },
      contentSecurityPolicy: false,
    })
  );

  // --- CORS: explicit allow-list, credentials on, never `*` ---------------
  const browserCors = cors({
    origin(origin, callback) {
      // No Origin header = same-origin navigation, curl, or a server
      // caller. Browsers always send one for cross-origin requests.
      if (!origin) {
        callback(null, true);
        return;
      }
      const allowed = allowedOrigins.includes(origin.replace(/\/$/, ""));
      // Rejecting with an error (instead of `callback(null, false)`) makes
      // the request land in our 403 handler rather than silently losing the
      // CORS headers and falling through to Express' own OPTIONS reply.
      callback(allowed ? null : ApiError.forbidden("Origin is not allowed"), allowed);
    },
    credentials: env.CORS_CREDENTIALS,
    methods: ["GET", "POST", "PATCH", "PUT", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With"],
    exposedHeaders: ["X-Request-Id"],
    maxAge: 86400,
  });
  app.use((req, res, next) => {
    // Sign in with Apple returns via a top-level form POST. Better Auth
    // validates the OAuth state; other routes still enforce the CORS allow-list.
    if (appleSignInEnabled && req.method === "POST"
      && req.path === `${AUTH_ROUTES_BASE}/callback/apple` && req.get("origin") === APPLE_ORIGIN) {
      next();
      return;
    }
    browserCors(req, res, next);
  });

  app.use(morgan(accessLogFormat));

  // --- Better Auth --------------------------------------------------------
  // Mounted BEFORE any body parser: Better Auth parses its own payloads and
  // must see the raw stream. Never re-wrap these routes.
  app.use(AUTH_ROUTES_BASE, toNodeHandler(auth));

  // --- Body parsing (own routes only) -------------------------------------
  app.use(express.json({ limit: "100kb" }));
  app.use(express.urlencoded({ extended: false, limit: "100kb" }));

  // --- API ----------------------------------------------------------------
  app.get("/", (_req: Request, res: Response) => {
    res.status(200).json({
      success: true,
      message: "Prepza API",
      data: {
        service: "prepza-server",
        version: "1.0.0",
        environment: env.NODE_ENV,
        endpoints: {
          health: "/api/health",
          auth: AUTH_ROUTES_BASE,
          api: "/api/v1",
        },
      },
    });
  });

  app.use("/api", apiRouter);

  // --- 404 + errors (must be last) ----------------------------------------
  app.use(notFoundHandler);
  app.use(errorHandler);

  if (!isProduction) {
    logger.info("Express app created", { allowedOrigins });
  }

  return app;
}
