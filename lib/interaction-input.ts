// Server-side validation for interaction payloads.
import { isSentiment } from "@/lib/people";

const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

export type InteractionInput = { entryDate: string; personId: number | null; note: string | null; sentiment: number | null };

export function parseInteraction(body: Record<string, unknown>): { ok: true; value: InteractionInput } | { ok: false; error: string } {
  const entryDate = typeof body.entryDate === "string" ? body.entryDate.trim() : body.entryDate;
  if (!isDate(entryDate)) return { ok: false, error: "Date is required (YYYY-MM-DD)." };
  const personId = body.personId === "" || body.personId == null ? null : Number(body.personId);
  if (personId != null && !Number.isInteger(personId)) return { ok: false, error: "Unknown person." };
  const note = typeof body.note === "string" && body.note.trim() ? body.note.trim() : null;
  if (personId == null && !note) return { ok: false, error: "Pick a person (or write a note)." };
  const raw = body.sentiment === "" || body.sentiment == null ? null : Number(body.sentiment);
  if (raw != null && !isSentiment(raw)) return { ok: false, error: "Sentiment must be −2 to +2." };
  return { ok: true, value: { entryDate, personId, note, sentiment: raw } };
}
