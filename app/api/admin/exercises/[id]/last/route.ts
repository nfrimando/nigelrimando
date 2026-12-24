import { NextRequest, NextResponse } from "next/server";
import { lastSessionSets, num, requireAuth, todayPH } from "@/lib/workouts";

// GET ?before=YYYY-MM-DD&excludeWorkoutId= — sets from the last session of this exercise
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await requireAuth())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const id = Number((await params).id);
  const before = req.nextUrl.searchParams.get("before") ?? todayPH();
  const exclude = num(req.nextUrl.searchParams.get("excludeWorkoutId")) ?? undefined;
  return NextResponse.json(await lastSessionSets([id], before, exclude));
}
