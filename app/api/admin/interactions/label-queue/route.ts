import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth, todayPH } from "@/lib/auth";
import { sql } from "drizzle-orm";

export type QueuePerson = {
  id: number;
  name: string;
  nickname: string | null;
  imageUrl: string | null;
  interactions: number;
  lastInteraction: string;
  inPadel: boolean;
};

export type LabelQueue = {
  people: QueuePerson[];
  unlabelled: number;
  /** People I've interacted with at all. */
  total: number;
  /** Share of all interactions that carry at least one label on their date. */
  labelledShare: number;
};

/** People I've interacted with who have no label today, most-seen first. */
export async function GET() {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const today = todayPH();

  const [people, [shares]] = await Promise.all([
    db.all<Omit<QueuePerson, "inPadel"> & { inPadel: number }>(sql`
      SELECT p.id, p.name, p.nickname, p.image_url AS imageUrl,
        COUNT(i.id) AS interactions, MAX(i.entry_date) AS lastInteraction,
        EXISTS (SELECT 1 FROM padel_sets s WHERE p.id IN (s.teammate_left, s.teammate_right, s.opponent_left, s.opponent_right)) AS inPadel
      FROM persons p JOIN interactions i ON i.person_id = p.id
      GROUP BY p.id
      HAVING NOT EXISTS (
        SELECT 1 FROM person_labels pl WHERE pl.person_id = p.id
          AND (pl.since IS NULL OR pl.since <= ${today}) AND (pl.until IS NULL OR pl.until >= ${today}))
      ORDER BY interactions DESC, lastInteraction DESC`),
    db.all<{ total: number; labelled: number; people: number }>(sql`
      SELECT (SELECT COUNT(*) FROM interactions WHERE person_id IS NOT NULL) AS total,
        (SELECT COUNT(DISTINCT interaction_id) FROM interaction_labels) AS labelled,
        (SELECT COUNT(DISTINCT person_id) FROM interactions WHERE person_id IS NOT NULL) AS people`),
  ]);

  return NextResponse.json({
    people: people.map((p) => ({ ...p, inPadel: !!p.inPadel })),
    unlabelled: people.length,
    total: shares.people,
    labelledShare: shares.total ? shares.labelled / shares.total : 0,
  } satisfies LabelQueue);
}
