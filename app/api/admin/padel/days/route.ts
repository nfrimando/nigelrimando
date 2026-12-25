import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth";
import { daySummaries, pickerPeople } from "@/lib/padel";

/** ?page=N, optional ?person=ID (days they played). ?people=1 returns the player list for the search. */
export async function GET(req: NextRequest) {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const params = req.nextUrl.searchParams;
  if (params.get("people") === "1") {
    const people = (await pickerPeople()).filter((p) => p.sets > 0).sort((a, b) => b.sets - a.sets);
    return NextResponse.json(people);
  }
  const page = Math.max(1, parseInt(params.get("page") ?? "1") || 1);
  const personParam = parseInt(params.get("person") ?? "");
  const person = Number.isInteger(personParam) ? personParam : undefined;
  return NextResponse.json({ ...(await daySummaries(page, 20, person)), page });
}
