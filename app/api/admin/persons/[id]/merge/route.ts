import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { interactions, padelSets, personLabels, persons, transports } from "@/lib/schema";
import { and, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { requireAuth } from "@/lib/auth";

type Ctx = { params: Promise<{ id: string }> };

/**
 * Merge a duplicate person (`id`) into `intoId`: every reference (interactions, groups, padel set
 * slots, transport drivers) moves to `intoId`, empty nickname/photo are filled from the duplicate,
 * then the duplicate is deleted. All in one batch.
 */
export async function POST(req: NextRequest, { params }: Ctx) {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const fromId = Number((await params).id);
  const { intoId } = await req.json();
  if (!Number.isInteger(intoId) || intoId === fromId) return NextResponse.json({ error: "Pick someone else to merge into." }, { status: 400 });

  const [from, into] = await Promise.all([
    db.select().from(persons).where(eq(persons.id, fromId)).get(),
    db.select().from(persons).where(eq(persons.id, intoId)).get(),
  ]);
  if (!from || !into) return NextResponse.json({ error: "Person not found." }, { status: 404 });

  // A padel set with both people in it would end up with the same player twice.
  const slots = [padelSets.teammateLeft, padelSets.teammateRight, padelSets.opponentLeft, padelSets.opponentRight];
  const has = (pid: number) => or(...slots.map((c) => eq(c, pid)));
  const clash = await db.select({ id: padelSets.id }).from(padelSets).where(and(has(fromId), has(intoId))).limit(1);
  if (clash.length)
    return NextResponse.json({ error: "Both people play in the same padel set, so they can't be the same person." }, { status: 409 });

  // Open group spans the target already has would break the one-open-span-per-group index: drop those.
  const targetOpen = await db
    .select({ labelId: personLabels.labelId })
    .from(personLabels)
    .where(and(eq(personLabels.personId, intoId), isNull(personLabels.until)));
  const dupLabelIds = targetOpen.map((r) => r.labelId);

  const now = sql`(unixepoch())`;
  const [moved] = await db.batch([
    db.update(interactions).set({ personId: intoId, updatedAt: now }).where(eq(interactions.personId, fromId)).returning({ id: interactions.id }),
    db
      .delete(personLabels)
      .where(and(eq(personLabels.personId, fromId), isNull(personLabels.until), inArray(personLabels.labelId, dupLabelIds.length ? dupLabelIds : [-1]))),
    db.update(personLabels).set({ personId: intoId, updatedAt: now }).where(eq(personLabels.personId, fromId)),
    db.update(padelSets).set({ teammateLeft: intoId, updatedAt: now }).where(eq(padelSets.teammateLeft, fromId)),
    db.update(padelSets).set({ teammateRight: intoId, updatedAt: now }).where(eq(padelSets.teammateRight, fromId)),
    db.update(padelSets).set({ opponentLeft: intoId, updatedAt: now }).where(eq(padelSets.opponentLeft, fromId)),
    db.update(padelSets).set({ opponentRight: intoId, updatedAt: now }).where(eq(padelSets.opponentRight, fromId)),
    db.update(transports).set({ driverPersonId: intoId, updatedAt: now }).where(eq(transports.driverPersonId, fromId)),
    db
      .update(persons)
      .set({ nickname: into.nickname || from.nickname, imageUrl: into.imageUrl || from.imageUrl })
      .where(eq(persons.id, intoId)),
    db.delete(persons).where(eq(persons.id, fromId)),
  ]);
  return NextResponse.json({ ok: true, interactionsMoved: moved.length });
}
