import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { daySummaries } from "@/lib/padel";

export async function GET(req: NextRequest) {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const page = Math.max(1, parseInt(req.nextUrl.searchParams.get("page") ?? "1") || 1);
  return NextResponse.json({ ...(await daySummaries(page, 20)), page });
}
