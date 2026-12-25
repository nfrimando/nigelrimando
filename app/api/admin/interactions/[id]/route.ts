import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { interactions } from "@/lib/schema";
import { eq, sql } from "drizzle-orm";
import { requireAuth } from "@/lib/auth";
import { parseInteraction } from "@/lib/interaction-input";

type Ctx = { params: Promise<{ id: string }> };

// `rank` is legacy: never written here, so old values survive edits.
export async function PATCH(req: NextRequest, { params }: Ctx) {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = parseInteraction(await req.json());
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const { id } = await params;
  const [row] = await db
    .update(interactions)
    .set({ ...parsed.value, updatedAt: sql`(unixepoch())` })
    .where(eq(interactions.id, Number(id)))
    .returning();
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(row);
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  await db.delete(interactions).where(eq(interactions.id, Number(id)));
  return NextResponse.json({ ok: true });
}
