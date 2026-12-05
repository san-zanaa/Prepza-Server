import type { Request, Response } from "express";
import { ApiError } from "../../utils/ApiError";
import { ApiResponse } from "../../utils/ApiResponse";
import { asyncHandler } from "../../utils/asyncHandler";
import { getPreferences, updatePreferences } from "./preferences.service";
import type { UpdatePreferencesInput } from "./preferences.schemas";

function requireUserId(req: Request): string {
  if (!req.user) {
    throw ApiError.unauthorized("You must be signed in to access this resource");
  }
  return req.user.id;
}

/** `GET /api/v1/users/preferences` */
export const getPreferencesHandler = asyncHandler(async (req: Request, res: Response) => {
  const preferences = await getPreferences(requireUserId(req));
  ApiResponse.success(res, preferences, "Preferences fetched");
});

/** `PATCH /api/v1/users/preferences` — body pre-validated by `updatePreferencesSchema`. */
export const updatePreferencesHandler = asyncHandler(async (req: Request, res: Response) => {
  const input = (req.body ?? {}) as UpdatePreferencesInput;
  const preferences = await updatePreferences(requireUserId(req), input);
  ApiResponse.success(res, preferences, "Preferences updated");
});
