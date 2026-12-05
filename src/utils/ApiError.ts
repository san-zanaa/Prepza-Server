export type ApiErrorStatus = 400 | 401 | 403 | 404 | 409 | 500;

export interface ApiErrorBody {
  success: false;
  message: string;
  errors: string[];
}

/**
 * Operational error with a controlled status code and message.
 * Anything that is NOT an ApiError is treated as an unexpected 500 by the
 * error handler, and its internal details are never leaked to clients.
 */
export class ApiError extends Error {
  readonly statusCode: ApiErrorStatus;
  readonly errors: string[];
  readonly isOperational: boolean;

  constructor(
    statusCode: ApiErrorStatus,
    message: string,
    errors: string[] = [],
    options: { cause?: unknown } = {}
  ) {
    super(message, options);
    this.name = "ApiError";
    this.statusCode = statusCode;
    this.errors = errors;
    this.isOperational = true;
    Error.captureStackTrace?.(this, ApiError);
  }

  toJSON(): ApiErrorBody {
    return { success: false, message: this.message, errors: this.errors };
  }

  static badRequest(message = "Bad request", errors: string[] = []): ApiError {
    return new ApiError(400, message, errors);
  }

  static unauthorized(message = "Authentication required", errors: string[] = []): ApiError {
    return new ApiError(401, message, errors);
  }

  static forbidden(message = "Forbidden", errors: string[] = []): ApiError {
    return new ApiError(403, message, errors);
  }

  static notFound(message = "Resource not found", errors: string[] = []): ApiError {
    return new ApiError(404, message, errors);
  }

  static conflict(message = "Conflict", errors: string[] = []): ApiError {
    return new ApiError(409, message, errors);
  }

  static internal(message = "Something went wrong", errors: string[] = [], options?: { cause?: unknown }): ApiError {
    return new ApiError(500, message, errors, options);
  }
}

/** Type guard that is safe across module instances (works for `instanceof`). */
export function isApiError(error: unknown): error is ApiError {
  return (
    error instanceof ApiError ||
    (typeof error === "object" &&
      error !== null &&
      (error as { name?: unknown }).name === "ApiError" &&
      typeof (error as { statusCode?: unknown }).statusCode === "number")
  );
}
