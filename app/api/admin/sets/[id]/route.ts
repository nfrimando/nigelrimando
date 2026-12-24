import { NextRequest, NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { sets } from "@/lib/schema";
import { num, renumberWorkout, requireAuth } from "@/lib/workouts";

type Ctx = { params: Promise<{ id: string }> };

// PATCH { planned?, actual?, value?, measure?, notes? } — per-set fields only.
// Date/block/week live on the workout; ordering goes through the workout routes.
export async function PATCH(req: NextRequest, { params }: Ctx) {
  if (!(await requireAuth())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const id = Number((await params).id);
  const body = await req.json();

  const fields: Record<string, unknown> = { updatedAt: sql`(unixepoch())` };
  if (body.planned !== undefined) fields.planned = num(body.planned);
  if (body.actual !== undefined) fields.actual = num(body.actual);
  if (body.value !== undefined) {
    fields.value = num(body.value);
    // No load → no unit; a load without an explicit unit defaults to kg.
    if (fields.value == null) fields.measure = null;
    else if (body.measure === undefined) fields.measure = sql`COALESCE(${sets.measure}, 'kg')`;
  }
  if (body.measure !== undefined && fields.value !== null) fields.measure = body.measure || null;
  if (body.notes !== undefined) fields.notes = body.notes || null;

  const [row] = await db.update(sets).set(fields).where(eq(sets.id, id)).returning();
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(row);
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  if (!(await requireAuth())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const id = Number((await params).id);
  const [row] = await db.delete(sets).where(eq(sets.id, id)).returning({ workoutId: sets.workoutId });
  if (row?.workoutId) await renumberWorkout(row.workoutId);
  return NextResponse.json({ ok: true });
}
