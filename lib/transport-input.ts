// Server-side validation for transport and charge payloads from the admin.
import { num } from "@/lib/auth";
import type { NewCharge, NewTransport } from "@/lib/schema";
import { CHARGE_ITEMS, isMode, isTime, MODE_META, tripMinutes } from "@/lib/transports";

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

export function parseTrip(body: Record<string, unknown>): Result<Omit<NewTransport, "source">> {
  if (!isDate(body.date)) return { ok: false, error: "Date is required (YYYY-MM-DD)." };
  if (!isMode(body.mode)) return { ok: false, error: "Pick a mode." };
  const startTime = str(body.startTime);
  const endTime = str(body.endTime);
  if (startTime && !isTime(startTime)) return { ok: false, error: "Start time must be HH:MM." };
  if (endTime && !isTime(endTime)) return { ok: false, error: "End time must be HH:MM." };
  if (startTime && endTime && tripMinutes(startTime, endTime) == null)
    return { ok: false, error: "End time must be after start time." };
  const cost = num(body.cost);
  if (cost != null && cost < 0) return { ok: false, error: "Cost can't be negative." };
  const meta = MODE_META[body.mode];
  return {
    ok: true,
    value: {
      date: body.date,
      mode: body.mode,
      startTime,
      endTime,
      provider: meta.asksProvider ? str(body.provider) : null,
      driverPersonId: meta.asksDriver ? num(body.driverPersonId) : null,
      origin: str(body.origin),
      destination: str(body.destination),
      cost,
      notes: str(body.notes),
      videoUrl: str(body.videoUrl),
    },
  };
}

export function parseCharge(body: Record<string, unknown>): Result<Omit<NewCharge, "source">> {
  if (!isDate(body.date)) return { ok: false, error: "Date is required (YYYY-MM-DD)." };
  if (!(CHARGE_ITEMS as readonly unknown[]).includes(body.item)) return { ok: false, error: "Pick ebike or helmet." };
  const time = str(body.time);
  if (time && !isTime(time)) return { ok: false, error: "Time must be HH:MM." };
  // Only the ebike shows bars; helmet levels go in notes as free text.
  const bars = body.item === "ebike" ? num(body.barsBefore) : null;
  if (bars != null && (!Number.isInteger(bars) || bars < 0 || bars > 5))
    return { ok: false, error: "Bars must be 0–5." };
  return {
    ok: true,
    value: { date: body.date, item: body.item as NewCharge["item"], time, barsBefore: bars, notes: str(body.notes) },
  };
}
