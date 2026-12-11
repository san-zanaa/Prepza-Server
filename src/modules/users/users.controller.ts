import type { Request, Response } from "express";
import { ApiResponse } from "../../utils/ApiResponse.js";
import { ApiError } from "../../utils/ApiError.js";
import { asyncHandler } from "../../utils/asyncHandler.js";
import { toWebHeaders } from "../../utils/headers.js";
import { toPublicUser, updateCurrentUser } from "./users.service.js";
import type { UpdateProfileInput } from "./users.schemas.js";

/**
 * `GET /api/v1/users/me`
 * Requires `requireAuth`; `req.user` is guaranteed to exist afterwards.
 */
export const getMe = asyncHandler(async (req: Request, res: Response) => {
  if (!req.user) {
    throw ApiError.unauthorized("You must be signed in to access this resource");
  }
  ApiResponse.success(res, toPublicUser(req.user), "Profile fetched");
});

/**
 * `PATCH /api/v1/users/me`
 * Body is pre-validated by `validate("body", updateProfileSchema)`.
 */
export const updateMe = asyncHandler(async (req: Request, res: Response) => {
  const input = (req.body ?? {}) as UpdateProfileInput;
  const user = await updateCurrentUser(toWebHeaders(req.headers), input);
  ApiResponse.success(res, user, "Profile updated");
});
