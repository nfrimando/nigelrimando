import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { cookies } from "next/headers";
import { sessionOptions, SessionData } from "@/lib/session";
import { db } from "@/lib/db";
import { habitTextValue } from "@/lib/habit-input";
import { habitEntries, habits } from "@/lib/schema";
import { and, asc, desc, eq, getTableColumns, inArray, like, or, sql } from "drizzle-orm";

async function requireAuth() {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.isLoggedIn) return null;
  return session;
}

export async function GET(req: NextRequest) {
  if (!(await requireAuth())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const page = Math.max(1, parseInt(searchParams.get("page") ?? "1"));
  const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") ?? "25")));
  const q = searchParams.get("q")?.trim() ?? "";
  const offset = (page - 1) * limit;

  const condition = q
    ? or(
        like(habitEntries.date, `%${q}%`),
        like(habits.label, `%${q}%`),
        like(habits.key, `%${q}%`),
      )
    : undefined;

  const columns = { ...getTableColumns(habitEntries), habitLabel: habits.label, habitKey: habits.key };

  // per=day: page over whole days (limit = days), so a day is never split across pages.
  if (searchParams.get("per") === "day") {
    const dayRows = await db
      .selectDistinct({ date: habitEntries.date })
      .from(habitEntries)
      .innerJoin(habits, eq(habitEntries.habitId, habits.id))
      .where(condition)
      .orderBy(desc(habitEntries.date))
      .limit(limit)
      .offset(offset);
    const dates = dayRows.map((r) => r.date);
    const [[counts], data] = await Promise.all([
      db
        .select({ days: sql<number>`COUNT(DISTINCT ${habitEntries.date})`, entries: sql<number>`COUNT(*)` })
        .from(habitEntries)
        .innerJoin(habits, eq(habitEntries.habitId, habits.id))
        .where(condition),
      dates.length
        ? db
            .select(columns)
            .from(habitEntries)
            .innerJoin(habits, eq(habitEntries.habitId, habits.id))
            .where(and(inArray(habitEntries.date, dates), condition))
            .orderBy(desc(habitEntries.date), asc(habitEntries.id))
        : Promise.resolve([]),
    ]);
    const days = counts?.days ?? 0;
    return NextResponse.json({ data, total: counts?.entries ?? 0, days, page, totalPages: Math.ceil(days / limit) });
  }

  const rows = await db
    .select({ ...columns, total: sql<number>`COUNT(*) OVER()` })
    .from(habitEntries)
    .innerJoin(habits, eq(habitEntries.habitId, habits.id))
    .where(condition)
    .orderBy(desc(habitEntries.date), desc(habitEntries.createdAt), desc(habitEntries.id))
    .limit(limit)
    .offset(offset);

  const total = rows[0]?.total ?? 0;
  const data = rows.map(({ total: _, ...rest }) => rest);

  return NextResponse.json({ data, total, page, totalPages: Math.ceil(total / limit) });
}

export async function POST(req: NextRequest) {
  if (!(await requireAuth())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const { date, habitId, numericValue, textValue } = body;

  if (!date?.trim()) return NextResponse.json({ error: "Date is required" }, { status: 400 });
  if (!habitId) return NextResponse.json({ error: "Habit is required" }, { status: 400 });

  const num = numericValue !== "" && numericValue != null ? Number(numericValue) : null;
  const text = await habitTextValue(Number(habitId), num, textValue);
  if ("error" in text) return NextResponse.json({ error: text.error }, { status: 400 });

  const [row] = await db
    .insert(habitEntries)
    .values({
      date: date.trim(),
      habitId: Number(habitId),
      numericValue: num,
      textValue: text.value,
    })
    .returning();

  return NextResponse.json(row, { status: 201 });
}
