// Habit stats + personality for the public habits journal. Pure and client-safe: no I/O.
// Dates are 'YYYY-MM-DD' strings in PH local time; parse them as local Dates (see CLAUDE.md).

export type ValueType = "binary" | "scaled" | "count";
export type Entry = { date: string; v: number; t?: string | null };
export type IconKind = "cup" | "moon" | "capsule" | "heart" | "people" | "dot";

// ── Theme / copy per habit ──────────────────────────────────────────────────

export type HabitTheme = {
  tint: string; // muted, in-palette
  rgb: string; // same colour as "r, g, b" for alpha shades
  icon: IconKind;
  /** "Saturdays are ___" */
  dayNoun: string;
  /** Labels for the 5 levels 0..4 (count uses unit instead). */
  levels?: [string, string, string, string, string];
  unit?: [string, string]; // count: singular, plural
};

const FALLBACK: HabitTheme = { tint: "#4E6877", rgb: "78, 104, 119", icon: "dot", dayNoun: "good days" };

export const HABIT_THEME: Record<string, HabitTheme> = {
  milktea: { tint: "#8B6C61", rgb: "139, 108, 97", icon: "cup", dayNoun: "milk-tea days", unit: ["cup", "cups"] },
  sleep: {
    tint: "#3E5663",
    rgb: "62, 86, 99",
    icon: "moon",
    dayNoun: "the best-slept nights",
    levels: ["awful sleep", "rough sleep", "okay sleep", "good sleep", "great sleep"],
  },
  creatine: {
    tint: "#5E8365",
    rgb: "94, 131, 101",
    icon: "capsule",
    dayNoun: "the most reliable scoop days",
    levels: ["skipped", "skipped", "half dose", "half dose", "full scoop"],
  },
  wife: {
    tint: "#9A6B72",
    rgb: "154, 107, 114",
    icon: "heart",
    dayNoun: "date days",
    levels: ["no real time", "a little time", "some time", "good time", "quality day"],
  },
  socialise: {
    tint: "#4E6877",
    rgb: "78, 104, 119",
    icon: "people",
    dayNoun: "the most social days",
    levels: ["solo day", "a little social", "some people time", "social day", "very social"],
  },
};

export function themeFor(key: string): HabitTheme {
  return HABIT_THEME[key] ?? FALLBACK;
}

/** Shade level 0..4 for a value, or -1 when nothing was logged. */
export function levelOf(v: number | null | undefined, type: ValueType): number {
  if (v === null || v === undefined) return -1;
  if (v <= 0) return 0;
  if (type === "binary") return v >= 1 ? 4 : 2;
  if (type === "scaled") return Math.max(1, Math.min(4, Math.round(v * 4)));
  return Math.min(4, Math.round(v));
}

/** Did this day count as "doing it"? Scaled habits need at least a middling day. */
export function isHit(v: number, type: ValueType): boolean {
  return type === "scaled" ? v >= 0.5 : v > 0;
}

export function describeValue(key: string, type: ValueType, v: number | null): string {
  if (v === null) return "not logged";
  const t = themeFor(key);
  if (type === "count") {
    const [one, many] = t.unit ?? ["time", "times"];
    if (v === 0) return `no ${many}`;
    return `${fmtNum(v)} ${v === 1 ? one : many}`;
  }
  const lvl = levelOf(v, type);
  if (t.levels) return t.levels[lvl];
  if (type === "binary") return v >= 1 ? "done" : v > 0 ? "half" : "skipped";
  return `${Math.round(v * 100)}%`;
}

// ── Dates ───────────────────────────────────────────────────────────────────

export function todayPH(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
}

export function parseDate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function toDateStr(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function addDays(s: string, n: number): string {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return toDateStr(d);
}

export function diffDays(later: string, earlier: string): number {
  return Math.round((parseDate(later).getTime() - parseDate(earlier).getTime()) / 86_400_000);
}

/** Monday = 0 … Sunday = 6 */
export function dowMon(s: string): number {
  return (parseDate(s).getDay() + 6) % 7;
}

export const DOW_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const MONTH_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function fmtDate(s: string, opts: { year?: boolean; weekday?: boolean } = {}): string {
  return parseDate(s).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(opts.year === false ? {} : { year: "numeric" }),
    ...(opts.weekday ? { weekday: "short" } : {}),
  });
}

export function fmtMonth(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  return `${MONTH_SHORT[m - 1]} ${y}`;
}

export function fmtNum(n: number, digits = 1): string {
  return Number.isInteger(n) ? n.toLocaleString("en-US") : n.toFixed(digits);
}

// ── Stats ───────────────────────────────────────────────────────────────────

export type Streak = { len: number; start: string; end: string };
export type YearStat = { year: number; days: number; sum: number; hits: number; avg: number; hitRate: number };

export type HabitStats = {
  first: string | null;
  loggedDays: number;
  hitDays: number;
  total: number;
  currentStreak: number;
  longestStreak: Streak | null;
  longestDry: Streak | null;
  daysSinceLastHit: number | null;
  last30: { date: string; v: number | null }[];
  /** Rolling 365 days ending today, and the 365 before that. */
  year: { days: number; sum: number; avg: number; hitRate: number; goodRate: number };
  prevYear: { days: number; avg: number } | null;
  yearly: YearStat[];
  bestMonth: { ym: string; value: number } | null;
  dowAvg: (number | null)[];
  weekendAvg: number | null;
  weekdayAvg: number | null;
  /** rhythm[dow][month] = average value, null when no data */
  rhythm: (number | null)[][];
  recordDay: { v: number; date: string; times: number } | null;
  onThisDay: { year: number; date: string; v: number | null }[];
};

function avgOf(sum: number, n: number): number {
  return n > 0 ? sum / n : 0;
}

export function computeHabitStats(entries: Entry[], type: ValueType, today: string): HabitStats {
  const map = new Map<string, number>();
  for (const e of entries) if (e.date <= today) map.set(e.date, e.v);
  const first = entries.find((e) => e.date <= today)?.date ?? null;

  // Single walk over every calendar day from the first entry to today.
  let loggedDays = 0, hitDays = 0, total = 0;
  let run = 0, runStart = "", dry = 0, dryStart = "";
  let longestStreak: Streak | null = null;
  let longestDry: Streak | null = null;
  let lastHit: string | null = null;

  const yearStart = addDays(today, -364);
  const prevStart = addDays(today, -729);
  let ySum = 0, yDays = 0, yHits = 0, yGood = 0, pSum = 0, pDays = 0;

  const yearly = new Map<number, { days: number; sum: number; hits: number }>();
  const monthly = new Map<string, { sum: number; n: number }>();
  const dow = Array.from({ length: 7 }, () => ({ sum: 0, n: 0 }));
  const rhythm = Array.from({ length: 7 }, () => Array.from({ length: 12 }, () => ({ sum: 0, n: 0 })));
  let recordDay: HabitStats["recordDay"] = null;

  if (first) {
    const end = parseDate(today);
    for (const d = parseDate(first); d <= end; d.setDate(d.getDate() + 1)) {
      const ds = toDateStr(d);
      const v = map.get(ds);
      const hit = v !== undefined && isHit(v, type);

      if (hit) {
        if (run === 0) runStart = ds;
        run++;
        if (!longestStreak || run >= longestStreak.len) longestStreak = { len: run, start: runStart, end: ds };
        if (dry > 0 && (!longestDry || dry >= longestDry.len)) longestDry = { len: dry, start: dryStart, end: addDays(ds, -1) };
        dry = 0;
        lastHit = ds;
      } else {
        run = 0;
        if (dry === 0) dryStart = ds;
        dry++;
      }

      if (v === undefined) continue;
      loggedDays++;
      total += v;
      if (hit) hitDays++;

      const y = d.getFullYear();
      const ys = yearly.get(y) ?? { days: 0, sum: 0, hits: 0 };
      ys.days++; ys.sum += v; if (hit) ys.hits++;
      yearly.set(y, ys);

      const ym = ds.slice(0, 7);
      const ms = monthly.get(ym) ?? { sum: 0, n: 0 };
      ms.sum += v; ms.n++;
      monthly.set(ym, ms);

      const w = (d.getDay() + 6) % 7;
      dow[w].sum += v; dow[w].n++;
      rhythm[w][d.getMonth()].sum += v;
      rhythm[w][d.getMonth()].n++;

      if (ds >= yearStart) {
        ySum += v; yDays++;
        if (hit) yHits++;
        if (type === "scaled" ? v >= 0.75 : v >= 1) yGood++;
      } else if (ds >= prevStart) {
        pSum += v; pDays++;
      }

      if (type === "count" && v > 0) {
        if (!recordDay || v > recordDay.v) recordDay = { v, date: ds, times: 1 };
        else if (v === recordDay.v) recordDay = { v, date: ds, times: recordDay.times + 1 };
      }
    }
  }

  // A still-running dry spell counts too (it ends today).
  if (dry > 0 && first && (!longestDry || dry >= longestDry.len)) longestDry = { len: dry, start: dryStart, end: today };

  // Current streak: today counts if it's a hit; an unlogged today doesn't break it yet.
  let currentStreak = 0;
  {
    let cursor = map.has(today) ? today : addDays(today, -1);
    while (map.has(cursor) && isHit(map.get(cursor)!, type)) {
      currentStreak++;
      cursor = addDays(cursor, -1);
    }
  }

  const last30 = Array.from({ length: 30 }, (_, i) => {
    const ds = addDays(today, i - 29);
    return { date: ds, v: map.get(ds) ?? null };
  });

  // Best month: most total for counts, best average (with enough data) otherwise.
  let bestMonth: HabitStats["bestMonth"] = null;
  for (const [ym, m] of monthly) {
    if (type !== "count" && m.n < 15) continue;
    const value = type === "count" ? m.sum : m.sum / m.n;
    if (!bestMonth || value >= bestMonth.value) bestMonth = { ym, value };
  }

  const dowAvg = dow.map((x) => (x.n ? x.sum / x.n : null));
  const we = dow[5].n + dow[6].n;
  const wd = dow.slice(0, 5).reduce((a, x) => a + x.n, 0);

  const [, mm, dd] = today.split("-");
  const thisYear = Number(today.slice(0, 4));
  const onThisDay: HabitStats["onThisDay"] = [];
  if (first) {
    for (let y = thisYear - 1; y >= Number(first.slice(0, 4)); y--) {
      const ds = `${y}-${mm}-${dd}`;
      if (ds < first) continue;
      onThisDay.push({ year: y, date: ds, v: map.get(ds) ?? null });
    }
  }

  return {
    first,
    loggedDays,
    hitDays,
    total,
    currentStreak,
    longestStreak,
    longestDry,
    daysSinceLastHit: lastHit ? diffDays(today, lastHit) : null,
    last30,
    year: { days: yDays, sum: ySum, avg: avgOf(ySum, yDays), hitRate: avgOf(yHits, yDays), goodRate: avgOf(yGood, yDays) },
    prevYear: pDays >= 60 ? { days: pDays, avg: pSum / pDays } : null,
    yearly: [...yearly.entries()]
      .sort((a, b) => a[0] - b[0])
      .map(([year, s]) => ({ year, ...s, avg: avgOf(s.sum, s.days), hitRate: avgOf(s.hits, s.days) })),
    bestMonth,
    dowAvg,
    weekendAvg: we ? (dow[5].sum + dow[6].sum) / we : null,
    weekdayAvg: wd ? dow.slice(0, 5).reduce((a, x) => a + x.sum, 0) / wd : null,
    rhythm: rhythm.map((row) => row.map((c) => (c.n ? c.sum / c.n : null))),
    recordDay,
    onThisDay,
  };
}

/** The value a year bar shows: cups per week, avg score out of 100, or % of days done. */
export function yearMetric(y: YearStat, type: ValueType): number {
  if (type === "count") return y.avg * 7;
  if (type === "scaled") return y.avg * 100;
  return y.hitRate * 100;
}

export function yearMetricLabel(type: ValueType, unitPlural = "times"): string {
  if (type === "count") return `${unitPlural} per week`;
  if (type === "scaled") return "average score / 100";
  return "% of days done";
}

// ── Milk tea shops ──────────────────────────────────────────────────────────
// For the `milktea` habit, habit_entries.text_value holds a JSON array of shops (lowercase):
//   ["chatime"]                          → every cup that day came from Chatime
//   ["macao imperial","chatime","coco"]  → one shop per cup (length ≤ count; missing cups = unknown)
// Other habits keep text_value as a free-text note.

export const SHOPS_HABIT_KEY = "milktea";

/** Shops stored in text_value; [] for NULL, non-JSON or anything that isn't a string array. */
export function parseShops(text: string | null | undefined): string[] {
  if (!text) return [];
  try {
    const v: unknown = JSON.parse(text);
    return Array.isArray(v) ? v.filter((s): s is string => typeof s === "string" && s.trim() !== "") : [];
  } catch {
    return [];
  }
}

/** Normalised array for storage: lowercase + trimmed, empties dropped, capped at the count,
 *  and collapsed to a single shop when every cup came from the same place. */
export function canonicalShops(shops: string[], count: number | null): string[] {
  let out = shops.map((s) => s.trim().toLowerCase().replace(/\s+/g, " ")).filter(Boolean);
  if (count != null && count >= 0) out = out.slice(0, Math.max(1, Math.floor(count)));
  if (out.length > 1 && out.every((s) => s === out[0])) out = [out[0]];
  return out;
}

/** One entry per cup: a single shop covers every cup, otherwise listed cups first and null for unknown ones. */
export function expandShops(shops: string[], count: number): (string | null)[] {
  const n = Math.max(0, Math.floor(count));
  if (shops.length === 1) return Array(n).fill(shops[0]);
  return Array.from({ length: n }, (_, i) => shops[i] ?? null);
}

export function shopLabel(s: string): string {
  return s.replace(/\b\p{L}/gu, (c) => c.toUpperCase());
}

export type ShopTally = { shop: string; cups: number };
export type ShopBreakdown = { top: ShopTally[]; others: { shops: number; cups: number }; known: number; cups: number };

/** Cups per shop for entries on/after `from` (inclusive; omit for all time). */
export function shopBreakdown(entries: { date: string; v: number; t?: string | null }[], n = 6, from?: string): ShopBreakdown {
  const tally = new Map<string, number>();
  let cups = 0, known = 0;
  for (const e of entries) {
    if (from && e.date < from) continue;
    if (!(e.v > 0)) continue;
    cups += e.v;
    for (const s of expandShops(parseShops(e.t), e.v)) {
      if (s === null) continue;
      known++;
      tally.set(s, (tally.get(s) ?? 0) + 1);
    }
  }
  const all = [...tally].map(([shop, c]) => ({ shop, cups: c })).sort((a, b) => b.cups - a.cups || a.shop.localeCompare(b.shop));
  const rest = all.slice(n);
  return { top: all.slice(0, n), others: { shops: rest.length, cups: rest.reduce((s, x) => s + x.cups, 0) }, known, cups };
}
