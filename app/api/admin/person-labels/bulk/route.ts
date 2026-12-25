import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { personLabels, relationshipLabels } from "@/lib/schema";
import { and, eq, inArray, isNull } from "drizzle-orm";
import { requireAuth } from "@/lib/auth";

/**
 * Put many people in one group (`add`, since always) or take them out (`remove`: deletes their
 * open span for that group, i.e. "it was a mistake"). People already in / not in the group are skipped.
 */
export async function POST(req: NextRequest) {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { labelId, personIds, action = "add" } = await req.json();
  const ids: number[] = Array.isArray(personIds) ? [...new Set<number>(personIds.filter(Number.isInteger))] : [];
  if (!Number.isInteger(labelId)) return NextResponse.json({ error: "Pick a group." }, { status: 400 });
  if (!ids.length) return NextResponse.json({ error: "Select some people." }, { status: 400 });
  if (ids.length > 500) return NextResponse.json({ error: "At most 500 people at once." }, { status: 400 });
  const [group] = await db.select({ id: relationshipLabels.id }).from(relationshipLabels).where(eq(relationshipLabels.id, labelId));
  if (!group) return NextResponse.json({ error: "Group not found." }, { status: 404 });

  if (action === "remove") {
    const rows = await db
      .delete(personLabels)
      .where(and(eq(personLabels.labelId, labelId), inArray(personLabels.personId, ids), isNull(personLabels.until)))
      .returning({ id: personLabels.id });
    return NextResponse.json({ changed: rows.length });
  }
  if (action !== "add") return NextResponse.json({ error: "Unknown action." }, { status: 400 });

  // The partial unique index (one open span per person + group) makes re-adds a no-op.
  const rows = await db
    .insert(personLabels)
    .values(ids.map((personId) => ({ personId, labelId, since: null })))
    .onConflictDoNothing()
    .returning({ id: personLabels.id });
  return NextResponse.json({ changed: rows.length });
}
