import { NextRequest, NextResponse } from "next/server";
import { and, eq, isNull, sql } from "drizzle-orm";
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

/**
 * Day-wide edits:
 * - { to: "YYYY-MM-DD" } moves every set of the day to another date.
 * - { video: { from, to } } sets the day's shared video: every set whose video is `from` (null = no video)
 *   gets `to`. Sets with a different video of their own are left alone.
 */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ date: string }> }) {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { date } = await params;
  const body = await req.json();
  if (!DATE_RE.test(date)) return NextResponse.json({ error: "Bad date" }, { status: 400 });

  if (body.video && typeof body.video === "object") {
    const clean = (v: unknown) => (v == null ? null : String(v).trim() || null);
    const from = clean(body.video.from);
    const to = clean(body.video.to);
    if (from === to) return NextResponse.json({ ok: true, updated: 0 });
    const rows = await db
      .update(padelSets)
      .set({ videoUrl: to, updatedAt: sql`(unixepoch())` })
      .where(and(eq(padelSets.date, date), from == null ? isNull(padelSets.videoUrl) : eq(padelSets.videoUrl, from)))
      .returning({ id: padelSets.id });
    return NextResponse.json({ ok: true, updated: rows.length });
  }

  const { to } = body;
  if (typeof to !== "string" || !DATE_RE.test(to)) {
    return NextResponse.json({ error: "Bad date" }, { status: 400 });
  }
  await db
    .update(padelSets)
    .set({ date: to, updatedAt: sql`(unixepoch())` })
    .where(eq(padelSets.date, date));
  return NextResponse.json({ ok: true, date: to });
}
