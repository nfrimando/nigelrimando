import { NextRequest, NextResponse } from "next/server";
import { and, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { sets, workouts } from "@/lib/schema";
import { getWorkoutDetail, num, requireAuth } from "@/lib/workouts";
import { READINESS } from "@/lib/readiness";

type Ctx = { params: Promise<{ id: string }> };
const unauthorized = () => NextResponse.json({ error: "Unauthorized" }, { status: 401 });

export async function GET(_req: NextRequest, { params }: Ctx) {
  if (!(await requireAuth())) return unauthorized();
  const detail = await getWorkoutDetail(Number((await params).id));
  if (!detail) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(detail);
}

// PATCH — header fields { date, block, week, label, notes, readiness } and/or { markAllDone: true }
export async function PATCH(req: NextRequest, { params }: Ctx) {
  if (!(await requireAuth())) return unauthorized();
  const id = Number((await params).id);
  const body = await req.json();

  const fields: Record<string, unknown> = {};
  if (body.date !== undefined) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(body.date)) {
      return NextResponse.json({ error: "Invalid date" }, { status: 400 });
    }
    fields.date = body.date;
  }
  if (body.block !== undefined) fields.block = body.block === "" || body.block === null ? null : String(body.block);
  if (body.week !== undefined) fields.week = num(body.week);
  if (body.label !== undefined) fields.label = body.label || null;
  if (body.notes !== undefined) fields.notes = body.notes || null;
  if (body.readiness !== undefined) {
    if (body.readiness !== null && !READINESS.includes(body.readiness)) {
      return NextResponse.json({ error: "Invalid readiness" }, { status: 400 });
    }
    fields.readiness = body.readiness;
  }

  if (Object.keys(fields).length) {
    await db.update(workouts).set({ ...fields, updatedAt: sql`(unixepoch())` }).where(eq(workouts.id, id));
    if (fields.date) {
      // sets.date mirrors workouts.date
      await db.update(sets).set({ date: fields.date as string, updatedAt: sql`(unixepoch())` }).where(eq(sets.workoutId, id));
    }
  }

  if (body.markAllDone) {
    await db
      .update(sets)
      .set({ actual: sql`${sets.planned}`, updatedAt: sql`(unixepoch())` })
      .where(and(eq(sets.workoutId, id), isNull(sets.actual), isNotNull(sets.planned)));
  }

  const detail = await getWorkoutDetail(id);
  if (!detail) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(detail);
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  if (!(await requireAuth())) return unauthorized();
  const id = Number((await params).id);
  await db.batch([
    db.delete(sets).where(eq(sets.workoutId, id)),
    db.delete(workouts).where(eq(workouts.id, id)),
  ]);
  return NextResponse.json({ ok: true });
}
