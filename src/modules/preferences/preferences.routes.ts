import { Router } from "express";
import { attachSession, requireAuth } from "../../middlewares/auth.middleware.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { getPreferencesHandler, updatePreferencesHandler } from "./preferences.controller.js";
import { updatePreferencesSchema } from "./preferences.schemas.js";

export const preferencesRouter: Router = Router();

preferencesRouter.use(attachSession);

preferencesRouter.get("/", requireAuth, getPreferencesHandler);

preferencesRouter.patch(
  "/",
  requireAuth,
  validate("body", updatePreferencesSchema),
  updatePreferencesHandler
);
