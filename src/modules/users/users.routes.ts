import { Router } from "express";
import { attachSession, requireAuth } from "../../middlewares/auth.middleware.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { getMe, updateMe } from "./users.controller.js";
import { updateProfileSchema } from "./users.schemas.js";

export const usersRouter: Router = Router();

usersRouter.use(attachSession);

usersRouter.get("/me", requireAuth, getMe);

usersRouter.patch("/me", requireAuth, validate("body", updateProfileSchema), updateMe);
