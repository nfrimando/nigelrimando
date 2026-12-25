import { NextRequest, NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export type JournalEntry =
  | { kind: "answer"; id: number; date: string; prompt: string; text: string | null; value: number | null; at: number }
  | { kind: "jot"; id: number; date: string; text: string; type: string | null; at: number };

/**
 * Browse the whole journal: answers + jots, newest day first, paged by day.
 * `q` matches answer text, prompt snapshots and jot text. `before` is the last date of the
 * previous page (exclusive); `days` is how many days to return.
 */
export async function GET(req: NextRequest) {
  if (!(await requireAuth())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(req.url);
  const q = searchParams.get("q")?.trim() ?? "";
  const beforeParam = searchParams.get("before") ?? "";
  const before = DATE_RE.test(beforeParam) ? beforeParam : "9999-12-31";
  const days = Math.min(60, Math.max(1, parseInt(searchParams.get("days") ?? "20") || 20));
  const like = `%${q}%`;

  // One row per entry. Scale answers only match a search through their prompt.
  const entries = sql`
    SELECT 'answer' AS kind, a.id, a.date, a.prompt_snapshot AS prompt, a.text_value AS text,
           a.numeric_value AS value, NULL AS type, a.created_at AS at, q.sort_order AS ord
    FROM journal_answers a JOIN journal_questions q ON q.id = a.question_id
    WHERE a.date < ${before}
      AND (${q} = '' OR a.text_value LIKE ${like} OR a.prompt_snapshot LIKE ${like})
    UNION ALL
    SELECT 'jot', t.id, t.entry_date, NULL, t.thought, NULL, t.type, t.created_at, 100000
    FROM thoughts t
    WHERE t.entry_date < ${before} AND (${q} = '' OR t.thought LIKE ${like})
  `;

  const rows = await db.all<{
    kind: "answer" | "jot";
    id: number;
    date: string;
    prompt: string | null;
    text: string | null;
    value: number | null;
    type: string | null;
    at: number;
  }>(sql`
    WITH e AS (${entries}),
         d AS (SELECT DISTINCT date FROM e ORDER BY date DESC LIMIT ${days + 1})
    SELECT e.* FROM e WHERE e.date IN (SELECT date FROM d)
    ORDER BY e.date DESC, e.ord, e.at
  `);

  // We fetched one extra day to know whether there's more.
  const dates = [...new Set(rows.map((r) => r.date))];
  const hasMore = dates.length > days;
  const keep = new Set(dates.slice(0, days));

  const data: JournalEntry[] = rows
    .filter((r) => keep.has(r.date))
    .map((r) =>
      r.kind === "answer"
        ? { kind: "answer", id: r.id, date: r.date, prompt: r.prompt ?? "", text: r.text, value: r.value, at: r.at }
        : { kind: "jot", id: r.id, date: r.date, text: r.text ?? "", type: r.type, at: r.at },
    );

  return NextResponse.json({ data, hasMore, nextBefore: hasMore ? dates[days - 1] : null });
}
