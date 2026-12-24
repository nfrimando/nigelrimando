import { getIronSession } from "iron-session";
import { cookies } from "next/headers";
import { and, asc, eq, inArray, isNotNull, lte, ne, sql } from "drizzle-orm";
import { sessionOptions, SessionData } from "@/lib/session";
import { db } from "@/lib/db";
import { exercises, sets, workouts } from "@/lib/schema";

export async function requireAuth() {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  return session.isLoggedIn ? session : null;
}

export function todayPH(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
}

/** Parse a numeric form value: "" / null / undefined → null. */
export function num(v: unknown): number | null {
  if (v === "" || v === null || v === undefined) return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/**
 * Re-derive exercise_order (1..n, keeping the current relative order) and
 * set_number (1..n per exercise) for every set in a workout. Call after any
 * insert/delete/reorder so numbering never has gaps.
 */
export async function renumberWorkout(workoutId: number) {
  await db.run(sql`
    WITH ex AS (
      SELECT exercise_id, MIN(COALESCE(exercise_order, 1e9)) AS o, MIN(id) AS mid
      FROM sets WHERE workout_id = ${workoutId} GROUP BY exercise_id),
    exr AS (
      SELECT exercise_id, row_number() OVER (ORDER BY o, mid) AS eo FROM ex),
    n AS (
      SELECT s.id, exr.eo,
        row_number() OVER (PARTITION BY s.exercise_id ORDER BY COALESCE(s.set_number, 1e9), s.id) AS sn
      FROM sets s JOIN exr ON exr.exercise_id = s.exercise_id
      WHERE s.workout_id = ${workoutId})
    UPDATE sets SET exercise_order = n.eo, set_number = n.sn
    FROM n WHERE n.id = sets.id`);
}

export type LastSet = {
  exerciseId: number;
  date: string;
  setNumber: number | null;
  planned: number | null;
  actual: number | null;
  value: number | null;
  measure: string | null;
  notes: string | null;
};

/** For each exercise, the logged sets from the most recent other session on or before `onOrBefore`. */
export async function lastSessionSets(
  exerciseIds: number[],
  onOrBefore: string,
  excludeWorkoutId?: number,
): Promise<LastSet[]> {
  if (exerciseIds.length === 0) return [];
  const conds = [
    inArray(sets.exerciseId, exerciseIds),
    isNotNull(sets.actual),
    lte(sets.date, onOrBefore),
  ];
  if (excludeWorkoutId) conds.push(ne(sets.workoutId, excludeWorkoutId));

  const latest = db
    .select({
      exId: sql<number>`${sets.exerciseId}`.as("ex_id"),
      d: sql<string>`MAX(${sets.date})`.as("d"),
    })
    .from(sets)
    .where(and(...conds))
    .groupBy(sets.exerciseId)
    .as("latest");

  return db
    .select({
      exerciseId: sets.exerciseId,
      date: sets.date,
      setNumber: sets.setNumber,
      planned: sets.planned,
      actual: sets.actual,
      value: sets.value,
      measure: sets.measure,
      notes: sets.notes,
    })
    .from(sets)
    .innerJoin(latest, and(eq(latest.exId, sets.exerciseId), eq(latest.d, sets.date)))
    .where(and(isNotNull(sets.actual), excludeWorkoutId ? ne(sets.workoutId, excludeWorkoutId) : undefined))
    .orderBy(asc(sets.exerciseId), asc(sets.setNumber), asc(sets.id));
}

export async function getWorkoutDetail(id: number) {
  const [workout] = await db.select().from(workouts).where(eq(workouts.id, id));
  if (!workout) return null;

  const rows = await db
    .select({
      id: sets.id,
      exerciseId: sets.exerciseId,
      exerciseName: exercises.name,
      exerciseType: exercises.type,
      exerciseOrder: sets.exerciseOrder,
      setNumber: sets.setNumber,
      planned: sets.planned,
      actual: sets.actual,
      value: sets.value,
      measure: sets.measure,
      notes: sets.notes,
    })
    .from(sets)
    .innerJoin(exercises, eq(exercises.id, sets.exerciseId))
    .where(eq(sets.workoutId, id))
    .orderBy(asc(sets.exerciseOrder), asc(sets.setNumber), asc(sets.id));

  const exerciseIds = [...new Set(rows.map((r) => r.exerciseId))];
  const previous = await lastSessionSets(exerciseIds, workout.date, id);

  return { workout, sets: rows, previous };
}

export type WorkoutDetail = NonNullable<Awaited<ReturnType<typeof getWorkoutDetail>>>;
export type WorkoutSetRow = WorkoutDetail["sets"][number];
