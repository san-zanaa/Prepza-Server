import { z } from "zod";

export const LANGUAGE_VALUES = ["en", "bn"] as const;
export const THEME_VALUES = ["light", "dark", "system"] as const;
export const FONT_SIZE_VALUES = ["normal", "large"] as const;

/** Defaults applied when a user has never saved a preference. */
export const PREFERENCE_DEFAULTS = {
  language: "en",
  theme: "system",
  fontSize: "normal",
} as const;

export const languageSchema = z.enum(LANGUAGE_VALUES);
export const themeSchema = z.enum(THEME_VALUES);
export const fontSizeSchema = z.enum(FONT_SIZE_VALUES);

/** Full preference set — used for GET responses. */
export const preferencesSchema = z.object({
  language: languageSchema,
  theme: themeSchema,
  fontSize: fontSizeSchema,
});

/**
 * PATCH body: every field optional, at least one required.
 * `z.object` (not strict) strips unknown keys so a client cannot write junk
 * into the collection.
 */
export const updatePreferencesSchema = z
  .object({
    language: languageSchema.optional(),
    theme: themeSchema.optional(),
    fontSize: fontSizeSchema.optional(),
  })
  .refine(
    (value) => value.language !== undefined || value.theme !== undefined || value.fontSize !== undefined,
    { message: "Provide at least one preference to update: language, theme, fontSize" }
  );

export type Preferences = z.infer<typeof preferencesSchema>;
export type UpdatePreferencesInput = z.infer<typeof updatePreferencesSchema>;
