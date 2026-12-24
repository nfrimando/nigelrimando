import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { charges } from "@/lib/schema";
import { desc, eq, getTableColumns, sql } from "drizzle-orm";
import { requireAuth } from "@/lib/auth";
import { parseCharge } from "@/lib/transport-input";

export type ChargeListRow = typeof charges.$inferSelect & {
  /** Ebike only: rides and minutes since the previous ebike charge, up to this charge's day. */
  ridesSince: number | null;
  minutesSince: number | null;
};

export async function GET(req: NextRequest) {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const page = Math.max(1, parseInt(searchParams.get("page") ?? "1") || 1);
  const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") ?? "30") || 30));
  const item = searchParams.get("item")?.trim();

  const rows = await db
    .select({
      ...getTableColumns(charges),
      total: sql<number>`COUNT(*) OVER()`,
      prevDate: sql<string | null>`(
        SELECT MAX(p.date) FROM charges p
        WHERE p.item = ${charges.item} AND (p.date < ${charges.date} OR (p.date = ${charges.date} AND p.id < ${charges.id}))
      )`,
    })
    .from(charges)
    .where(item ? eq(charges.item, item as "ebike" | "helmet") : undefined)
    .orderBy(desc(charges.date), desc(charges.id))
    .limit(limit)
    .offset((page - 1) * limit);

  // Ebike usage between consecutive charges, in one query over the page's date span.
  const ebike = rows.filter((r) => r.item === "ebike" && r.prevDate);
  const usage = new Map<number, { rides: number; minutes: number }>();
  if (ebike.length) {
    const from = ebike.reduce((m, r) => (r.prevDate! < m ? r.prevDate! : m), ebike[0].prevDate!);
    const rides = await db.all<{ date: string; mins: number | null }>(sql`
      SELECT date,
        CASE WHEN start_time IS NOT NULL AND end_time IS NOT NULL
          THEN (CAST(substr(end_time,1,2) AS INTEGER)*60 + CAST(substr(end_time,4,2) AS INTEGER))
             - (CAST(substr(start_time,1,2) AS INTEGER)*60 + CAST(substr(start_time,4,2) AS INTEGER))
        END AS mins
      FROM transports WHERE mode = 'ebike' AND date > ${from}`);
    for (const c of ebike) {
      const between = rides.filter((r) => r.date > c.prevDate! && r.date <= c.date);
      usage.set(c.id, {
        rides: between.length,
        minutes: between.reduce((s, r) => s + (r.mins && r.mins > 0 ? r.mins : 0), 0),
      });
    }
  }

  const total = rows[0]?.total ?? 0;
  const data: ChargeListRow[] = rows.map(({ total: _, prevDate: __, ...rest }) => ({
    ...rest,
    ridesSince: usage.get(rest.id)?.rides ?? null,
    minutesSince: usage.get(rest.id)?.minutes ?? null,
  }));
  return NextResponse.json({ data, total, page, totalPages: Math.ceil(total / limit) });
}

export async function POST(req: NextRequest) {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = parseCharge(await req.json());
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const [row] = await db.insert(charges).values({ ...parsed.value, source: "webapp" }).returning();
  return NextResponse.json(row, { status: 201 });
}
