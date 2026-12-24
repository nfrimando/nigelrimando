import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { exercises, sets, workouts } from "@/lib/schema";
import { and, asc, eq, isNotNull } from "drizzle-orm";

export const dynamic = "force-dynamic";

// GET /api/journal/workout?id= — public: a workout's logged sets grouped by exercise.
export async function GET(req: NextRequest) {
  const id = Number(req.nextUrl.searchParams.get("id"));
  if (!Number.isInteger(id) || id <= 0) return NextResponse.json({ error: "id required" }, { status: 400 });

  const [workout] = await db
    .select({ id: workouts.id, date: workouts.date, label: workouts.label, block: workouts.block, week: workouts.week })
    .from(workouts)
    .where(eq(workouts.id, id));
  if (!workout) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const rows = await db
    .select({
      exerciseId: sets.exerciseId,
      name: exercises.name,
      type: exercises.type,
      group: exercises.primaryTarget,
      actual: sets.actual,
      value: sets.value,
      measure: sets.measure,
    })
    .from(sets)
    .innerJoin(exercises, eq(sets.exerciseId, exercises.id))
    .where(and(eq(sets.workoutId, id), isNotNull(sets.actual)))
    .orderBy(asc(sets.exerciseOrder), asc(sets.setNumber), asc(sets.id));

  const groups: {
    exerciseId: number;
    name: string;
    type: string;
    group: string;
    sets: { actual: number | null; value: number | null; measure: string | null }[];
  }[] = [];
  for (const r of rows) {
    let g = groups.find((x) => x.exerciseId === r.exerciseId);
    if (!g) {
      g = { exerciseId: r.exerciseId, name: r.name, type: r.type, group: r.group, sets: [] };
      groups.push(g);
    }
    g.sets.push({ actual: r.actual, value: r.value, measure: r.measure });
  }

  return NextResponse.json({ workout, exercises: groups });
}
