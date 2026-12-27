import { NextRequest, NextResponse } from "next/server";
import { asc, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { exercises, sets, workouts } from "@/lib/schema";
import { num, requireAuth } from "@/lib/workouts";

const unauthorized = () => NextResponse.json({ error: "Unauthorized" }, { status: 401 });

// GET /api/admin/workouts?page=1&limit=20 — newest first, with per-workout summaries
export async function GET(req: NextRequest) {
  if (!(await requireAuth())) return unauthorized();

  const { searchParams } = new URL(req.url);
  const page = Math.max(1, parseInt(searchParams.get("page") ?? "1"));
  const limit = Math.min(50, Math.max(1, parseInt(searchParams.get("limit") ?? "20")));

  const rows = await db
    .select({
      id: workouts.id,
      date: workouts.date,
      block: workouts.block,
      week: workouts.week,
      label: workouts.label,
      readiness: workouts.readiness,
      total: sql<number>`COUNT(*) OVER()`,
    })
    .from(workouts)
    .orderBy(desc(workouts.date), desc(workouts.id))
    .limit(limit)
    .offset((page - 1) * limit);

  const ids = rows.map((r) => r.id);
  const setRows = ids.length
    ? await db
        .select({
          workoutId: sets.workoutId,
          exerciseId: sets.exerciseId,
          name: exercises.name,
          exerciseOrder: sets.exerciseOrder,
          actual: sets.actual,
        })
        .from(sets)
        .innerJoin(exercises, eq(exercises.id, sets.exerciseId))
        .where(inArray(sets.workoutId, ids))
        .orderBy(asc(sets.exerciseOrder), asc(sets.setNumber))
    : [];

  const data = rows.map(({ total, ...w }) => {
    void total;
    const mine = setRows.filter((s) => s.workoutId === w.id);
    const names: string[] = [];
    for (const s of mine) if (!names.includes(s.name)) names.push(s.name);
    return {
      ...w,
      setCount: mine.length,
      loggedCount: mine.filter((s) => s.actual != null).length,
      exercises: names,
    };
  });

  const total = rows[0]?.total ?? 0;
  return NextResponse.json({ data, total, page, totalPages: Math.max(1, Math.ceil(total / limit)) });
}

// POST /api/admin/workouts — { date, block?, week?, label?, notes?, fromWorkoutId? }
// With fromWorkoutId, copies that workout's sets as a plan (actual = NULL).
export async function POST(req: NextRequest) {
  if (!(await requireAuth())) return unauthorized();

  const body = await req.json();
  const date: string | undefined = body.date;
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return NextResponse.json({ error: "Valid date required" }, { status: 400 });
  }

  const [workout] = await db
    .insert(workouts)
    .values({
      date,
      block: body.block ? String(body.block) : null,
      week: num(body.week),
      label: body.label || null,
      notes: body.notes || null,
    })
    .returning();

  const fromId = num(body.fromWorkoutId);
  if (fromId) {
    const source = await db
      .select()
      .from(sets)
      .where(eq(sets.workoutId, fromId))
      .orderBy(asc(sets.exerciseOrder), asc(sets.setNumber));
    if (source.length) {
      await db.insert(sets).values(
        source.map((s) => ({
          date,
          workoutId: workout.id,
          exerciseId: s.exerciseId,
          exerciseOrder: s.exerciseOrder,
          setNumber: s.setNumber,
          planned: s.planned ?? s.actual,
          actual: null,
          measure: s.measure,
          value: s.value,
          notes: s.notes,
        })),
      );
    }
  }

  return NextResponse.json(workout, { status: 201 });
}
