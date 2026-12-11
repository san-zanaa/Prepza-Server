import type { NextFunction, Request, Response } from "express";
import { ApiError } from "../utils/ApiError.js";

/** 404 for anything that did not match a route. */
export function notFoundHandler(req: Request, _res: Response, next: NextFunction): void {
  next(ApiError.notFound(`Route not found: ${req.method} ${req.originalUrl}`));
}
