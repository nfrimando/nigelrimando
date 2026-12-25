import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { personLabels, relationshipLabels } from "@/lib/schema";
import { count, countDistinct, eq, inArray, sql } from "drizzle-orm";
import { requireAuth } from "@/lib/auth";
import { LABEL_CATEGORIES, descendantIds, type LabelCategory } from "@/lib/people";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Rename, recategorise, move (parentId; null = top level), reorder, retire/restore a group.
 * A subgroup always has its parent's category: moving or recategorising cascades to the whole subtree.
 */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const id = Number((await params).id);
  const body = await req.json();
  const all = await db
    .select({
      id: relationshipLabels.id,
      name: relationshipLabels.name,
      category: relationshipLabels.category,
      parentId: relationshipLabels.parentId,
      sortOrder: relationshipLabels.sortOrder,
    })
    .from(relationshipLabels);
  const self = all.find((g) => g.id === id);
  if (!self) return NextResponse.json({ error: "Not found" }, { status: 404 });

  const patch: Partial<typeof relationshipLabels.$inferInsert> = {};
  if ("name" in body) {
    if (typeof body.name !== "string" || !body.name.trim()) return NextResponse.json({ error: "Name is required." }, { status: 400 });
    patch.name = body.name.trim();
  }
  let parentId = self.parentId;
  if ("parentId" in body) {
    parentId = body.parentId == null ? null : Number(body.parentId);
    if (parentId != null) {
      if (parentId === id || descendantIds(all, id).has(parentId))
        return NextResponse.json({ error: "A group can’t sit inside itself or its own subgroup." }, { status: 400 });
      if (!all.some((g) => g.id === parentId)) return NextResponse.json({ error: "Parent group not found." }, { status: 400 });
    }
    patch.parentId = parentId;
  }
  let category: LabelCategory = self.category;
  if (parentId != null) {
    category = all.find((g) => g.id === parentId)!.category;
  } else if ("category" in body) {
    if (!(LABEL_CATEGORIES as readonly unknown[]).includes(body.category))
      return NextResponse.json({ error: "Pick a category." }, { status: 400 });
    category = body.category;
  }
  patch.category = category;
  if ("sortOrder" in body && Number.isInteger(body.sortOrder)) patch.sortOrder = body.sortOrder;
  if ("isActive" in body) patch.isActive = !!body.isActive;

  const subtree = [...descendantIds(all, id)];
  try {
    const [[row]] = await db.batch([
      db
        .update(relationshipLabels)
        .set({ ...patch, updatedAt: sql`(unixepoch())` })
        .where(eq(relationshipLabels.id, id))
        .returning(),
      // Keep every subgroup in the same category as its root.
      db
        .update(relationshipLabels)
        .set({ category, updatedAt: sql`(unixepoch())` })
        .where(inArray(relationshipLabels.id, subtree.length ? subtree : [-1])),
    ]);
    return NextResponse.json(row);
  } catch {
    return NextResponse.json({ error: "A group with that name already exists." }, { status: 409 });
  }
}

/** Delete only a group nobody holds and with no subgroups; otherwise retire it. */
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const id = Number((await params).id);
  const [[{ n }], [{ kids }]] = await Promise.all([
    db.select({ n: countDistinct(personLabels.personId) }).from(personLabels).where(eq(personLabels.labelId, id)),
    db.select({ kids: count() }).from(relationshipLabels).where(eq(relationshipLabels.parentId, id)),
  ]);
  if (kids > 0)
    return NextResponse.json({ error: `Has ${kids} subgroup${kids === 1 ? "" : "s"}. Move or delete them first.` }, { status: 409 });
  if (n > 0)
    return NextResponse.json({ error: `${n} ${n === 1 ? "person is" : "people are"} in this group. Retire it instead.` }, { status: 409 });
  await db.delete(relationshipLabels).where(eq(relationshipLabels.id, id));
  return NextResponse.json({ ok: true });
}
