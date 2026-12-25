import { NextRequest, NextResponse } from "next/server";
import { count, eq, sql } from "drizzle-orm";
import { requireAuth } from "@/lib/auth";
import { db } from "@/lib/db";
import { padelMatches, padelSets } from "@/lib/schema";
import { parseSetFields, renumberMatch } from "@/lib/padel";

/**
 * Per-set fields, plus { swapUs: true } / { swapThem: true } to switch court sides for this set only.
 * Who plays is match-level; date is day-level.
 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const id = Number((await params).id);
  const body = await req.json();
  const fields = parseSetFields(body);
  if ("error" in fields) return NextResponse.json(fields, { status: 400 });

  const [row] = await db
    .update(padelSets)
    .set({
      ...fields,
      ...(body.swapUs === true ? { teammateLeft: sql`teammate_right`, teammateRight: sql`teammate_left` } : {}),
      ...(body.swapThem === true ? { opponentLeft: sql`opponent_right`, opponentRight: sql`opponent_left` } : {}),
      updatedAt: sql`(unixepoch())`,
    })
    .where(eq(padelSets.id, id))
    .returning();
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(row);
}

/** Delete a set; renumber the rest of its match, or drop the match if it was the last set. */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const id = Number((await params).id);
  const [row] = await db.delete(padelSets).where(eq(padelSets.id, id)).returning({ matchId: padelSets.matchId });
  if (!row) return NextResponse.json({ ok: true });

  const [{ n }] = await db.select({ n: count() }).from(padelSets).where(eq(padelSets.matchId, row.matchId));
  if (n === 0) await db.delete(padelMatches).where(eq(padelMatches.id, row.matchId));
  else await renumberMatch(row.matchId);
  return NextResponse.json({ ok: true, matchDeleted: n === 0 });
}
