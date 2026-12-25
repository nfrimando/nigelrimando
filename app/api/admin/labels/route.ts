import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { relationshipLabels } from "@/lib/schema";
import { asc, eq, sql } from "drizzle-orm";
import { requireAuth } from "@/lib/auth";
import { LABEL_CATEGORIES } from "@/lib/people";

/** A group with how many people hold it (any span) and how many subgroups it has. */
export type LabelWithUsage = typeof relationshipLabels.$inferSelect & { people: number; children: number };

export async function GET() {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const rows = await db
    .select({
      id: relationshipLabels.id,
      name: relationshipLabels.name,
      category: relationshipLabels.category,
      parentId: relationshipLabels.parentId,
      sortOrder: relationshipLabels.sortOrder,
      isActive: relationshipLabels.isActive,
      createdAt: relationshipLabels.createdAt,
      updatedAt: relationshipLabels.updatedAt,
      people: sql<number>`(SELECT COUNT(DISTINCT person_id) FROM person_labels pl WHERE pl.label_id = ${relationshipLabels.id})`,
      children: sql<number>`(SELECT COUNT(*) FROM relationship_labels c WHERE c.parent_id = ${relationshipLabels.id})`,
    })
    .from(relationshipLabels)
    .orderBy(asc(relationshipLabels.sortOrder), asc(relationshipLabels.name));
  return NextResponse.json(rows satisfies LabelWithUsage[]);
}

/** Create a group. With `parentId` it's a subgroup and takes the parent's category. */
export async function POST(req: NextRequest) {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { name, category, parentId, sortOrder } = await req.json();
  if (typeof name !== "string" || !name.trim()) return NextResponse.json({ error: "Name is required." }, { status: 400 });

  let cat = category;
  let parent: number | null = null;
  if (parentId != null) {
    const [p] = await db.select().from(relationshipLabels).where(eq(relationshipLabels.id, Number(parentId)));
    if (!p) return NextResponse.json({ error: "Parent group not found." }, { status: 400 });
    parent = p.id;
    cat = p.category;
  }
  if (!(LABEL_CATEGORIES as readonly unknown[]).includes(cat))
    return NextResponse.json({ error: "Pick a category." }, { status: 400 });

  try {
    const [row] = await db
      .insert(relationshipLabels)
      .values({
        name: name.trim(),
        category: cat,
        parentId: parent,
        sortOrder:
          typeof sortOrder === "number"
            ? sortOrder
            : sql`(SELECT COALESCE(MAX(sort_order), 0) + 10 FROM relationship_labels)`,
      })
      .returning();
    return NextResponse.json(row, { status: 201 });
  } catch {
    return NextResponse.json({ error: "A group with that name already exists." }, { status: 409 });
  }
}
