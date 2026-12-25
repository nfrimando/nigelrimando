import { and, asc, desc, eq, gte, inArray, lt, lte, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { padelMatches, padelSets, persons } from "@/lib/schema";
import {
  MY_PERSON_ID,
  PADEL_FORMATS,
  groupDays,
  inFilter,
  peopleIn,
  toSessions,
  type MatchGroup,
  type PadelRow,
  type PadelFilter,
  type PersonRef,
} from "@/lib/padel-core";

export * from "@/lib/padel-core";

// Server-only padel loaders (they import the DB client).

const rowColumns = {
  id: padelSets.id,
  date: padelSets.date,
  matchId: padelSets.matchId,
  setNumber: padelSets.setNumber,
  teammateLeft: padelSets.teammateLeft,
  teammateRight: padelSets.teammateRight,
  opponentLeft: padelSets.opponentLeft,
  opponentRight: padelSets.opponentRight,
  gamesWon: padelSets.gamesWon,
  gamesLost: padelSets.gamesLost,
  format: padelSets.format,
  venue: padelSets.venue,
  courtNumber: padelSets.courtNumber,
  videoUrl: padelSets.videoUrl,
  notes: padelSets.notes,
  type: padelMatches.type,
};

/** Chronological order: date, then match (entry order), then set. */
const chrono = [asc(padelSets.date), asc(padelSets.matchId), asc(padelSets.setNumber)];

export async function loadRows(opts: { from?: string; dates?: string[] } = {}): Promise<PadelRow[]> {
  const where = and(
    opts.from ? gte(padelSets.date, opts.from) : undefined,
    opts.dates ? inArray(padelSets.date, opts.dates) : undefined,
  );
  return db
    .select(rowColumns)
    .from(padelSets)
    .innerJoin(padelMatches, eq(padelMatches.id, padelSets.matchId))
    .where(where)
    .orderBy(...chrono);
}

export async function loadPersons(ids?: number[]): Promise<Map<number, PersonRef>> {
  const rows = await db
    .select({ id: persons.id, name: persons.name, nickname: persons.nickname, imageUrl: persons.imageUrl })
    .from(persons)
    .where(ids ? inArray(persons.id, ids.length ? ids : [-1]) : undefined);
  return new Map(rows.map((p) => [p.id, p]));
}

/** Most recent play dates, newest first, matching the filter (and only days with video if asked). */
export async function recentDays(
  opts: { before?: string; limit: number; videoOnly?: boolean } & PadelFilter,
): Promise<string[]> {
  const p = opts.person;
  const rows = await db
    .select({ date: padelSets.date })
    .from(padelSets)
    .where(
      and(
        opts.before ? lt(padelSets.date, opts.before) : undefined,
        opts.from ? gte(padelSets.date, opts.from) : undefined,
        opts.to ? lte(padelSets.date, opts.to) : undefined,
        opts.venue ? eq(padelSets.venue, opts.venue) : undefined,
        p != null
          ? sql`${p} IN (${padelSets.teammateLeft}, ${padelSets.teammateRight}, ${padelSets.opponentLeft}, ${padelSets.opponentRight})`
          : undefined,
        opts.videoOnly ? sql`${padelSets.videoUrl} IS NOT NULL AND ${padelSets.videoUrl} <> ''` : undefined,
      ),
    )
    .groupBy(padelSets.date)
    .orderBy(desc(padelSets.date))
    .limit(opts.limit);
  return rows.map((r) => r.date);
}

// ── Admin helpers ────────────────────────────────────────────────────────────

/** Make set_number 1..n within a match (keeps order). Two passes so the unique index never trips. */
export async function renumberMatch(matchId: number) {
  await db.batch([
    db.run(sql`UPDATE padel_sets SET set_number = -set_number WHERE match_id = ${matchId}`),
    db.run(sql`
      WITH n AS (
        SELECT id, row_number() OVER (ORDER BY -set_number, id) AS sn
        FROM padel_sets WHERE match_id = ${matchId})
      UPDATE padel_sets SET set_number = n.sn FROM n WHERE n.id = padel_sets.id`),
  ]);
}

export type PickerPerson = PersonRef & { lastDate: string | null; sets: number; partnerSets: number };

/** Every person with how recently / how often they've played with or against me. */
export async function pickerPeople(): Promise<PickerPerson[]> {
  const rows = await db.all<{
    id: number;
    name: string;
    nickname: string | null;
    image_url: string | null;
    last_date: string | null;
    sets: number;
    partner_sets: number | null;
  }>(sql`
    SELECT p.id, p.name, p.nickname, p.image_url,
      MAX(x.date) AS last_date, COUNT(x.date) AS sets, SUM(x.partner) AS partner_sets
    FROM persons p LEFT JOIN (
      SELECT date, teammate_left AS pid, (teammate_right = ${MY_PERSON_ID}) AS partner FROM padel_sets
      UNION ALL SELECT date, teammate_right, (teammate_left = ${MY_PERSON_ID}) FROM padel_sets
      UNION ALL SELECT date, opponent_left, 0 FROM padel_sets
      UNION ALL SELECT date, opponent_right, 0 FROM padel_sets
    ) x ON x.pid = p.id
    WHERE p.id <> ${MY_PERSON_ID}
    GROUP BY p.id`);
  return rows.map((r) => ({
    id: Number(r.id),
    name: r.name,
    nickname: r.nickname,
    imageUrl: r.image_url,
    lastDate: r.last_date,
    sets: Number(r.sets),
    partnerSets: Number(r.partner_sets ?? 0),
  }));
}

/** videoUrl = the day's shared video: new sets get it, and it fills sets without one. */
export type DayDefaults = { venue: string | null; format: string | null; courtNumber: string | null; videoUrl: string | null };

export type PadelDayDetail = {
  date: string;
  matches: MatchGroup[];
  people: PickerPerson[];
  me: PersonRef | null;
  venues: string[]; // most recent first
  formats: string[];
  defaults: DayDefaults;
};

/**
 * The day's shared video: the URL on at least half of its sets. Usually one recording covers the whole
 * session; a URL on only a set or two is that set's own clip, not a day default.
 */
function dayVideo(rows: { videoUrl: string | null }[]): string | null {
  const counts = new Map<string, number>();
  for (const r of rows) if (r.videoUrl) counts.set(r.videoUrl, (counts.get(r.videoUrl) ?? 0) + 1);
  let best: string | null = null;
  let n = 0;
  for (const [url, c] of counts) if (c > n) [best, n] = [url, c];
  return best && n * 2 >= rows.length ? best : null;
}

export async function getPadelDay(date: string): Promise<PadelDayDetail> {
  const [rows, people, meMap, venueRows, formatRows] = await Promise.all([
    loadRows({ dates: [date] }),
    pickerPeople(),
    loadPersons([MY_PERSON_ID]),
    db
      .select({ venue: padelSets.venue, last: sql<string>`MAX(${padelSets.date})` })
      .from(padelSets)
      .where(sql`${padelSets.venue} IS NOT NULL AND ${padelSets.venue} <> ''`)
      .groupBy(padelSets.venue)
      .orderBy(desc(sql`MAX(${padelSets.date})`)),
    db
      .select({ format: padelSets.format, n: sql<number>`COUNT(*)` })
      .from(padelSets)
      .where(sql`${padelSets.format} IS NOT NULL AND ${padelSets.format} <> ''`)
      .groupBy(padelSets.format)
      .orderBy(desc(sql`COUNT(*)`)),
  ]);

  const day = groupDays(rows)[0];
  // Never pre-fill from earlier days: a new day starts blank so nothing gets logged at the wrong venue.
  // Venue and format carry over from this day's own sets; court is never pre-filled (it changes per match).
  const lastToday = rows[rows.length - 1];
  const formats = [...new Set([...formatRows.map((f) => f.format!), ...PADEL_FORMATS])];

  return {
    date,
    matches: day?.matches ?? [],
    people,
    me: meMap.get(MY_PERSON_ID) ?? null,
    venues: venueRows.map((v) => v.venue!),
    formats,
    defaults: { venue: lastToday?.venue ?? null, format: lastToday?.format ?? null, courtNumber: null, videoUrl: dayVideo(rows) },
  };
}

export type PadelDaySummary = {
  date: string;
  venues: string[];
  matches: number;
  sets: number;
  wins: number;
  hasVideo: boolean;
  types: string[];
  /** Only with a person filter: sets where they were my partner (the rest they were an opponent). */
  partnerSets?: number;
};

/**
 * Padel days, newest first. With `person`, only days they played, and every count (sets, W–L,
 * matches) covers just the sets they were in.
 */
export async function daySummaries(
  page: number,
  limit: number,
  person?: number,
): Promise<{ data: PadelDaySummary[]; totalPages: number }> {
  const withPerson =
    person != null
      ? sql`${person} IN (${padelSets.teammateLeft}, ${padelSets.teammateRight}, ${padelSets.opponentLeft}, ${padelSets.opponentRight})`
      : undefined;
  const [rows, [{ total }]] = await Promise.all([
    db
      .select({
        date: padelSets.date,
        venues: sql<string | null>`GROUP_CONCAT(DISTINCT ${padelSets.venue})`,
        matches: sql<number>`COUNT(DISTINCT ${padelSets.matchId})`,
        sets: sql<number>`COUNT(*)`,
        wins: sql<number>`SUM(${padelSets.gamesWon} > ${padelSets.gamesLost})`,
        hasVideo: sql<number>`MAX(COALESCE(${padelSets.videoUrl}, '') <> '')`,
        types: sql<string>`GROUP_CONCAT(DISTINCT ${padelMatches.type})`,
        partnerSets: sql<number>`SUM(${person ?? -1} IN (${padelSets.teammateLeft}, ${padelSets.teammateRight}))`,
      })
      .from(padelSets)
      .innerJoin(padelMatches, eq(padelMatches.id, padelSets.matchId))
      .where(withPerson)
      .groupBy(padelSets.date)
      .orderBy(desc(padelSets.date))
      .limit(limit)
      .offset((page - 1) * limit),
    db.select({ total: sql<number>`COUNT(DISTINCT ${padelSets.date})` }).from(padelSets).where(withPerson),
  ]);
  return {
    data: rows.map((r) => ({
      date: r.date,
      venues: r.venues ? r.venues.split(",") : [],
      matches: Number(r.matches),
      sets: Number(r.sets),
      wins: Number(r.wins),
      hasVideo: Boolean(Number(r.hasVideo)),
      types: r.types ? r.types.split(",") : [],
      ...(person != null ? { partnerSets: Number(r.partnerSets ?? 0) } : {}),
    })),
    totalPages: Math.max(1, Math.ceil(Number(total) / limit)),
  };
}


// ── Public sessions feed ─────────────────────────────────────────────────────

export async function loadSessions(opts: { before?: string; videoOnly?: boolean; limit?: number } & PadelFilter = {}) {
  const limit = opts.limit ?? 6;
  const dates = await recentDays({ ...opts, limit: limit + 1 });
  const page = dates.slice(0, limit);
  // Days are picked by the filter; within a day, show only the sets that match it too.
  const rows = page.length ? (await loadRows({ dates: page })).filter((r) => inFilter(r, opts)) : [];
  const people = await loadPersons(peopleIn(rows));
  return { days: toSessions(groupDays(rows), people), hasMore: dates.length > limit };
}
