import { NextRequest, NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { requireAuth } from "@/lib/auth";
import { db } from "@/lib/db";
import { padelMatches, padelSets, PADEL_MATCH_TYPES } from "@/lib/schema";
import { MY_PERSON_ID } from "@/lib/padel";

/**
 * Match-level edits, applied to every set of the match:
 *   { type }                 friendly | competitive
 *   { notes }
 *   { swapSides: true }      I swap court sides with my partner
 *   { swapOpponents: true }  opponents swap sides
 *   { replace: { from, to } } put `to` wherever `from` played; if `to` is already
 *                            in the match the two trade places
 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const id = Number((await params).id);
  const body = await req.json();
  const where = eq(padelSets.matchId, id);
  const touched = sql`(unixepoch())`;

  if (body.type !== undefined || body.notes !== undefined) {
    if (body.type !== undefined && !PADEL_MATCH_TYPES.includes(body.type)) {
      return NextResponse.json({ error: "Bad type" }, { status: 400 });
    }
    await db
      .update(padelMatches)
      .set({
        ...(body.type !== undefined ? { type: body.type } : {}),
        ...(body.notes !== undefined ? { notes: String(body.notes).trim() || null } : {}),
        updatedAt: touched,
      })
      .where(eq(padelMatches.id, id));
  }

  if (body.swapSides) {
    await db
      .update(padelSets)
      .set({ teammateLeft: sql`teammate_right`, teammateRight: sql`teammate_left`, updatedAt: touched })
      .where(where);
  }
  if (body.swapOpponents) {
    await db
      .update(padelSets)
      .set({ opponentLeft: sql`opponent_right`, opponentRight: sql`opponent_left`, updatedAt: touched })
      .where(where);
  }

  if (body.replace) {
    const from = Number(body.replace.from);
    const to = Number(body.replace.to);
    if (!Number.isInteger(from) || !Number.isInteger(to) || from === to || from === MY_PERSON_ID || to === MY_PERSON_ID) {
      return NextResponse.json({ error: "Bad replacement" }, { status: 400 });
    }
    const swap = (col: string) =>
      sql.raw(`CASE ${col} WHEN ${from} THEN ${to} WHEN ${to} THEN ${from} ELSE ${col} END`);
    await db
      .update(padelSets)
      .set({
        teammateLeft: swap("teammate_left"),
        teammateRight: swap("teammate_right"),
        opponentLeft: swap("opponent_left"),
        opponentRight: swap("opponent_right"),
        updatedAt: touched,
      })
      .where(where);
  }

  return NextResponse.json({ ok: true });
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const id = Number((await params).id);
  await db.batch([
    db.delete(padelSets).where(eq(padelSets.matchId, id)),
    db.delete(padelMatches).where(eq(padelMatches.id, id)),
  ]);
  return NextResponse.json({ ok: true });
}
