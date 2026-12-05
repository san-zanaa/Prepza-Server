import { z } from "zod";

/**
 * `PATCH /api/v1/users/me` body.
 *
 * `strictObject` so an attempt to change `email` (or any other protected
 * field) is rejected with a clear 400 instead of being silently dropped.
 * Unknown keys are never forwarded to Better Auth.
 */
export const updateProfileSchema = z
  .strictObject({
    name: z
      .string()
      .trim()
      .min(2, "name must be at least 2 characters")
      .max(100, "name must be at most 100 characters")
      .optional(),
    image: z
      .string()
      .trim()
      .max(2048, "image must be at most 2048 characters")
      .refine((value) => value === "" || /^https?:\/\//.test(value), {
        message: "image must be an http(s) URL",
      })
      .nullable()
      .optional(),
  })
  .refine((value) => value.name !== undefined || value.image !== undefined, {
    message: "Provide at least one field to update: name, image",
  });

export type UpdateProfileInput = z.infer<typeof updateProfileSchema>;
