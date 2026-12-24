import type { PadelMatchType } from "@/lib/schema";

// Pure padel types and helpers: safe to import from client components.

/** persons.id of the site owner — always on the "teammate" side of padel_sets. */
export const MY_PERSON_ID = 292;

export const PADEL_FORMATS = ["one deuce, one golden", "two deuce, one golden", "regular deuce", "golden point"];

export type PersonRef = { id: number; name: string; nickname: string | null; imageUrl: string | null };

export type PadelRow = {
  id: number;
  date: string;
  matchId: number;
  setNumber: number;
  teammateLeft: number;
  teammateRight: number;
  opponentLeft: number;
  opponentRight: number;
  gamesWon: number;
  gamesLost: number;
  format: string | null;
  venue: string | null;
  courtNumber: string | null;
  videoUrl: string | null;
  notes: string | null;
  type: PadelMatchType;
};

// ── Pure helpers ─────────────────────────────────────────────────────────────

export const won = (r: { gamesWon: number; gamesLost: number }) => r.gamesWon > r.gamesLost;

export type Lineup = { mySide: "left" | "right"; partnerId: number; opponentLeft: number; opponentRight: number };

export function lineupOf(r: PadelRow | { teammateLeft: number; teammateRight: number; opponentLeft: number; opponentRight: number }): Lineup {
  const meLeft = r.teammateLeft === MY_PERSON_ID;
  return {
    mySide: meLeft ? "left" : "right",
    partnerId: meLeft ? r.teammateRight : r.teammateLeft,
    opponentLeft: r.opponentLeft,
    opponentRight: r.opponentRight,
  };
}

export function lineupToColumns(l: Lineup) {
  return {
    teammateLeft: l.mySide === "left" ? MY_PERSON_ID : l.partnerId,
    teammateRight: l.mySide === "left" ? l.partnerId : MY_PERSON_ID,
    opponentLeft: l.opponentLeft,
    opponentRight: l.opponentRight,
  };
}

export function displayName(p: { name: string; nickname?: string | null } | undefined, fallbackId?: number): string {
  if (!p) return fallbackId != null ? `#${fallbackId}` : "?";
  return p.nickname || p.name;
}

// ── Stats for the public page ────────────────────────────────────────────────

export type WinLoss = { sets: number; wins: number; losses: number; winRate: number };

const rec = (sets: number, wins: number): WinLoss => ({
  sets,
  wins,
  losses: sets - wins,
  winRate: sets ? wins / sets : 0,
});

export type PersonStat = WinLoss & {
  id: number;
  lastDate: string;
  recent: { date: string; score: string; won: boolean; videoUrl: string | null }[];
};

export type MonthStat = WinLoss & { month: string };

export type PadelStats = {
  overall: WinLoss;
  months: MonthStat[];
  form: boolean[]; // last 10, oldest → newest
  currentStreak: { won: boolean; length: number } | null;
  longestWinStreak: number;
  bestMonth: MonthStat | null;
  partners: PersonStat[];
  opponents: PersonStat[];
  sides: { left: WinLoss; right: WinLoss };
  venues: (WinLoss & { name: string })[];
  scorelines: { score: string; count: number; won: boolean }[];
  close: WinLoss; // sets decided 7-5 / 7-6 or 5-7 / 6-7
  days: number;
};

/** rows must be chronological (see loadRows). */
export function computeStats(rows: PadelRow[]): PadelStats {
  const wins = rows.filter(won).length;

  const monthMap = new Map<string, { sets: number; wins: number }>();
  const partnerMap = new Map<number, PersonStat>();
  const opponentMap = new Map<number, PersonStat>();
  const venueMap = new Map<string, { sets: number; wins: number }>();
  const scoreMap = new Map<string, { count: number; won: boolean }>();
  const side = { left: { sets: 0, wins: 0 }, right: { sets: 0, wins: 0 } };
  let close = { sets: 0, wins: 0 };
  let longest = 0;
  let run = 0;

  const bump = (m: Map<number, PersonStat>, id: number, r: PadelRow, w: boolean) => {
    const cur = m.get(id) ?? { id, ...rec(0, 0), lastDate: r.date, recent: [] };
    cur.sets += 1;
    if (w) cur.wins += 1;
    cur.lastDate = r.date;
    cur.recent.push({ date: r.date, score: `${r.gamesWon}-${r.gamesLost}`, won: w, videoUrl: r.videoUrl });
    if (cur.recent.length > 5) cur.recent.shift();
    m.set(id, cur);
  };

  for (const r of rows) {
    const w = won(r);
    const month = r.date.slice(0, 7);
    const mm = monthMap.get(month) ?? { sets: 0, wins: 0 };
    mm.sets += 1;
    if (w) mm.wins += 1;
    monthMap.set(month, mm);

    const l = lineupOf(r);
    side[l.mySide].sets += 1;
    if (w) side[l.mySide].wins += 1;
    if (l.partnerId !== MY_PERSON_ID) bump(partnerMap, l.partnerId, r, w);
    for (const o of [r.opponentLeft, r.opponentRight]) if (o !== MY_PERSON_ID) bump(opponentMap, o, r, w);

    if (r.venue) {
      const v = venueMap.get(r.venue) ?? { sets: 0, wins: 0 };
      v.sets += 1;
      if (w) v.wins += 1;
      venueMap.set(r.venue, v);
    }

    const score = `${r.gamesWon}-${r.gamesLost}`;
    const s = scoreMap.get(score) ?? { count: 0, won: w };
    s.count += 1;
    scoreMap.set(score, s);

    if (Math.max(r.gamesWon, r.gamesLost) === 7) {
      close = { sets: close.sets + 1, wins: close.wins + (w ? 1 : 0) };
    }

    run = w ? run + 1 : 0;
    longest = Math.max(longest, run);
  }

  const results = rows.map(won);
  let currentStreak: PadelStats["currentStreak"] = null;
  if (results.length) {
    const last = results[results.length - 1];
    let n = 0;
    for (let i = results.length - 1; i >= 0 && results[i] === last; i--) n++;
    currentStreak = { won: last, length: n };
  }

  const finish = (m: Map<number, PersonStat>) =>
    [...m.values()].map((p) => ({ ...p, losses: p.sets - p.wins, winRate: p.sets ? p.wins / p.sets : 0 }));

  const months = [...monthMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, m]) => ({ month, ...rec(m.sets, m.wins) }));
  const bestMonth = months.filter((m) => m.sets >= 10).sort((a, b) => b.winRate - a.winRate)[0] ?? null;

  return {
    overall: rec(rows.length, wins),
    months,
    form: results.slice(-10),
    currentStreak,
    longestWinStreak: longest,
    bestMonth,
    partners: finish(partnerMap),
    opponents: finish(opponentMap),
    sides: { left: rec(side.left.sets, side.left.wins), right: rec(side.right.sets, side.right.wins) },
    venues: [...venueMap.entries()]
      .map(([name, v]) => ({ name, ...rec(v.sets, v.wins) }))
      .sort((a, b) => b.sets - a.sets),
    scorelines: [...scoreMap.entries()]
      .map(([score, s]) => ({ score, ...s }))
      .sort((a, b) => b.count - a.count),
    close: rec(close.sets, close.wins),
    days: new Set(rows.map((r) => r.date)).size,
  };
}

// ── Grouping by day / match (sessions view + admin editor) ──────────────────

export type MatchGroup = {
  id: number;
  type: PadelMatchType;
  sets: PadelRow[];
};

export type DayGroup = { date: string; venues: string[]; matches: MatchGroup[] };

/** Group chronological rows into days (newest first) and matches (entry order). */
export function groupDays(rows: PadelRow[]): DayGroup[] {
  const days = new Map<string, DayGroup>();
  for (const r of rows) {
    const day = days.get(r.date) ?? { date: r.date, venues: [], matches: [] };
    if (r.venue && !day.venues.includes(r.venue)) day.venues.push(r.venue);
    let m = day.matches.find((x) => x.id === r.matchId);
    if (!m) {
      m = { id: r.matchId, type: r.type, sets: [] };
      day.matches.push(m);
    }
    m.sets.push(r);
    days.set(r.date, day);
  }
  return [...days.values()].sort((a, b) => b.date.localeCompare(a.date));
}

// ── Request parsing (admin APIs) ─────────────────────────────────────────────

export function parseLineup(v: unknown): Lineup | null {
  if (!v || typeof v !== "object") return null;
  const o = v as Record<string, unknown>;
  const ids = [o.partnerId, o.opponentLeft, o.opponentRight].map(Number);
  if (o.mySide !== "left" && o.mySide !== "right") return null;
  if (ids.some((x) => !Number.isInteger(x) || x <= 0 || x === MY_PERSON_ID)) return null;
  if (new Set(ids).size !== 3) return null;
  return { mySide: o.mySide, partnerId: ids[0], opponentLeft: ids[1], opponentRight: ids[2] };
}

export type SetFields = {
  gamesWon?: number;
  gamesLost?: number;
  format?: string | null;
  venue?: string | null;
  courtNumber?: string | null;
  videoUrl?: string | null;
  notes?: string | null;
};

/** Pick the editable per-set fields present in `body`; text is trimmed, "" → null. */
export function parseSetFields(body: Record<string, unknown>): SetFields | { error: string } {
  const out: SetFields = {};
  for (const k of ["gamesWon", "gamesLost"] as const) {
    if (body[k] === undefined) continue;
    const v = Number(body[k]);
    if (!Number.isInteger(v) || v < 0 || v > 30) return { error: `Bad ${k}` };
    out[k] = v;
  }
  for (const k of ["format", "venue", "courtNumber", "videoUrl", "notes"] as const) {
    if (body[k] === undefined) continue;
    out[k] = body[k] == null ? null : String(body[k]).trim() || null;
  }
  return out;
}

export function peopleIn(rows: PadelRow[]): number[] {
  const ids = new Set<number>();
  for (const r of rows) [r.teammateLeft, r.teammateRight, r.opponentLeft, r.opponentRight].forEach((id) => ids.add(id));
  return [...ids];
}


// ── Public display ───────────────────────────────────────────────────────────

export type PublicPerson = { id: number; name: string; imageUrl: string | null };

/** Public pages show a nickname, else "First L."; photos only for people with a nickname. */
export function publicPerson(p: PersonRef | undefined, id: number): PublicPerson {
  if (!p) return { id, name: "Guest", imageUrl: null };
  let name = p.nickname || p.name;
  if (!p.nickname) {
    const parts = p.name.trim().split(/\s+/);
    if (parts.length > 1) name = `${parts.slice(0, -1).join(" ")} ${parts[parts.length - 1][0]}.`;
  }
  return { id, name, imageUrl: p.nickname ? p.imageUrl : null };
}

export type SessionSet = {
  id: number;
  gamesWon: number;
  gamesLost: number;
  videoUrl: string | null;
  courtNumber: string | null;
};
export type SessionMatch = {
  id: number;
  type: PadelMatchType;
  partner: PublicPerson;
  opponents: [PublicPerson, PublicPerson];
  sets: SessionSet[];
};
export type SessionDay = { date: string; venues: string[]; matches: SessionMatch[] };

export function toSessions(days: DayGroup[], people: Map<number, PersonRef>): SessionDay[] {
  return days.map((d) => ({
    date: d.date,
    venues: d.venues,
    matches: d.matches.map((m) => {
      const l = lineupOf(m.sets[m.sets.length - 1]);
      return {
        id: m.id,
        type: m.type,
        partner: publicPerson(people.get(l.partnerId), l.partnerId),
        opponents: [
          publicPerson(people.get(l.opponentLeft), l.opponentLeft),
          publicPerson(people.get(l.opponentRight), l.opponentRight),
        ],
        sets: m.sets.map((s) => ({
          id: s.id,
          gamesWon: s.gamesWon,
          gamesLost: s.gamesLost,
          videoUrl: s.videoUrl,
          courtNumber: s.courtNumber,
        })),
      };
    }),
  }));
}

// ── Time buckets (form chart) ────────────────────────────────────────────────

export type Bucket = { key: string; sets: number; wins: number; winRate: number | null };

function ymdLocal(d: Date): string {
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
}

function bucketKey(date: string, period: "week" | "month"): string {
  if (period === "month") return date.slice(0, 7);
  const [y, m, d] = date.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  const dow = dt.getDay();
  dt.setDate(dt.getDate() - (dow === 0 ? 6 : dow - 1)); // Monday
  return ymdLocal(dt);
}

/** Sets and win rate per week/month from `from` to `to`, with empty buckets kept so the axis is continuous. */
export function bucketize(rows: PadelRow[], period: "week" | "month", from: string, to: string): Bucket[] {
  const map = new Map<string, { sets: number; wins: number }>();
  for (const r of rows) {
    const k = bucketKey(r.date, period);
    const b = map.get(k) ?? { sets: 0, wins: 0 };
    b.sets += 1;
    if (won(r)) b.wins += 1;
    map.set(k, b);
  }
  const out: Bucket[] = [];
  const end = bucketKey(to, period);
  let k = bucketKey(from, period);
  for (let guard = 0; guard < 600; guard++) {
    const b = map.get(k) ?? { sets: 0, wins: 0 };
    out.push({ key: k, ...b, winRate: b.sets ? b.wins / b.sets : null });
    if (k >= end) break;
    if (period === "month") {
      const [y, m] = k.split("-").map(Number);
      k = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, "0")}`;
    } else {
      const [y, m, d] = k.split("-").map(Number);
      k = ymdLocal(new Date(y, m - 1, d + 7));
    }
  }
  return out;
}

// ── Filters (public page) ────────────────────────────────────────────────────

/** Inclusive date range plus optional venue / person (a person matches as partner or opponent). */
export type PadelFilter = { from?: string; to?: string; venue?: string; person?: number };

export function inFilter(r: PadelRow, f: PadelFilter): boolean {
  if (f.from && r.date < f.from) return false;
  if (f.to && r.date > f.to) return false;
  if (f.venue && r.venue !== f.venue) return false;
  if (f.person != null && ![r.teammateLeft, r.teammateRight, r.opponentLeft, r.opponentRight].includes(f.person)) return false;
  return true;
}

/** Query-string form of a filter, for links and the sessions API. */
export function filterQuery(f: PadelFilter): URLSearchParams {
  const q = new URLSearchParams();
  if (f.from) q.set("from", f.from);
  if (f.to) q.set("to", f.to);
  if (f.venue) q.set("venue", f.venue);
  if (f.person != null) q.set("person", String(f.person));
  return q;
}
