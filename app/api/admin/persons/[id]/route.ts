import { NextRequest, NextResponse } from "next/server";
import { getIronSession } from "iron-session";
import { cookies } from "next/headers";
import { sessionOptions, SessionData } from "@/lib/session";
import { db } from "@/lib/db";
import { interactions, personLabels, persons } from "@/lib/schema";
import { count, eq } from "drizzle-orm";

async function requireAuth() {
  const session = await getIronSession<SessionData>(await cookies(), sessionOptions);
  if (!session.isLoggedIn) return null;
  return session;
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await requireAuth())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const body = await req.json();
  const { name, nickname, imageUrl } = body;

  if (!name?.trim()) {
    return NextResponse.json({ error: "Name is required" }, { status: 400 });
  }

  const [row] = await db
    .update(persons)
    .set({
      name: name.trim(),
      nickname: nickname?.trim() || null,
      imageUrl: imageUrl?.trim() || null,
    })
    .where(eq(persons.id, Number(id)))
    .returning();

  return NextResponse.json(row);
}

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  if (!(await requireAuth())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await params;
  const personId = Number(id);

  const [[used], [labelled]] = await Promise.all([
    db.select({ n: count() }).from(interactions).where(eq(interactions.personId, personId)),
    db.select({ n: count() }).from(personLabels).where(eq(personLabels.personId, personId)),
  ]);
  if (used.n > 0 || labelled.n > 0) {
    return NextResponse.json(
      { error: `${used.n} interaction(s) and ${labelled.n} group span(s) point to this person. If it’s a duplicate, use “Merge into…” instead.` },
      { status: 409 },
    );
  }

  try {
    await db.delete(persons).where(eq(persons.id, personId));
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json(
      { error: "Padel sets or trips point to this person. If it’s a duplicate, use “Merge into…” instead." },
      { status: 409 }
    );
  }
}
