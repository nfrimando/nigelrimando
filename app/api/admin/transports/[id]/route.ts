import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { transports } from "@/lib/schema";
import { eq, sql } from "drizzle-orm";
import { requireAuth } from "@/lib/auth";
import { parseTrip } from "@/lib/transport-input";

type Ctx = { params: Promise<{ id: string }> };

export async function PATCH(req: NextRequest, { params }: Ctx) {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = parseTrip(await req.json());
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const { id } = await params;
  const [row] = await db
    .update(transports)
    .set({ ...parsed.value, updatedAt: sql`(unixepoch())` })
    .where(eq(transports.id, Number(id)))
    .returning();
  if (!row) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json(row);
}

export async function DELETE(_req: NextRequest, { params }: Ctx) {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { id } = await params;
  await db.delete(transports).where(eq(transports.id, Number(id)));
  return NextResponse.json({ ok: true });
}
