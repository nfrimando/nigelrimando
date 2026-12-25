import { NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { cookies } from "next/headers";
import { sql } from "drizzle-orm";
import { sessionOptions, SessionData } from "@/lib/session";
import { db } from "@/lib/db";
import { SHOPS_HABIT_KEY } from "@/lib/habits";

/** Milk tea shops ever logged, most-used first (a single-shop day counts once per cup). */
export async function GET() {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.isLoggedIn) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const rows = await db.all<{ shop: string }>(sql`
    SELECT s.value AS shop
    FROM habit_entries e
    JOIN habits h ON h.id = e.habit_id AND h.key = ${SHOPS_HABIT_KEY}
    JOIN json_each(e.text_value) s
    WHERE json_valid(e.text_value)
    GROUP BY s.value
    ORDER BY SUM(CASE WHEN json_array_length(e.text_value) = 1 THEN COALESCE(e.numeric_value, 1) ELSE 1 END) DESC, s.value
  `);
  return NextResponse.json(rows.map((r) => r.shop));
}
