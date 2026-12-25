import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { personLabels } from "@/lib/schema";
import { eq, sql } from "drizzle-orm";
import { requireAuth } from "@/lib/auth";

type Ctx = { params: Promise<{ id: string }> };
const isDateOrNull = (v: unknown) => v === null || (typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v));

/** End a label ({until}) or fix its dates ({since}). */
export async function PATCH(req: NextRequest, { params }: Ctx) {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  const body = await req.json();
  const patch: { since?: string | null; until?: string | null } = {};
  for (const k of ["since", "until"] as const) {
    if (k in body) {
      if (!isDateOrNull(body[k])) return NextResponse.json({ error: `${k} must be YYYY-MM-DD or empty.` }, { status: 400 });
      patch[k] = body[k];
    }
  }
  try {
    const [row] = await db
      .update(personLabels)
      .set({ ...patch, updatedAt: sql`(unixepoch())` })
      .where(eq(personLabels.id, Number(id)))
      .returning();
    if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json(row);
  } catch {
    return NextResponse.json({ error: "Dates clash: end must be on/after start, and only one open span per label." }, { status: 409 });
  }
}

/** Remove a span entirely (it was a mistake). */
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;
  await db.delete(personLabels).where(eq(personLabels.id, Number(id)));
  return NextResponse.json({ ok: true });
}
