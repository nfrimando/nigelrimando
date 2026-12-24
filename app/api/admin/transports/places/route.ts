import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireAuth } from "@/lib/auth";
import { desc, sql } from "drizzle-orm";
import { transports, type Transport } from "@/lib/schema";

export type PlaceOption = { name: string; uses: number; lastUsed: string };
export type TransportSuggestions = {
  places: PlaceOption[];
  providers: string[];
  /** Modes by how often I use them. */
  modes: { mode: string; trips: number }[];
  /** Most recent trip, for the "Return" shortcut. */
  latest: Transport | null;
};

// Everything the trip form suggests, from the whole history (not just the loaded page).
export async function GET() {
  if (!(await requireAuth())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const [places, providers, modes, [latest]] = await Promise.all([
    db.all<PlaceOption>(sql`
      SELECT name, COUNT(*) AS uses, MAX(date) AS lastUsed FROM (
        SELECT origin AS name, date FROM transports WHERE origin IS NOT NULL
        UNION ALL
        SELECT destination AS name, date FROM transports WHERE destination IS NOT NULL
      ) GROUP BY name ORDER BY uses DESC, lastUsed DESC`),
    db.all<{ provider: string }>(sql`
      SELECT provider FROM transports WHERE provider IS NOT NULL
      GROUP BY provider ORDER BY MAX(date) DESC`),
    db.all<{ mode: string; trips: number }>(sql`
      SELECT mode, COUNT(*) AS trips FROM transports WHERE mode IS NOT NULL
      GROUP BY mode ORDER BY trips DESC`),
    db
      .select()
      .from(transports)
      .orderBy(desc(transports.date), sql`${transports.startTime} DESC NULLS LAST`, desc(transports.id))
      .limit(1),
  ]);

  return NextResponse.json({
    places,
    providers: providers.map((p) => p.provider),
    modes,
    latest: latest ?? null,
  } satisfies TransportSuggestions);
}
