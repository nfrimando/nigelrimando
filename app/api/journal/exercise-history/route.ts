import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { sets } from "@/lib/schema";
import { eq, asc, and, gt, gte } from "drizzle-orm";

export type HistoryPoint = {
  date: string;
  topValue: number | null; // heaviest load that session (kg)
  topReps: number; // reps at that load; for bodyweight, best set
  volume: number; // Σ load × reps (kg); for bodyweight, Σ reps
  sets: number;
};

// GET /api/journal/exercise-history?exerciseId=&from= — one point per session.
export async function GET(req: NextRequest) {
  const id = Number(req.nextUrl.searchParams.get("exerciseId"));
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "exerciseId required" }, { status: 400 });
  const from = req.nextUrl.searchParams.get("from");

  const rows = await db
    .select({ date: sets.date, value: sets.value, actual: sets.actual, measure: sets.measure })
    .from(sets)
    .where(and(eq(sets.exerciseId, id), gt(sets.actual, 0), from ? gte(sets.date, from) : undefined))
    .orderBy(asc(sets.date), asc(sets.setNumber));

  const loaded = rows.some((r) => r.value != null && r.value > 0);
  const byDate = new Map<string, HistoryPoint>();
  for (const r of rows) {
    const reps = r.actual ?? 0;
    const load = r.value != null && r.value > 0 ? r.value * (r.measure === "lbs" ? 0.4536 : 1) : null;
    const p = byDate.get(r.date) ?? { date: r.date, topValue: null, topReps: 0, volume: 0, sets: 0 };
    p.sets += 1;
    if (loaded) {
      if (load != null) {
        p.volume += load * reps;
        if (p.topValue == null || load > p.topValue || (load === p.topValue && reps > p.topReps)) {
          p.topValue = load;
          p.topReps = reps;
        }
      }
    } else {
      p.volume += reps;
      p.topReps = Math.max(p.topReps, reps);
    }
    byDate.set(r.date, p);
  }

  const points = [...byDate.values()]
    .filter((p) => !loaded || p.topValue != null)
    .map((p) => ({ ...p, volume: Math.round(p.volume * 10) / 10 }));
  return NextResponse.json({ loaded, points });
}
