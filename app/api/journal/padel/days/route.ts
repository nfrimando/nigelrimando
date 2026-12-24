import { NextRequest, NextResponse } from "next/server";
import { loadSessions } from "@/lib/padel";

export const dynamic = "force-dynamic";

/** Public sessions feed: ?before=YYYY-MM-DD&video=1 */
export async function GET(req: NextRequest) {
  const before = req.nextUrl.searchParams.get("before") ?? undefined;
  if (before && !/^\d{4}-\d{2}-\d{2}$/.test(before)) {
    return NextResponse.json({ error: "Bad date" }, { status: 400 });
  }
  const videoOnly = req.nextUrl.searchParams.get("video") === "1";
  return NextResponse.json(await loadSessions({ before, videoOnly }));
}
