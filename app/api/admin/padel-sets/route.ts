import { NextRequest, NextResponse } from "next/server";
import { desc, eq, sql } from "drizzle-orm";
import { requireAuth } from "@/lib/auth";
import { db } from "@/lib/db";
import { padelSets } from "@/lib/schema";
import { parseSetFields } from "@/lib/padel";

/**
 * Add a set to an existing match. Date and lineup are copied from the match's
 * last set (who plays is match-level); set_number is the next free one. swapUs / swapThem switch
 * court sides relative to the last set.
 * Body: { matchId, gamesWon, gamesLost, swapUs?, swapThem?, format?, venue?, courtNumber?, videoUrl?, notes? }
 */
export async function POST(req: NextRequest) {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json();
  const matchId = Number(body.matchId);
  const fields = parseSetFields(body);
  if (!Number.isInteger(matchId)) return NextResponse.json({ error: "matchId required" }, { status: 400 });
  if ("error" in fields) return NextResponse.json(fields, { status: 400 });
  if (fields.gamesWon == null || fields.gamesLost == null) {
    return NextResponse.json({ error: "Score required" }, { status: 400 });
  }

  const [last] = await db
    .select()
    .from(padelSets)
    .where(eq(padelSets.matchId, matchId))
    .orderBy(desc(padelSets.setNumber))
    .limit(1);
  if (!last) return NextResponse.json({ error: "Match not found" }, { status: 404 });

  // Same four people, sides switched since the last set: still the same match.
  const swapUs = body.swapUs === true;
  const swapThem = body.swapThem === true;

  const [row] = await db
    .insert(padelSets)
    .values({
      date: last.date,
      matchId,
      setNumber: sql`(SELECT COALESCE(MAX(set_number), 0) + 1 FROM padel_sets WHERE match_id = ${matchId})`,
      teammateLeft: swapUs ? last.teammateRight : last.teammateLeft,
      teammateRight: swapUs ? last.teammateLeft : last.teammateRight,
      opponentLeft: swapThem ? last.opponentRight : last.opponentLeft,
      opponentRight: swapThem ? last.opponentLeft : last.opponentRight,
      gamesWon: fields.gamesWon,
      gamesLost: fields.gamesLost,
      format: fields.format !== undefined ? fields.format : last.format,
      venue: fields.venue !== undefined ? fields.venue : last.venue,
      courtNumber: fields.courtNumber !== undefined ? fields.courtNumber : last.courtNumber,
      videoUrl: fields.videoUrl ?? null,
      notes: fields.notes ?? null,
    })
    .returning();
  return NextResponse.json(row, { status: 201 });
}
