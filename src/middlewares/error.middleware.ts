import type { NextFunction, Request, Response } from "express";
import { ApiError, isApiError } from "../utils/ApiError.js";
import { logger } from "../utils/logger.js";
import {
  fromBodyParserError,
  isZodError,
  publicServerErrorMessage,
  zodErrorToApiError,
} from "./validate.middleware.js";

/**
 * Terminal error handler. Every error in the app funnels here and is rendered
 * with the single contract: `{ success: false, message, errors: [] }`.
 *
 * In production the response never contains a stack trace, a driver message,
 * or any other internal detail.
 */
export function errorHandler(err: unknown, req: Request, res: Response, next: NextFunction): void {
  // Headers already sent (e.g. a response was already streaming): delegate.
  if (res.headersSent) {
    next(err);
    return;
  }

  let apiError: ApiError;

  if (isApiError(err)) {
    apiError = err;
  } else if (isZodError(err)) {
    apiError = zodErrorToApiError(err, "Validation failed");
  } else {
    // Malformed / oversized JSON bodies carry a parser `type`; everything
    // else is an unknown failure.
    apiError =
      fromBodyParserError(err) ?? ApiError.internal(publicServerErrorMessage(), [], { cause: err });
  }

  if (apiError.statusCode >= 500) {
    // Full detail goes to logs only. The cause may embed query text or driver
    // details, so it is passed as structured data, never into a response.
    logger.error("Unhandled request error", {
      method: req.method,
      path: req.path,
      err: err instanceof Error ? err : String(err),
    });
  }

  const body: { success: false; message: string; errors: string[] } = {
    success: false,
    message: apiError.message,
    errors: apiError.errors,
  };

  res.status(apiError.statusCode).json(body);
}
