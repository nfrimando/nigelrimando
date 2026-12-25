// Server-side people/label loaders (DB access). Pure helpers live in lib/people.ts.
import { db } from "@/lib/db";
import { personLabels, relationshipLabels } from "@/lib/schema";
import { asc, eq, sql } from "drizzle-orm";
import { labelsAt } from "@/lib/people";

export type LabelTag = { labelId: number; name: string; category: string };

/** Labels true on each interaction's own date, keyed by interaction id (via the interaction_labels view). */
export async function labelsForInteractionsBetween(from: string, to: string): Promise<Map<number, LabelTag[]>> {
  const rows = await db.all<{ interactionId: number; labelId: number; name: string; category: string }>(sql`
    SELECT il.interaction_id AS interactionId, il.label_id AS labelId, il.label AS name, il.category
    FROM interaction_labels il
    JOIN relationship_labels l ON l.id = il.label_id
    WHERE il.entry_date >= ${from} AND il.entry_date <= ${to}
    ORDER BY l.sort_order, l.name`);
  const out = new Map<number, LabelTag[]>();
  for (const r of rows) {
    const list = out.get(r.interactionId) ?? [];
    list.push({ labelId: r.labelId, name: r.name, category: r.category });
    out.set(r.interactionId, list);
  }
  return out;
}

/** Every label span, joined to its label, for all people (small table). */
export async function loadAllSpans() {
  return db
    .select({
      id: personLabels.id,
      personId: personLabels.personId,
      labelId: personLabels.labelId,
      since: personLabels.since,
      until: personLabels.until,
      name: relationshipLabels.name,
      category: relationshipLabels.category,
      sortOrder: relationshipLabels.sortOrder,
    })
    .from(personLabels)
    .innerJoin(relationshipLabels, eq(personLabels.labelId, relationshipLabels.id))
    .orderBy(asc(relationshipLabels.sortOrder), asc(relationshipLabels.name));
}

/** personId → labels true on `date`. */
export async function currentLabelsByPerson(date: string): Promise<Map<number, LabelTag[]>> {
  const spans = await loadAllSpans();
  const out = new Map<number, LabelTag[]>();
  for (const s of labelsAt(spans, date)) {
    const list = out.get(s.personId) ?? [];
    list.push({ labelId: s.labelId, name: s.name, category: s.category });
    out.set(s.personId, list);
  }
  return out;
}
