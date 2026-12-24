import { NextRequest, NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { sets, workouts } from "@/lib/schema";
import { num, requireAuth } from "@/lib/workouts";

// POST { workoutId, exerciseId, count?, planned?, actual?, measure?, value?, notes? }
//   or { workoutId, exerciseId, sets: [{ planned?, value?, measure?, notes? }, ...] }
// Appends `count` (default 1) identical sets — or the given list — of an exercise to a workout. If the
// exercise is already in the workout the sets go at its end; otherwise the
// exercise is added last. Returns the inserted rows.
export async function POST(req: NextRequest) {
  if (!(await requireAuth())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const workoutId = num(body.workoutId);
  const exerciseId = num(body.exerciseId);
  if (!workoutId || !exerciseId) {
    return NextResponse.json({ error: "workoutId and exerciseId required" }, { status: 400 });
  }

  const [workout] = await db.select().from(workouts).where(eq(workouts.id, workoutId));
  if (!workout) return NextResponse.json({ error: "Workout not found" }, { status: 404 });

  const [existing] = await db
    .select({
      order: sql<number | null>`MAX(CASE WHEN ${sets.exerciseId} = ${exerciseId} THEN ${sets.exerciseOrder} END)`,
      maxSet: sql<number | null>`MAX(CASE WHEN ${sets.exerciseId} = ${exerciseId} THEN ${sets.setNumber} END)`,
      maxOrder: sql<number | null>`MAX(${sets.exerciseOrder})`,
    })
    .from(sets)
    .where(eq(sets.workoutId, workoutId));

  const exerciseOrder = existing?.order ?? (existing?.maxOrder ?? 0) + 1;
  const startSet = (existing?.maxSet ?? 0) + 1;
  type SetInput = { planned?: unknown; actual?: unknown; value?: unknown; measure?: unknown; notes?: unknown };
  const inputs: SetInput[] = Array.isArray(body.sets) && body.sets.length
    ? body.sets.slice(0, 20)
    : Array.from({ length: Math.min(20, Math.max(1, num(body.count) ?? 1)) }, () => body);

  const rows = await db
    .insert(sets)
    .values(
      inputs.map((input, i) => {
        const value = num(input.value);
        return {
          date: workout.date,
          workoutId,
          exerciseId,
          exerciseOrder,
          setNumber: startSet + i,
          planned: num(input.planned),
          actual: num(input.actual),
          value,
          measure: value != null ? (typeof input.measure === "string" && input.measure) || "kg" : null,
          notes: typeof input.notes === "string" && input.notes ? input.notes : null,
        };
      }),
    )
    .returning();

  return NextResponse.json(rows, { status: 201 });
}

