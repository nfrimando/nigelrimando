import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { requireAuth } from "@/lib/auth";
import { db } from "@/lib/db";
import { padelMatches, padelSets, PADEL_MATCH_TYPES } from "@/lib/schema";
import { lineupToColumns, parseLineup, parseSetFields } from "@/lib/padel";

/**
 * Create a match together with its first set (a match never exists without sets).
 * Body: { date, type?, lineup: { mySide, partnerId, opponentLeft, opponentRight }, set: { gamesWon, gamesLost, ... } }
 */
export async function POST(req: NextRequest) {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const body = await req.json();

  const date = typeof body.date === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? body.date : null;
  const type = PADEL_MATCH_TYPES.includes(body.type) ? body.type : "friendly";
  const lineup = parseLineup(body.lineup);
  const set = parseSetFields(body.set ?? {});
  if (!date || !lineup || "error" in set || set.gamesWon == null || set.gamesLost == null) {
    const msg = !date ? "Bad date" : !lineup ? "Need four different players" : "error" in set ? set.error : "Score required";
    return NextResponse.json({ error: msg }, { status: 400 });
  }

  // One transaction: the set takes the match id via last_insert_rowid().
  const [, inserted] = await db.batch([
    db.insert(padelMatches).values({ type }),
    db
      .insert(padelSets)
      .values({
        date,
        matchId: sql`last_insert_rowid()`,
        setNumber: 1,
        ...lineupToColumns(lineup),
        gamesWon: set.gamesWon,
        gamesLost: set.gamesLost,
        format: set.format ?? null,
        venue: set.venue ?? null,
        courtNumber: set.courtNumber ?? null,
        videoUrl: set.videoUrl ?? null,
        notes: set.notes ?? null,
      })
      .returning(),
  ]);
  return NextResponse.json({ matchId: inserted[0].matchId, type, set: inserted[0] }, { status: 201 });
}
