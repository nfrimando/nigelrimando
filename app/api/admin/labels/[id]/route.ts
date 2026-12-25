import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { personLabels, relationshipLabels } from "@/lib/schema";
import { count, eq, sql } from "drizzle-orm";
import { requireAuth } from "@/lib/auth";
import { LABEL_CATEGORIES } from "@/lib/people";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Ctx) {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const body = await req.json();
  const patch: Partial<typeof relationshipLabels.$inferInsert> = {};
  if ("name" in body) {
    if (typeof body.name !== "string" || !body.name.trim()) return NextResponse.json({ error: "Name is required." }, { status: 400 });
    patch.name = body.name.trim();
  }
  if ("category" in body) {
    if (!(LABEL_CATEGORIES as readonly unknown[]).includes(body.category))
      return NextResponse.json({ error: "Pick a category." }, { status: 400 });
    patch.category = body.category;
  }
  if ("sortOrder" in body && Number.isInteger(body.sortOrder)) patch.sortOrder = body.sortOrder;
  if ("isActive" in body) patch.isActive = !!body.isActive;
  try {
    const [row] = await db
      .update(relationshipLabels)
      .set({ ...patch, updatedAt: sql`(unixepoch())` })
      .where(eq(relationshipLabels.id, Number(id)))
      .returning();
    if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(row);
  } catch {
    return NextResponse.json({ error: "A label with that name already exists." }, { status: 409 });
  }
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const [{ n }] = await db.select({ n: count() }).from(personLabels).where(eq(personLabels.labelId, Number(id)));
  if (n > 0)
    return NextResponse.json({ error: `Used by ${n} label span${n === 1 ? "" : "s"}. Retire it instead.` }, { status: 409 });
  await db.delete(relationshipLabels).where(eq(relationshipLabels.id, Number(id)));
  return NextResponse.json({ ok: true });
}
