import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { persons, type Person } from "@/lib/schema";
import { asc, sql } from "drizzle-orm";
import { requireAuth, todayPH } from "@/lib/auth";
import { currentLabelsByPerson, type LabelTag } from "@/lib/people-db";

export type PersonWithMeta = Person & {
  labels: LabelTag[];
  interactions: number;
  lastInteraction: string | null;
  /** Interactions in the last 30 days, for "recent" pickers. */
  recent: number;
};

export async function GET(req: NextRequest) {
  if (!(await requireAuth())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const data = await db.select().from(persons).orderBy(asc(persons.name));
  if (new URL(req.url).searchParams.get("with") !== "meta") return NextResponse.json(data);

  const today = todayPH();
  const [labels, counts] = await Promise.all([
    currentLabelsByPerson(today),
    db.all<{ personId: number; n: number; last: string; recent: number }>(sql`
      SELECT person_id AS personId, COUNT(*) AS n, MAX(entry_date) AS last,
        SUM(entry_date >= date(${today}, '-30 days')) AS recent
      FROM interactions WHERE person_id IS NOT NULL GROUP BY person_id`),
  ]);
  const byId = new Map(counts.map((c) => [c.personId, c]));
  return NextResponse.json(
    data.map((p) => ({
      ...p,
      labels: labels.get(p.id) ?? [],
      interactions: byId.get(p.id)?.n ?? 0,
      lastInteraction: byId.get(p.id)?.last ?? null,
      recent: byId.get(p.id)?.recent ?? 0,
    })) satisfies PersonWithMeta[],
  );
}

export async function POST(req: NextRequest) {
  if (!(await requireAuth())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const { name, nickname, imageUrl } = body;

  if (!name?.trim()) {
    return NextResponse.json({ error: "Name is required" }, { status: 400 });
  }

  const [row] = await db
    .insert(persons)
    .values({
      name: name.trim(),
      nickname: nickname?.trim() || null,
      imageUrl: imageUrl?.trim() || null,
    })
    .returning();
  return NextResponse.json(row, { status: 201 });
}
