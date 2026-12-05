import { Router } from "express";
import { attachSession, requireAuth } from "../../middlewares/auth.middleware";
import { validate } from "../../middlewares/validate.middleware";
import { getMe, updateMe } from "./users.controller";
import { updateProfileSchema } from "./users.schemas";

export const usersRouter: Router = Router();

usersRouter.use(attachSession);

usersRouter.get("/me", requireAuth, getMe);

usersRouter.patch("/me", requireAuth, validate("body", updateProfileSchema), updateMe);
