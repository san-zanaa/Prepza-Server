import type { Request, Response } from "express";
import { ApiResponse } from "../../utils/ApiResponse";
import { ApiError } from "../../utils/ApiError";
import { asyncHandler } from "../../utils/asyncHandler";
import { toWebHeaders } from "../../utils/headers";
import { toPublicUser, updateCurrentUser } from "./users.service";
import type { UpdateProfileInput } from "./users.schemas";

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
