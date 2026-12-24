import { NextRequest, NextResponse } from "next/server";
import { loadSessions } from "@/lib/padel";

export const dynamic = "force-dynamic";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Public sessions feed: ?before&from&to&venue&person&video=1 */
export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const date = (k: string) => {
    const v = q.get(k);
    return v && DATE_RE.test(v) ? v : undefined;
  };
  const person = Number(q.get("person"));
  return NextResponse.json(
    await loadSessions({
      before: date("before"),
      from: date("from"),
      to: date("to"),
      venue: q.get("venue") || undefined,
      person: q.get("person") && Number.isInteger(person) ? person : undefined,
      videoOnly: q.get("video") === "1",
    }),
  );
}
