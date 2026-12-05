import type { Response } from "express";

export interface ApiSuccessBody<T> {
  success: true;
  message: string;
  data: T | null;
}

/**
 * Single place where every successful response body is shaped, so the contract
 * `{ success, message, data }` cannot drift between routes.
 */
export class ApiResponse {
  static success<T>(
    res: Response,
    data: T | null = null,
    message = "Success",
    statusCode = 200
  ): Response<ApiSuccessBody<T>> {
    return res.status(statusCode).json({ success: true, message, data });
  }

  static created<T>(res: Response, data: T | null = null, message = "Created"): Response<ApiSuccessBody<T>> {
    return res.status(201).json({ success: true, message, data });
  }

  static noContent(res: Response): Response {
    return res.status(204).send();
  }
}
