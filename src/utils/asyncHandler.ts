import type { NextFunction, Request, RequestHandler, Response } from "express";

/**
 * Wraps an async route handler so a rejected promise flows into Express'
 * error pipeline instead of becoming an unhandled rejection.
 *
 * Express 5 already forwards rejected promises, but this keeps the intent
 * explicit and makes the handler type-composable.
 */
export function asyncHandler<T extends Request = Request>(
  handler: (req: T, res: Response, next: NextFunction) => Promise<unknown> | unknown
): RequestHandler {
  return (req, res, next) => {
    try {
      const result = handler(req as unknown as T, res, next);
      if (result && typeof (result as Promise<unknown>).catch === "function") {
        (result as Promise<unknown>).catch(next);
      }
    } catch (error) {
      next(error);
    }
  };
}
