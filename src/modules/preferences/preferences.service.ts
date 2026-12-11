import type { Collection, Document } from "mongodb";
import { getDb } from "../../config/database.js";
import {
  PREFERENCE_DEFAULTS,
  type Preferences,
  type UpdatePreferencesInput,
} from "./preferences.schemas.js";

const COLLECTION_NAME = "user_preferences";

interface PreferenceDoc extends Document {
  _id: string;
  language: Preferences["language"];
  theme: Preferences["theme"];
  fontSize: Preferences["fontSize"];
  createdAt: Date;
  updatedAt: Date;
}

function collection(): Collection<PreferenceDoc> {
  return getDb().collection<PreferenceDoc>(COLLECTION_NAME);
}

function withDefaults(doc: Partial<PreferenceDoc> | null | undefined): Preferences {
  return {
    language: doc?.language ?? PREFERENCE_DEFAULTS.language,
    theme: doc?.theme ?? PREFERENCE_DEFAULTS.theme,
    fontSize: doc?.fontSize ?? PREFERENCE_DEFAULTS.fontSize,
  };
}

/**
 * Reads a user's preferences, falling back to defaults when the document does
 * not exist yet — GET must never 404 for a signed-in user.
 */
export async function getPreferences(userId: string): Promise<Preferences> {
  const doc = await collection().findOne({ _id: userId });
  return withDefaults(doc);
}

/**
 * Partial update with upsert, so the first PATCH creates the document.
 * Only the supplied keys are written; omitted keys keep their stored value.
 */
export async function updatePreferences(
  userId: string,
  input: UpdatePreferencesInput
): Promise<Preferences> {
  const now = new Date();
  const sets: Record<string, unknown> = { updatedAt: now };
  if (input.language !== undefined) sets.language = input.language;
  if (input.theme !== undefined) sets.theme = input.theme;
  if (input.fontSize !== undefined) sets.fontSize = input.fontSize;

  // `$setOnInsert` must not repeat a path that already appears in `$set` —
  // MongoDB rejects the update with "path would create a conflict".
  const setOnInsert: Record<string, unknown> = { createdAt: now };
  for (const [key, value] of Object.entries(PREFERENCE_DEFAULTS)) {
    if (!(key in sets)) setOnInsert[key] = value;
  }

  const result = await collection().findOneAndUpdate(
    { _id: userId },
    { $set: sets, $setOnInsert: setOnInsert },
    { returnDocument: "after", upsert: true }
  );

  return withDefaults(result ?? undefined);
}
