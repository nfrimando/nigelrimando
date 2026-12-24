import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { cookies } from "next/headers";
import { sessionOptions, SessionData } from "@/lib/session";
import { db } from "@/lib/db";
import { exercises, sets } from "@/lib/schema";
import { eq, getTableColumns, sql } from "drizzle-orm";

async function requireAuth() {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.isLoggedIn) return null;
  return session;
}

export async function GET() {
  if (!(await requireAuth())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Includes usage stats so pickers can sort by recency.
  const rows = await db
    .select({
      ...getTableColumns(exercises),
      setCount: sql<number>`COUNT(${sets.id})`,
      lastUsed: sql<string | null>`MAX(${sets.date})`,
    })
    .from(exercises)
    .leftJoin(sets, eq(sets.exerciseId, exercises.id))
    .groupBy(exercises.id)
    .orderBy(exercises.name);
  return NextResponse.json(rows);
}

export async function POST(req: NextRequest) {
  if (!(await requireAuth())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const { name, type, primaryTarget, secondaryTarget } = body;

  if (!name || !type || !primaryTarget) {
    return NextResponse.json({ error: "Missing required fields" }, { status: 400 });
  }

  const [row] = await db
    .insert(exercises)
    .values({ name, type, primaryTarget, secondaryTarget: secondaryTarget || null })
    .returning();

  return NextResponse.json(row, { status: 201 });
}
