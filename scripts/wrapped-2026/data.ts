// 2026 Wrapped: every number in the report and cards is computed here, from SELECTs only.
// Returns aggregates only (counts, per-day values, top lists). No names, notes or peso amounts.
// Brief: docs/wrapped-2026.md
import { createClient, type InValue } from "@libsql/client";
import { shopBreakdown } from "../../lib/habits";
import { LOG_ALL_SINCE } from "../../lib/interactions-stats";
import { CATEGORY_LABEL, type LabelCategory } from "../../lib/people";
import { MY_PERSON_ID } from "../../lib/padel-core";

export const YEAR = 2026;
const FROM = `${YEAR}-01-01`;
const TO = `${YEAR}-12-31`;
const MILKTEA_HABIT_ID = 14;
export const MILKTEA_PRICE_EST = 120; // PHP per cup, a flat estimate (brief → Privacy exception)

// ── DB (read-only) ───────────────────────────────────────────────────────────

const client = createClient({
  url: process.env.TURSO_DATABASE_URL!,
  authToken: process.env.TURSO_AUTH_TOKEN,
});

async function select<T = Record<string, unknown>>(sql: string, args: InValue[] = []): Promise<T[]> {
  if (!/^\s*(select|with)\b/i.test(sql)) throw new Error(`[wrapped] read-only: refusing non-SELECT: ${sql.slice(0, 60)}`);
  const r = await client.execute({ sql, args });
  return r.rows as unknown as T[];
}

// ── Dates (PH-local 'YYYY-MM-DD'; parse as local Dates, see CLAUDE.md) ───────

export const pad = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parse = (s: string) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
export const weekday = (s: string) => (parse(s).getDay() + 6) % 7; // 0 = Mon
export const month = (s: string) => Number(s.slice(5, 7)) - 1;

export const YEAR_DAYS: string[] = (() => {
  const out: string[] = [];
  for (let d = new Date(YEAR, 0, 1); d.getFullYear() === YEAR; d.setDate(d.getDate() + 1)) out.push(iso(d));
  return out;
})();

/** Longest run of consecutive calendar days in `days` (a set of dates). */
function longestRun(days: Set<string>): { length: number; start: string | null; end: string | null } {
  let best = { length: 0, start: null as string | null, end: null as string | null };
  let len = 0, start = "";
  for (const d of YEAR_DAYS) {
    if (days.has(d)) {
      if (len === 0) start = d;
      len++;
      if (len > best.length) best = { length: len, start, end: d };
    } else len = 0;
  }
  return best;
}

/** Longest stretch of consecutive days NOT in `days`, within [first, last]. */
function longestGap(days: Set<string>, first: string, last: string) {
  const inRange = new Set(YEAR_DAYS.filter((d) => d >= first && d <= last && !days.has(d)));
  return longestRun(inRange);
}

function tally<T>(xs: T[]): Map<T, number> {
  const m = new Map<T, number>();
  for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1);
  return m;
}
const topOf = <T,>(m: Map<T, number>) => [...m].sort((a, b) => b[1] - a[1]);
const zeros = (n: number) => Array<number>(n).fill(0);

/** Per-day grid values. `null` = not logged (only topics that log every day can say this). */
export type GridValues = Record<string, number | null>;

// ── Milk tea ────────────────────────────────────────────────────────────────

async function milkTea() {
  const rows = await select<{ date: string; v: number; t: string | null }>(
    `select date, numeric_value v, text_value t from habit_entries where habit_id = ? and date between ? and ?`,
    [MILKTEA_HABIT_ID, FROM, TO],
  );
  const values: GridValues = {};
  for (const r of rows) values[r.date] = Number(r.v ?? 0);
  const logged = rows.length;
  const cups = rows.reduce((s, r) => s + Number(r.v ?? 0), 0);
  const teaDays = new Set(rows.filter((r) => r.v > 0).map((r) => r.date));
  const zeroDays = rows.filter((r) => !(r.v > 0)).length;
  const maxCups = Math.max(0, ...rows.map((r) => Number(r.v)));
  const maxDays = rows.filter((r) => Number(r.v) === maxCups).map((r) => r.date).sort();

  const byMonth = zeros(12);
  for (const r of rows) byMonth[month(r.date)] += Number(r.v);
  const wdCups = zeros(7), wdLogged = zeros(7);
  for (const r of rows) {
    wdCups[weekday(r.date)] += Number(r.v);
    wdLogged[weekday(r.date)]++;
  }
  const wdAvg = wdCups.map((c, i) => (wdLogged[i] ? c / wdLogged[i] : 0));

  const shops = shopBreakdown(rows.map((r) => ({ date: r.date, v: Number(r.v), t: r.t })), 5);

  return {
    values, logged, cups, teaDays: teaDays.size, zeroDays, maxCups, maxDays,
    byMonth, wdAvg,
    streak: longestRun(teaDays),
    estSpend: cups * MILKTEA_PRICE_EST,
    shops: { top: shops.top, known: shops.known, cups: shops.cups },
    perDrinkingDay: teaDays.size ? cups / teaDays.size : 0,
  };
}

// ── E-bike ──────────────────────────────────────────────────────────────────

async function ebike(padelVenues: Set<string>) {
  const rows = await select<{ date: string; s: string | null; e: string | null; dest: string | null }>(
    `select date, start_time s, end_time e, destination dest from transports
     where mode = 'ebike' and date between ? and ? order by date, start_time`,
    [FROM, TO],
  );
  const perDay = tally(rows.map((r) => r.date));
  const values: GridValues = Object.fromEntries(perDay);
  const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
  let minutes = 0, timed = 0;
  const hours = zeros(24);
  for (const r of rows) {
    if (r.s) hours[Number(r.s.slice(0, 2))]++;
    if (r.s && r.e && mins(r.e) > mins(r.s)) {
      minutes += mins(r.e) - mins(r.s);
      timed++;
    }
  }
  const wd = zeros(7);
  for (const r of rows) wd[weekday(r.date)]++;
  const byMonth = zeros(12);
  for (const r of rows) byMonth[month(r.date)]++;
  // Only padel venues may be named (brief → Privacy). Everything else stays an anonymous count.
  const toPadel = rows.filter((r) => r.dest && padelVenues.has(r.dest.trim().toLowerCase()));
  const padelDest = topOf(tally(toPadel.map((r) => r.dest!.trim())));
  const maxRides = Math.max(0, ...perDay.values());

  return {
    values, rides: rows.length, rideDays: perDay.size, minutes, timed,
    hours, wd, byMonth, maxRides,
    maxRideDays: [...perDay].filter(([, n]) => n === maxRides).length,
    streak: longestRun(new Set(perDay.keys())),
    padelRides: toPadel.length, topPadelDest: padelDest.slice(0, 3).map(([name, n]) => ({ name, n })),
    avgRide: timed ? minutes / timed : 0,
  };
}

// ── Padel ───────────────────────────────────────────────────────────────────

async function padel() {
  type Row = { date: string; match_id: number; set_number: number; venue: string | null; gw: number; gl: number; tl: number | null; tr: number | null; ol: number | null; or_: number | null };
  const q = (from: string, to: string) =>
    select<Row>(
      `select date, match_id, set_number, venue, games_won gw, games_lost gl,
              teammate_left tl, teammate_right tr, opponent_left ol, opponent_right or_
       from padel_sets where date between ? and ? order by date, match_id, set_number`,
      [from, to],
    );
  const rows = await q(FROM, TO);
  const prev = await q(`${YEAR - 1}-01-01`, `${YEAR - 1}-12-31`);

  const won = (r: Row) => r.gw > r.gl;
  const perDay = tally(rows.map((r) => r.date));
  const byMonth = zeros(12), winsByMonth = zeros(12);
  for (const r of rows) {
    byMonth[month(r.date)]++;
    if (won(r)) winsByMonth[month(r.date)]++;
  }
  const people = new Set<number>();
  for (const r of rows) for (const p of [r.tl, r.tr, r.ol, r.or_]) if (p != null && p !== MY_PERSON_ID) people.add(p);

  let run = 0, bestRun = 0;
  for (const r of rows) {
    run = won(r) ? run + 1 : 0;
    bestRun = Math.max(bestRun, run);
  }
  const maxSets = Math.max(0, ...perDay.values());

  return {
    values: Object.fromEntries(perDay) as GridValues,
    sets: rows.length, days: perDay.size,
    matches: new Set(rows.map((r) => r.match_id)).size,
    won: rows.filter(won).length,
    gamesWon: rows.reduce((s, r) => s + r.gw, 0), gamesLost: rows.reduce((s, r) => s + r.gl, 0),
    byMonth, winsByMonth,
    venues: topOf(tally(rows.filter((r) => r.venue).map((r) => r.venue!.trim()))).map(([name, n]) => ({ name, n })),
    people: people.size,
    bestWinRun: bestRun,
    maxSets, maxSetDays: [...perDay].filter(([, n]) => n === maxSets).length,
    prev: { sets: prev.length, won: prev.filter(won).length, days: new Set(prev.map((r) => r.date)).size },
  };
}

// ── People (group-level only: no names, no sentiment) ────────────────────────

async function people() {
  // Presence only: a day is lit if anyone was logged. Never volume (logging changed on LOG_ALL_SINCE).
  const days = await select<{ d: string }>(
    `select distinct entry_date d from interactions where entry_date between ? and ?`,
    [FROM, TO],
  );
  // Every label has its top-level group's category (API-enforced), so l.category is the rolled-up category.
  const cat = await select<{ d: string; c: LabelCategory }>(
    `select distinct il.entry_date d, l.category c
     from interaction_labels il join relationship_labels l on l.id = il.label_id
     where il.entry_date between ? and ?`,
    [FROM, TO],
  );
  const groups = await select<{ n: number }>(
    `select count(distinct la.ancestor_id) n
     from interaction_labels il
     join label_ancestors la on la.label_id = il.label_id
     join relationship_labels r on r.id = la.ancestor_id and r.parent_id is null
     where il.entry_date between ? and ?`,
    [FROM, TO],
  );

  // New faces: people whose first-ever interaction (history goes back to 2023) falls in the year, and whether
  // they came in through the top-level "Padel" group that day. Counts and dates only, never who.
  const firsts = await select<{ f: string; padel: number }>(
    `select x.f,
            max(case when r.name = 'Padel' then 1 else 0 end) padel
     from (select person_id, min(entry_date) f from interactions group by person_id) x
     left join interaction_labels il on il.person_id = x.person_id and il.entry_date = x.f
     left join label_ancestors la on la.label_id = il.label_id
     left join relationship_labels r on r.id = la.ancestor_id and r.parent_id is null
     where x.f between ? and ?
     group by x.person_id`,
    [FROM, TO],
  );
  const people = await select<{ n: number }>(
    `select count(distinct person_id) n from interactions where entry_date between ? and ?`,
    [FROM, TO],
  );

  const logged = new Set(days.map((r) => r.d));
  const byCat = new Map<LabelCategory, Set<string>>();
  for (const r of cat) {
    if (!byCat.has(r.c)) byCat.set(r.c, new Set());
    byCat.get(r.c)!.add(r.d);
  }
  const isWeekend = (d: string) => weekday(d) >= 5;
  const loggedWe = [...logged].filter(isWeekend).length;
  const loggedWd = logged.size - loggedWe;
  const presence = [...byCat]
    .map(([c, s]) => {
      const we = [...s].filter(isWeekend).length;
      return {
        category: c, label: CATEGORY_LABEL[c], days: s.size,
        share: s.size / logged.size,
        weekendShare: loggedWe ? we / loggedWe : 0,
        weekdayShare: loggedWd ? (s.size - we) / loggedWd : 0,
        streak: longestRun(s),
      };
    })
    .sort((a, b) => b.days - a.days);

  return {
    values: Object.fromEntries([...logged].map((d) => [d, 1])) as GridValues,
    loggedDays: logged.size,
    presence,
    groups: Number(groups[0]?.n ?? 0),
    /** Categories present per day (presence only, no names), for the striped people grid. */
    dayCats: (() => {
      const m: Record<string, LabelCategory[]> = {};
      for (const r of cat) (m[r.d] ??= []).push(r.c);
      return m;
    })(),
    /** People seen this year (a floor before LOG_ALL_SINCE, when only the top five a day were logged). */
    people: Number(people[0]?.n ?? 0),
    /** First-ever meetings this year: one entry per new person (date, met through padel). */
    newFaces: firsts.map((r) => ({ date: r.f, padel: Number(r.padel) === 1 })),
    logAllSince: LOG_ALL_SINCE,
  };
}

// ── Gym ─────────────────────────────────────────────────────────────────────

async function gym(padelDays: Set<string>) {
  const workouts = await select<{ date: string }>(`select date from workouts where date between ? and ?`, [FROM, TO]);
  const prevWorkouts = await select<{ n: number }>(`select count(*) n from workouts where date between ? and ?`, [`${YEAR - 1}-01-01`, `${YEAR - 1}-12-31`]);
  const sets = await select<{ date: string; ex: string; v: number | null; m: string | null }>(
    `select s.date, e.name ex, s.value v, s.measure m from sets s join exercises e on e.id = s.exercise_id
     where s.date between ? and ? and s.actual > 0`,
    [FROM, TO],
  );
  // Records: compare like with like (kg vs kg). Bodyweight sets (value NULL) are skipped.
  const prs = await select<{ ex: string; before: number; now: number }>(
    `select e.name ex,
            max(case when s.date between ? and ? then s.value end) before,
            max(case when s.date between ? and ? then s.value end) now
     from sets s join exercises e on e.id = s.exercise_id
     where s.actual > 0 and s.measure = 'kg' and s.value is not null
     group by e.id having now > before order by now - before desc`,
    [`${YEAR - 1}-01-01`, `${YEAR - 1}-12-31`, FROM, TO],
  );
  const units = tally(sets.filter((s) => s.v != null).map((s) => s.m ?? "?"));

  const days = new Set(workouts.map((w) => w.date));
  const setsPerDay = tally(sets.map((s) => s.date));
  const wd = zeros(7);
  for (const d of days) wd[weekday(d)]++;
  const byMonth = zeros(12);
  for (const d of days) byMonth[month(d)]++;
  const sorted = [...days].sort();
  const heaviest = sets.filter((s) => s.m === "kg" && s.v != null).sort((a, b) => b.v! - a.v!)[0];

  return {
    values: Object.fromEntries([...days].map((d) => [d, setsPerDay.get(d) ?? 1])) as GridValues,
    workouts: workouts.length, days: days.size, sets: sets.length,
    prevWorkouts: Number(prevWorkouts[0]?.n ?? 0),
    topExercises: topOf(tally(sets.map((s) => s.ex))).slice(0, 5).map(([name, n]) => ({ name, n })),
    records: prs.map((p) => ({ name: p.ex, before: Number(p.before), now: Number(p.now) })),
    heaviest: heaviest ? { name: heaviest.ex, kg: Number(heaviest.v) } : null,
    allKg: [...units.keys()].every((u) => u === "kg"),
    wd, byMonth,
    doubleDays: [...days].filter((d) => padelDays.has(d)).length,
    longestBreak: sorted.length ? longestGap(days, sorted[0], sorted[sorted.length - 1]) : null,
  };
}

// ── All ─────────────────────────────────────────────────────────────────────

export async function loadWrapped() {
  const venueRows = await select<{ v: string }>(`select distinct venue v from padel_sets where venue is not null`);
  const padelVenues = new Set(venueRows.map((r) => r.v.trim().toLowerCase()));

  const [tea, bike, pad, ppl] = await Promise.all([milkTea(), ebike(padelVenues), padel(), people()]);
  const g = await gym(new Set(Object.keys(pad.values)));

  // Last logged day across every source, capped at Dec 31. Later days are "not logged yet".
  const lastLogged = [tea.values, bike.values, pad.values, ppl.values, g.values]
    .flatMap((v) => Object.keys(v))
    .reduce((a, b) => (b > a ? b : a), FROM);
  const elapsed = YEAR_DAYS.filter((d) => d <= lastLogged).length;

  return { year: YEAR, lastLogged, elapsed, tea, bike, pad, ppl, g };
}

export type Wrapped = Awaited<ReturnType<typeof loadWrapped>>;

/** For the privacy guard: strings that must never appear in the output. Never written anywhere. */
export async function loadBannedTerms() {
  // Everyone except me: my own name is the site's byline.
  const persons = await select<{ name: string; nickname: string | null }>(`select name, nickname from persons where id != ?`, [MY_PERSON_ID]);
  const places = await select<{ p: string }>(
    `select distinct destination p from transports where destination is not null
     union select distinct origin from transports where origin is not null`,
  );
  const venues = new Set(
    (await select<{ v: string }>(`select distinct venue v from padel_sets where venue is not null`)).map((r) => r.v.trim().toLowerCase()),
  );
  const nameParts = persons.flatMap((p) => [p.name, ...(p.name ?? "").split(/\s+/), p.nickname ?? ""]);
  return {
    names: [...new Set(nameParts.map((s) => s.trim()).filter((s) => s.length >= 4))],
    places: [...new Set(places.map((r) => r.p.trim()).filter((p) => p.length >= 3 && !venues.has(p.toLowerCase())))],
    words: ["wife", "mood", "journal entry"],
    venues: [...venues],
  };
}

export async function closeDb() {
  client.close();
}
