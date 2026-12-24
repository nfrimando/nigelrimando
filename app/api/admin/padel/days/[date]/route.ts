import { NextRequest, NextResponse } from "next/server";
import { eq, sql } from "drizzle-orm";
import { requireAuth } from "@/lib/auth";
import { db } from "@/lib/db";
import { padelSets } from "@/lib/schema";
import { getPadelDay } from "@/lib/padel";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function GET(_req: NextRequest, { params }: { params: Promise<{ date: string }> }) {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { date } = await params;
  if (!DATE_RE.test(date)) return NextResponse.json({ error: "Bad date" }, { status: 400 });
  return NextResponse.json(await getPadelDay(date));
}

/** Move every set of the day to another date: { to: "YYYY-MM-DD" }. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ date: string }> }) {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { date } = await params;
  const { to } = await req.json();
  if (!DATE_RE.test(date) || typeof to !== "string" || !DATE_RE.test(to)) {
    return NextResponse.json({ error: "Bad date" }, { status: 400 });
  }
  await db
    .update(padelSets)
    .set({ date: to, updatedAt: sql`(unixepoch())` })
    .where(eq(padelSets.date, date));
  return NextResponse.json({ ok: true, date: to });
}
