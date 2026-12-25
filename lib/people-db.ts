// Server-side people/label loaders (DB access). Pure helpers live in lib/people.ts.
import { db } from "@/lib/db";
import { personLabels, relationshipLabels } from "@/lib/schema";
import { asc, eq, sql } from "drizzle-orm";
import { groupPath, labelsAt, type GroupNode } from "@/lib/people";

/** `name` is the group's full path ("Accenture › Data team"). */
export type LabelTag = { labelId: number; name: string; category: string };

/** All groups keyed by id, for building paths. */
export async function loadGroupMap(): Promise<Map<number, GroupNode>> {
  const rows = await db
    .select({
      id: relationshipLabels.id,
      name: relationshipLabels.name,
      category: relationshipLabels.category,
      parentId: relationshipLabels.parentId,
      sortOrder: relationshipLabels.sortOrder,
    })
    .from(relationshipLabels);
  return new Map(rows.map((r) => [r.id, r]));
}

/** Labels true on each interaction's own date, keyed by interaction id (via the interaction_labels view). */
export async function labelsForInteractionsBetween(from: string, to: string): Promise<Map<number, LabelTag[]>> {
  const [groups, rows] = await Promise.all([loadGroupMap(), db.all<{ interactionId: number; labelId: number; name: string; category: string }>(sql`
    SELECT il.interaction_id AS interactionId, il.label_id AS labelId, il.label AS name, il.category
    FROM interaction_labels il
    JOIN relationship_labels l ON l.id = il.label_id
    WHERE il.entry_date >= ${from} AND il.entry_date <= ${to}
    ORDER BY l.sort_order, l.name`)]);
  const out = new Map<number, LabelTag[]>();
  for (const r of rows) {
    const list = out.get(r.interactionId) ?? [];
    list.push({ labelId: r.labelId, name: groupPath(groups, r.labelId), category: r.category });
    out.set(r.interactionId, list);
  }
  return out;
}

/** Every label span, joined to its group (name = full path), for all people (small table). */
export async function loadAllSpans() {
  const [groups, rows] = await Promise.all([loadGroupMap(), spansQuery()]);
  return rows.map((r) => ({ ...r, name: groupPath(groups, r.labelId) }));
}

function spansQuery() {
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

/**
 * Everything the public /journal/interactions page needs. Never selects names, notes or sentiment:
 * person ids are only used for distinct counts and stay on the server.
 */
export async function loadPublicInteractionData() {
  const [groups, rows, links] = await Promise.all([
    loadGroupMap(),
    db.all<{ id: number; date: string; personId: number | null }>(sql`
      SELECT id, entry_date AS date, person_id AS personId FROM interactions ORDER BY entry_date, id`),
    db.all<{ interactionId: number; labelId: number }>(sql`
      SELECT interaction_id AS interactionId, label_id AS labelId FROM interaction_labels`),
  ]);
  return { groups, rows, links };
}
