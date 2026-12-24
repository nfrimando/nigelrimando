export const dynamic = "force-dynamic";

import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { transports } from "@/lib/schema";
import { count, eq, desc } from "drizzle-orm";

export type EbikeTrip = {
  id: number;
  date: string;
  startTime: string | null;
  endTime: string | null;
  origin: string | null;
  destination: string | null;
  notes: string | null;
  videoUrl: string | null;
};

export type EbikePayload = {
  trips: EbikeTrip[];
  totalCount: number;
};

const TRIP_FIELDS = {
  id: transports.id,
  date: transports.date,
  startTime: transports.startTime,
  endTime: transports.endTime,
  origin: transports.origin,
  destination: transports.destination,
  notes: transports.notes,
  videoUrl: transports.videoUrl,
};

export async function GET(req: NextRequest) {
  const url = new URL(req.url);
  const limit = Math.min(Number(url.searchParams.get("limit")) || 10, 500);

  const condition = eq(transports.mode, "ebike");
  const [[{ totalCount }], trips] = await Promise.all([
    db.select({ totalCount: count() }).from(transports).where(condition),
    db
      .select(TRIP_FIELDS)
      .from(transports)
      .where(condition)
      .orderBy(desc(transports.date), desc(transports.startTime), desc(transports.id))
      .limit(limit),
  ]);

  return NextResponse.json({ trips, totalCount } satisfies EbikePayload);
}
