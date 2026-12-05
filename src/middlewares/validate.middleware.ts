import type { NextFunction, Request, Response } from "express";
import { ZodError, type ZodType } from "zod";
import { isProduction } from "../config/env";
import { ApiError } from "../utils/ApiError";

/**
 * Builds a Zod validator for `source` ("body" | "query" | "params").
 * On success the parsed (and stripped/coerced) value replaces the raw input,
 * so handlers only ever see typed data.
 */
export function validate(source: "body" | "query" | "params", schema: ZodType) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    const raw = req[source];
    const result = schema.safeParse(raw);
    if (!result.success) {
      next(zodErrorToApiError(result.error, `Invalid request ${source}`));
      return;
    }
    // Express 5 makes `req.query` a getter, so assign onto the right slot.
    if (source === "body") {
      req.body = result.data;
    } else if (source === "query") {
      Object.assign(req.query as Record<string, unknown>, result.data);
      for (const key of Object.keys(req.query as Record<string, unknown>)) {
        if (!(key in (result.data as Record<string, unknown>))) {
          delete (req.query as Record<string, unknown>)[key];
        }
      }
    } else {
      Object.assign(req.params as Record<string, unknown>, result.data);
    }
    next();
  };
}

export function zodErrorToApiError(error: ZodError, message: string): ApiError {
  const errors = error.issues.map((issue) => {
    const path = issue.path.length ? issue.path.join(".") : "(root)";
    return `${path}: ${issue.message}`;
  });
  return ApiError.badRequest(message, errors);
}

/** Narrow ZodError across potential duplicate module instances. */
export function isZodError(error: unknown): error is ZodError {
  return (
    error instanceof ZodError ||
    (typeof error === "object" &&
      error !== null &&
      Array.isArray((error as { issues?: unknown }).issues) &&
      (error as { name?: unknown }).name === "ZodError")
  );
}

/**
 * Body-parser failures (`express.json()`) arrive as plain `SyntaxError`s with
 * `status`/`type` attached. Without this mapping a malformed or oversized
 * payload would surface as a 500 instead of a client error.
 */
export function fromBodyParserError(error: unknown): ApiError | null {
  if (typeof error !== "object" || error === null) return null;
  const candidate = error as { type?: unknown };
  if (typeof candidate.type !== "string") return null;

  switch (candidate.type) {
    case "entity.parse.failed":
      return ApiError.badRequest("Invalid JSON in request body");
    case "entity.too.large":
      return ApiError.badRequest("Request body exceeds the 100kb limit");
    case "encoding.unsupported":
      return ApiError.badRequest("Unsupported request body encoding");
    case "request.aborted":
      return ApiError.badRequest("Request body was aborted");
    default:
      return ApiError.badRequest("Invalid request body");
  }
}

/** Fallback message for unexpected failures — never leaks internals. */
export function publicServerErrorMessage(): string {
  return isProduction ? "Internal server error" : "Internal server error (see server logs)";
}
