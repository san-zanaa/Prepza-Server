import { Router } from "express";
import { cvsRouter } from "../modules/cvs/cvs.routes.js";
import { healthRouter } from "../modules/health/health.routes.js";
import { preferencesRouter } from "../modules/preferences/preferences.routes.js";
import { studyRouter } from "../modules/study/study.routes.js";
import { usersRouter } from "../modules/users/users.routes.js";

/**
 * Versioned REST surface.
 *
 *   GET   /api/health                      — public liveness/readiness
 *   POST  /api/auth/*                      — Better Auth (mounted in app.ts)
 *   GET   /api/v1/users/me                 — auth required
 *   PATCH /api/v1/users/me                 — auth required
 *   GET   /api/v1/users/preferences        — auth required
 *   PATCH /api/v1/users/preferences        — auth required
 *   GET   /api/v1/cvs                       — auth required
 *   POST  /api/v1/cvs                       — auth required
 *   GET   /api/v1/cvs/:id                   — auth required
 *   PUT   /api/v1/cvs/:id                   — auth required
 *   DELETE /api/v1/cvs/:id                  — auth required
 *   POST  /api/v1/study/sessions           — auth required
 *   GET   /api/v1/study/sessions           — auth required
 *   GET   /api/v1/study/goal               — auth required
 *   PATCH /api/v1/study/goal               — auth required
 *   GET   /api/v1/study/pomodoro-settings  — auth required
 *   PATCH /api/v1/study/pomodoro-settings  — auth required
 *   GET   /api/v1/study/summary            — auth required
 *   GET   /api/v1/study/calendar           — auth required
 */
export const apiRouter: Router = Router();

apiRouter.use("/health", healthRouter);
// Preferences is mounted before `/v1/users` so its path is claimed first and
// the session is only resolved once per request.
apiRouter.use("/v1/users/preferences", preferencesRouter);
apiRouter.use("/v1/users", usersRouter);
apiRouter.use("/v1/cvs", cvsRouter);
apiRouter.use("/v1/study", studyRouter);
