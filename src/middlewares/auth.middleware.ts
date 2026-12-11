import type { NextFunction, Request, Response } from "express";
import { fromNodeHeaders } from "better-auth/node";
import { auth } from "../lib/auth.js";
import { ApiError } from "../utils/ApiError.js";
import { asyncHandler } from "../utils/asyncHandler.js";

/**
 * Resolves the Better Auth session from the incoming cookies and attaches it
 * to the request. Never rejects — an absent/expired session simply leaves
 * `req.user` and `req.session` undefined.
 *
 * Use `requireAuth` on routes that must be authenticated.
 */
export const attachSession = asyncHandler(async (req: Request, _res: Response, next: NextFunction) => {
  try {
    const result = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
    if (result) {
      req.user = result.user;
      req.session = result.session;
    }
  } catch {
    // A malformed/expired cookie must not 500 the request; treat as anonymous.
    req.user = undefined;
    req.session = undefined;
  }
  next();
});

/** Hard gate: 401 unless a valid session cookie is present. */
export const requireAuth = (req: Request, _res: Response, next: NextFunction): void => {
  if (req.user && req.session) {
    next();
    return;
  }
  next(ApiError.unauthorized("You must be signed in to access this resource"));
};
