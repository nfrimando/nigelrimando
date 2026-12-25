import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { interactions, persons } from "@/lib/schema";
import { and, desc, eq, gte, lte, min } from "drizzle-orm";
import { requireAuth } from "@/lib/auth";
import { parseInteraction } from "@/lib/interaction-input";
import { labelsForInteractionsBetween, type LabelTag } from "@/lib/people-db";

const selectedFields = {
  id: interactions.id,
  entryDate: interactions.entryDate,
  personId: interactions.personId,
  personName: persons.name,
  personNickname: persons.nickname,
  personImageUrl: persons.imageUrl,
  note: interactions.note,
  sentiment: interactions.sentiment,
  createdAt: interactions.createdAt,
};

export type InteractionRow = {
  id: number;
  entryDate: string;
  personId: number | null;
  personName: string | null;
  personNickname: string | null;
  personImageUrl: string | null;
  note: string | null;
  sentiment: number | null;
  createdAt: number;
  /** Labels the person held on entryDate. */
  labels: LabelTag[];
};

const isDate = (v: string | undefined): v is string => !!v && /^\d{4}-\d{2}-\d{2}$/.test(v);

/** Every interaction in [from, to] (no pagination) plus the earliest date on record. */
export async function GET(req: NextRequest) {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const from = searchParams.get("from")?.trim();
  const to = searchParams.get("to")?.trim();
  if (!isDate(from) || !isDate(to)) return NextResponse.json({ error: "from and to are required (YYYY-MM-DD)" }, { status: 400 });

  const [rows, [{ earliestDate }], labels] = await Promise.all([
    db
      .select(selectedFields)
      .from(interactions)
      .leftJoin(persons, eq(interactions.personId, persons.id))
      .where(and(gte(interactions.entryDate, from), lte(interactions.entryDate, to)))
      .orderBy(desc(interactions.entryDate), desc(interactions.createdAt), desc(interactions.id))
      .limit(3000),
    db.select({ earliestDate: min(interactions.entryDate) }).from(interactions),
    labelsForInteractionsBetween(from, to),
  ]);

  const data: InteractionRow[] = rows.map((r) => ({ ...r, labels: labels.get(r.id) ?? [] }));
  return NextResponse.json({ data, from, to, earliestDate });
}

/** Body: { interactions: [{ entryDate, personId, sentiment, note }, ...] } or a single row. */
export async function POST(req: NextRequest) {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await req.json();
  const input: Record<string, unknown>[] = Array.isArray(body.interactions) ? body.interactions : [body];
  if (input.length === 0) return NextResponse.json({ error: "Nothing to add." }, { status: 400 });

  const values = [];
  for (const row of input) {
    const parsed = parseInteraction(row);
    if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });
    values.push({ ...parsed.value, source: "webapp" as const });
  }

  const created = await db.insert(interactions).values(values).returning();
  return NextResponse.json(created, { status: 201 });
}
