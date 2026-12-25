import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { personLabels, relationshipLabels } from "@/lib/schema";
import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { requireAuth } from "@/lib/auth";
import { dayBefore, groupPath } from "@/lib/people";
import { loadGroupMap } from "@/lib/people-db";

type Ctx = { params: Promise<{ id: string }> };
const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);

export type PersonLabelSpan = {
  id: number;
  labelId: number;
  name: string;
  category: string;
  since: string | null;
  until: string | null;
};

async function spansFor(personId: number): Promise<PersonLabelSpan[]> {
  const [groups, rows] = await Promise.all([loadGroupMap(), spansQuery(personId)]);
  return rows.map((r) => ({ ...r, name: groupPath(groups, r.labelId) }));
}

function spansQuery(personId: number) {
  return db
    .select({
      id: personLabels.id,
      labelId: personLabels.labelId,
      name: relationshipLabels.name,
      category: relationshipLabels.category,
      since: personLabels.since,
      until: personLabels.until,
    })
    .from(personLabels)
    .innerJoin(relationshipLabels, eq(personLabels.labelId, relationshipLabels.id))
    .where(eq(personLabels.personId, personId))
    .orderBy(sql`${personLabels.until} IS NOT NULL`, asc(relationshipLabels.sortOrder), sql`${personLabels.since} NULLS FIRST`);
}

export async function GET(_req: NextRequest, { params }: Ctx) {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  return NextResponse.json(await spansFor(Number(id)));
}

/**
 * Give a person a label from `since` (null = always). `endLabelIds` ends those labels'
 * open spans the day before — the "changed to" shortcut. Returns the person's spans.
 */
export async function POST(req: NextRequest, { params }: Ctx) {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const personId = Number((await params).id);
  const { labelId, since, endLabelIds } = await req.json();
  if (!Number.isInteger(labelId)) return NextResponse.json({ error: "Pick a label." }, { status: 400 });
  if (since != null && !isDate(since)) return NextResponse.json({ error: "Since must be YYYY-MM-DD." }, { status: 400 });
  const ends: number[] = Array.isArray(endLabelIds) ? endLabelIds.filter(Number.isInteger) : [];
  if (ends.length && !since) return NextResponse.json({ error: "A change needs a date." }, { status: 400 });

  const [open] = await db
    .select({ id: personLabels.id })
    .from(personLabels)
    .where(and(eq(personLabels.personId, personId), eq(personLabels.labelId, labelId), isNull(personLabels.until)));
  if (open) return NextResponse.json({ error: "They already have that label." }, { status: 409 });

  const insert = db.insert(personLabels).values({ personId, labelId, since: since ?? null });
  if (ends.length) {
    await db.batch([
      db
        .update(personLabels)
        .set({ until: dayBefore(since), updatedAt: sql`(unixepoch())` })
        .where(and(eq(personLabels.personId, personId), inArray(personLabels.labelId, ends), isNull(personLabels.until))),
      insert,
    ]);
  } else {
    await insert;
  }
  return NextResponse.json(await spansFor(personId), { status: 201 });
}
