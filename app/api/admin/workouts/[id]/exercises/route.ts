import { NextRequest, NextResponse } from "next/server";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { sets } from "@/lib/schema";
import { getWorkoutDetail, num, renumberWorkout, requireAuth } from "@/lib/workouts";

// Exercise-level operations within one workout.
type Ctx = { params: Promise<{ id: string }> };
const unauthorized = () => NextResponse.json({ error: "Unauthorized" }, { status: 401 });

async function respond(id: number) {
  const detail = await getWorkoutDetail(id);
  if (!detail) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(detail);
}

// PUT { exerciseIds: number[] } — reorder exercises
export async function PUT(req: NextRequest, { params }: Ctx) {
  if (!(await requireAuth())) return unauthorized();
  const id = Number((await params).id);
  const { exerciseIds } = (await req.json()) as { exerciseIds: number[] };
  if (!Array.isArray(exerciseIds) || exerciseIds.length === 0) {
    return NextResponse.json({ error: "exerciseIds required" }, { status: 400 });
  }
  const [first, ...rest] = exerciseIds.map((exId, i) =>
    db
      .update(sets)
      .set({ exerciseOrder: i + 1 })
      .where(and(eq(sets.workoutId, id), eq(sets.exerciseId, Number(exId)))),
  );
  await db.batch([first, ...rest]);
  return respond(id);
}

// PATCH { fromExerciseId, toExerciseId } — swap the exercise for all its sets
export async function PATCH(req: NextRequest, { params }: Ctx) {
  if (!(await requireAuth())) return unauthorized();
  const id = Number((await params).id);
  const body = await req.json();
  const from = num(body.fromExerciseId);
  const to = num(body.toExerciseId);
  if (!from || !to) return NextResponse.json({ error: "fromExerciseId and toExerciseId required" }, { status: 400 });

  await db
    .update(sets)
    .set({ exerciseId: to, updatedAt: sql`(unixepoch())` })
    .where(and(eq(sets.workoutId, id), eq(sets.exerciseId, from)));
  await renumberWorkout(id); // merges numbering if `to` was already in the workout
  return respond(id);
}

// DELETE ?exerciseId= — remove an exercise (all its sets) from the workout
export async function DELETE(req: NextRequest, { params }: Ctx) {
  if (!(await requireAuth())) return unauthorized();
  const id = Number((await params).id);
  const exerciseId = num(req.nextUrl.searchParams.get("exerciseId"));
  if (!exerciseId) return NextResponse.json({ error: "exerciseId required" }, { status: 400 });
  await db.delete(sets).where(and(eq(sets.workoutId, id), eq(sets.exerciseId, exerciseId)));
  await renumberWorkout(id);
  return respond(id);
}
