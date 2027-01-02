import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { charges, persons, transports, type Charge } from "@/lib/schema";
import { and, desc, eq, getTableColumns, gte, like, lt, or, sql } from "drizzle-orm";
import { requireAuth } from "@/lib/auth";
import { parseTrip } from "@/lib/transport-input";

export async function GET(req: NextRequest) {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { searchParams } = new URL(req.url);
  const page = Math.max(1, parseInt(searchParams.get("page") ?? "1") || 1);
  const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") ?? "30") || 30));
  const q = searchParams.get("q")?.trim() ?? "";
  const mode = searchParams.get("mode")?.trim() ?? "";

  const condition = and(
    mode ? eq(transports.mode, mode) : undefined,
    q
      ? or(
          like(transports.date, `%${q}%`),
          like(transports.mode, `%${q}%`),
          like(transports.provider, `%${q}%`),
          like(transports.origin, `%${q}%`),
          like(transports.destination, `%${q}%`),
          like(transports.notes, `%${q}%`),
        )
      : undefined,
  );

  const rows = await db
    .select({
      ...getTableColumns(transports),
      driverName: sql<string | null>`COALESCE(${persons.nickname}, ${persons.name})`,
      total: sql<number>`COUNT(*) OVER()`,
    })
    .from(transports)
    .leftJoin(persons, eq(transports.driverPersonId, persons.id))
    .where(condition)
    .orderBy(desc(transports.date), sql`${transports.startTime} DESC NULLS LAST`, desc(transports.id))
    .limit(limit)
    .offset((page - 1) * limit);

  const total = rows[0]?.total ?? 0;
  const totalPages = Math.ceil(total / limit);
  const data = rows.map(({ total: _, ...rest }) => rest);

  // Charges that fall in this page's slice of the timeline, so the list reads ride → charge → ride.
  // A page owns the dates from its oldest trip up to (not including) the previous page's oldest trip,
  // so every charge lands on exactly one page: page 1 is open-ended upward, the last page downward.
  let chargeRows: Charge[] = [];
  if (searchParams.get("charges") === "1") {
    let upper: string | null = null;
    if (page > 1) {
      const [prev] = await db
        .select({ date: transports.date })
        .from(transports)
        .where(condition)
        .orderBy(desc(transports.date), sql`${transports.startTime} DESC NULLS LAST`, desc(transports.id))
        .limit(1)
        .offset((page - 1) * limit - 1);
      upper = prev?.date ?? null;
    }
    const lower = page < totalPages ? (data[data.length - 1]?.date ?? null) : null;
    if (data.length || page === 1) {
      chargeRows = await db
        .select()
        .from(charges)
        .where(and(lower ? gte(charges.date, lower) : undefined, upper ? lt(charges.date, upper) : undefined))
        .orderBy(desc(charges.date), sql`${charges.time} DESC NULLS LAST`, desc(charges.id))
        .limit(500);
    }
  }

  return NextResponse.json({ data, charges: chargeRows, total, page, totalPages });
}

export async function POST(req: NextRequest) {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const parsed = parseTrip(await req.json());
  if (!parsed.ok) return NextResponse.json({ error: parsed.error }, { status: 400 });

  const [row] = await db.insert(transports).values({ ...parsed.value, source: "webapp" }).returning();
  return NextResponse.json(row, { status: 201 });
}
