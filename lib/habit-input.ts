// Server-side normalisation of habit entry text (server only: reads the habit's key).
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { habits } from "@/lib/schema";
import { SHOPS_HABIT_KEY, canonicalShops } from "@/lib/habits";

/**
 * text_value to store. For milk tea it must be a JSON array of shops; it is lowercased, capped at the
 * count and collapsed to one shop when all cups match. Other habits keep it as a trimmed note.
 * Returns { error } for a milk tea value that isn't a string array.
 */
export async function habitTextValue(
  habitId: number,
  numericValue: number | null,
  textValue: unknown,
): Promise<{ value: string | null } | { error: string }> {
  const raw = typeof textValue === "string" ? textValue.trim() : "";
  if (!raw) return { value: null };

  const [habit] = await db.select({ key: habits.key }).from(habits).where(eq(habits.id, habitId));
  if (habit?.key !== SHOPS_HABIT_KEY) return { value: raw };

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { error: "Shops must be a JSON array" };
  }
  if (!Array.isArray(parsed) || !parsed.every((s) => typeof s === "string")) {
    return { error: "Shops must be a JSON array of strings" };
  }
  const shops = canonicalShops(parsed, numericValue);
  return { value: shops.length ? JSON.stringify(shops) : null };
}
