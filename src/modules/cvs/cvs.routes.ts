import { Router, type Request } from "express";
import { attachSession, requireAuth } from "../../middlewares/auth.middleware.js";
import { validate } from "../../middlewares/validate.middleware.js";
import { ApiResponse } from "../../utils/ApiResponse.js";
import { ApiError } from "../../utils/ApiError.js";
import { createCvSchema, cvIdSchema, deleteCvSchema, updateCvSchema, type Cv } from "./cvs.schemas.js";
import { createCv, deleteCv, listCvs, readCv, updateCv } from "./cvs.service.js";

export const cvsRouter: Router = Router();

function userId(req: Request) {
  if (!req.user) throw ApiError.unauthorized();
  return req.user.id;
}

function cvId(req: Request) {
  const id = req.params.id;
  if (typeof id !== "string") throw ApiError.badRequest("Invalid CV identifier");
  return id;
}

cvsRouter.use((_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
});
cvsRouter.use(attachSession, requireAuth);

cvsRouter.get("/", async (req, res) => {
  ApiResponse.success(res, await listCvs(userId(req)));
});

cvsRouter.post("/", validate("body", createCvSchema), async (req, res) => {
  const { cv } = req.body as { cv: Cv };
  ApiResponse.created(res, await createCv(userId(req), cv));
});

cvsRouter.get("/:id", validate("params", cvIdSchema), async (req, res) => {
  ApiResponse.success(res, await readCv(userId(req), cvId(req)));
});

cvsRouter.put("/:id", validate("params", cvIdSchema), validate("body", updateCvSchema), async (req, res) => {
  const { cv, revision } = req.body as { cv: Cv; revision: number };
  ApiResponse.success(res, await updateCv(userId(req), cvId(req), revision, cv));
});

cvsRouter.delete("/:id", validate("params", cvIdSchema), validate("body", deleteCvSchema), async (req, res) => {
  const { revision } = req.body as { revision: number };
  await deleteCv(userId(req), cvId(req), revision);
  ApiResponse.noContent(res);
});
