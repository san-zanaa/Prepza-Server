import { Router } from "express";
import { attachSession, requireAuth } from "../../middlewares/auth.middleware";
import { validate } from "../../middlewares/validate.middleware";
import { getPreferencesHandler, updatePreferencesHandler } from "./preferences.controller";
import { updatePreferencesSchema } from "./preferences.schemas";

export const preferencesRouter: Router = Router();

preferencesRouter.use(attachSession);

preferencesRouter.get("/", requireAuth, getPreferencesHandler);

preferencesRouter.patch(
  "/",
  requireAuth,
  validate("body", updatePreferencesSchema),
  updatePreferencesHandler
);
