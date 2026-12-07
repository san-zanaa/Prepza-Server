import { Router } from "express";
import { cvsRouter } from "../modules/cvs/cvs.routes";
import { healthRouter } from "../modules/health/health.routes";
import { preferencesRouter } from "../modules/preferences/preferences.routes";
import { usersRouter } from "../modules/users/users.routes";

/**
 * Versioned REST surface.
 *
 *   GET   /api/health                      — public liveness/readiness
 *   POST  /api/auth/*                      — Better Auth (mounted in app.ts)
 *   GET   /api/v1/users/me                 — auth required
 *   PATCH /api/v1/users/me                 — auth required
 *   GET   /api/v1/users/preferences        — auth required
 *   PATCH /api/v1/users/preferences        — auth required
 */
export const apiRouter: Router = Router();

apiRouter.use("/health", healthRouter);
// Preferences is mounted before `/v1/users` so its path is claimed first and
// the session is only resolved once per request.
apiRouter.use("/v1/users/preferences", preferencesRouter);
apiRouter.use("/v1/users", usersRouter);
apiRouter.use("/v1/cvs", cvsRouter);
