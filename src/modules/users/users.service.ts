import type { User } from "better-auth";
import { auth } from "../../lib/auth.js";
import { ApiError } from "../../utils/ApiError.js";
import type { UpdateProfileInput } from "./users.schemas.js";

/** Public projection of a user — never leaks provider/account internals. */
export interface PublicUser {
  id: string;
  name: string;
  email: string;
  image: string | null;
  emailVerified: boolean;
  createdAt: Date | string;
  updatedAt: Date | string;
}

export function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    image: user.image ?? null,
    emailVerified: user.emailVerified,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

/**
 * Updates the signed-in user through Better Auth's `update-user` endpoint so
 * the change is written by the same code path the frontend uses (including
 * re-issuing the session cookie with the fresh user payload).
 */
export async function updateCurrentUser(
  headers: Headers,
  input: UpdateProfileInput
): Promise<PublicUser> {
  const body: Record<string, unknown> = {};
  if (input.name !== undefined) body.name = input.name;
  if (input.image !== undefined) body.image = input.image;

  if (Object.keys(body).length === 0) {
    throw ApiError.badRequest("No fields to update");
  }

  try {
    await auth.api.updateUser({ body, headers });
  } catch (error) {
    throw translateAuthError(error, "Could not update profile");
  }

  // update-user only returns `{ status: true }`, so re-read the session to
  // return the persisted user (the session cookie was refreshed too).
  const refreshed = await auth.api.getSession({ headers });
  if (!refreshed) {
    throw ApiError.unauthorized("Session is no longer valid");
  }
  return toPublicUser(refreshed.user);
}

/**
 * Maps Better Auth / driver failures onto our status codes without ever
 * forwarding the upstream message verbatim (it can contain SQL-ish detail).
 */
export function translateAuthError(error: unknown, fallback: string): ApiError {
  const status = (error as { status?: number; statusCode?: number } | null)?.status ??
    (error as { statusCode?: number } | null)?.statusCode;
  const body = (error as { body?: { message?: string } } | null)?.body?.message;
  const message = typeof body === "string" && body.length <= 200 ? body : fallback;

  if (status === 401) return ApiError.unauthorized(message);
  if (status === 403) return ApiError.forbidden(message);
  if (status === 404) return ApiError.notFound(message);
  if (status === 409) return ApiError.conflict(message);
  if (status === 400) return ApiError.badRequest(message);
  // Anything else is unexpected: ship our own generic text, keep the cause for
  // logs only.
  return ApiError.internal(fallback, [], { cause: error });
}
