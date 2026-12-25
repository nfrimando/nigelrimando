// Public interaction stats, by group only. Client-safe: no DB imports.
// Privacy: inputs carry person ids (for distinct counts) but never names, and nothing here returns a person id.
// No sentiment on public pages, by design.
import { CATEGORY_LABEL, type GroupNode, type LabelCategory } from "@/lib/people";

export type RawInteraction = { id: number; date: string; personId: number | null };
export type RawLink = { interactionId: number; labelId: number };

/** One interaction with its top-level groups (deduped) as of its date. */
export type Item = { date: string; personId: number | null; groups: number[] };
export type GroupInfo = { id: number; name: string; category: LabelCategory };

/**
 * Category order for stacks, legends and colours. Chosen so neighbours stay distinct under colour-blindness;
 * validated with the dataviz palette script on white. "other" is a neutral grey and stays last.
 */
export const CATEGORY_ORDER: LabelCategory[] = ["community", "work", "hobby", "school", "partner", "family", "other"];
export const CATEGORY_COLOR: Record<LabelCategory, string> = {
  community: "#B8860B",
  work: "#2F78B5",
  hobby: "#3F8F4F",
  school: "#6B54C6",
  partner: "#B04A68",
  family: "#D27A2C",
  other: "#8F979E",
};
export { CATEGORY_LABEL };

// ── Dates (local parsing, never UTC) ─────────────────────────────────────────

export function parseDate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}
export function toDateStr(d: Date): string {
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
}
export function addDays(s: string, n: number): string {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return toDateStr(d);
}
export function daysBetween(a: string, b: string): number {
  return Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / 86400000);
}
/** 'YYYY-MM' keys from the month of `from` to the month of `to`, inclusive. */
export function monthKeys(from: string, to: string): string[] {
  const out: string[] = [];
  let y = Number(from.slice(0, 4));
  let m = Number(from.slice(5, 7));
  const end = to.slice(0, 7);
  for (let guard = 0; guard < 600; guard++) {
    const key = `${y}-${String(m).padStart(2, "0")}`;
    out.push(key);
    if (key >= end) break;
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
  }
  return out;
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Aug 2024", or "Aug '24" when short. */
export function monthLabel(key: string, short = false): string {
  const m = MONTHS[Number(key.slice(5, 7)) - 1];
  return short ? `${m} '${key.slice(2, 4)}` : `${m} ${key.slice(0, 4)}`;
}

// ── Preparation ─────────────────────────────────────────────────────────────

/** Rolls each label up to its top-level group and attaches the deduped list to each interaction. */
export function prepare(
  rows: RawInteraction[],
  links: RawLink[],
  groups: Map<number, GroupNode>,
): { items: Item[]; groupInfo: Map<number, GroupInfo> } {
  const rootOf = (id: number): number => {
    let cur = groups.get(id);
    for (let guard = 0; cur && cur.parentId != null && guard < 6; guard++) {
      const parent = groups.get(cur.parentId);
      if (!parent) break;
      cur = parent;
    }
    return cur?.id ?? id;
  };
  const byInteraction = new Map<number, Set<number>>();
  for (const l of links) {
    const set = byInteraction.get(l.interactionId) ?? new Set<number>();
    set.add(rootOf(l.labelId));
    byInteraction.set(l.interactionId, set);
  }
  const groupInfo = new Map<number, GroupInfo>();
  for (const g of groups.values()) {
    if (g.parentId == null) groupInfo.set(g.id, { id: g.id, name: g.name, category: g.category as LabelCategory });
  }
  const items = rows
    .map((r) => ({ date: r.date, personId: r.personId, groups: [...(byInteraction.get(r.id) ?? [])].filter((g) => groupInfo.has(g)) }))
    .sort((a, b) => a.date.localeCompare(b.date));
  return { items, groupInfo };
}

/** Each interaction counts 1/k toward each of its k categories, so stacked totals equal interactions. */
function categoryWeights(item: Item, groupInfo: Map<number, GroupInfo>): Map<LabelCategory, number> {
  const out = new Map<LabelCategory, number>();
  const k = item.groups.length;
  for (const g of item.groups) {
    const cat = groupInfo.get(g)!.category;
    out.set(cat, (out.get(cat) ?? 0) + 1 / k);
  }
  return out;
}

const isWeekend = (date: string) => {
  const d = parseDate(date).getDay();
  return d === 0 || d === 6;
};

// ── Stats ───────────────────────────────────────────────────────────────────

export type Summary = {
  interactions: number;
  people: number;
  days: number;
  periodDays: number;
  avgPeoplePerDay: number;
  busiestDay: { date: string; people: number } | null;
  groupsActive: number;
  ungrouped: number;
};

export function summary(items: Item[], from: string, to: string): Summary {
  const people = new Set<number>();
  const perDay = new Map<string, Set<number | string>>();
  const groups = new Set<number>();
  let ungrouped = 0;
  items.forEach((it, i) => {
    if (it.personId != null) people.add(it.personId);
    const set = perDay.get(it.date) ?? new Set();
    set.add(it.personId ?? `x${i}`);
    perDay.set(it.date, set);
    it.groups.forEach((g) => groups.add(g));
    if (!it.groups.length) ungrouped++;
  });
  let busiestDay: Summary["busiestDay"] = null;
  let sumPeople = 0;
  for (const [date, set] of perDay) {
    sumPeople += set.size;
    if (!busiestDay || set.size > busiestDay.people) busiestDay = { date, people: set.size };
  }
  return {
    interactions: items.length,
    people: people.size,
    days: perDay.size,
    periodDays: daysBetween(from, to) + 1,
    avgPeoplePerDay: perDay.size ? sumPeople / perDay.size : 0,
    busiestDay,
    groupsActive: groups.size,
    ungrouped,
  };
}

/** Per month: weighted interactions per category (keys = categories) plus `total`. */
export type MonthCategoryRow = { month: string; total: number } & Partial<Record<LabelCategory, number>>;

export function monthlyByCategory(items: Item[], groupInfo: Map<number, GroupInfo>, months: string[]): MonthCategoryRow[] {
  const rows = new Map<string, MonthCategoryRow>(months.map((m) => [m, { month: m, total: 0 }]));
  for (const it of items) {
    const row = rows.get(it.date.slice(0, 7));
    if (!row || !it.groups.length) continue;
    row.total++;
    for (const [cat, w] of categoryWeights(it, groupInfo)) row[cat] = (row[cat] ?? 0) + w;
  }
  return [...rows.values()];
}

export type GroupRow = GroupInfo & {
  interactions: number;
  people: number;
  days: number;
  /** Weighted share of all grouped interactions in the period (0..1). */
  share: number;
  first: string;
  last: string;
  /** Interactions per month, aligned to the `months` argument. */
  byMonth: number[];
  /** Longest run of consecutive days with at least one interaction in this group. */
  longestStreak: { days: number; end: string };
};

export function groupRows(items: Item[], groupInfo: Map<number, GroupInfo>, months: string[]): GroupRow[] {
  const monthIdx = new Map(months.map((m, i) => [m, i]));
  type Acc = { n: number; w: number; people: Set<number>; days: Set<string>; first: string; last: string; byMonth: number[] };
  const acc = new Map<number, Acc>();
  let weightedTotal = 0;
  for (const it of items) {
    if (!it.groups.length) continue;
    weightedTotal++;
    for (const g of it.groups) {
      let a = acc.get(g);
      if (!a) {
        a = { n: 0, w: 0, people: new Set(), days: new Set(), first: it.date, last: it.date, byMonth: months.map(() => 0) };
        acc.set(g, a);
      }
      a.n++;
      a.w += 1 / it.groups.length;
      if (it.personId != null) a.people.add(it.personId);
      a.days.add(it.date);
      a.last = it.date; // items are date-sorted
      const mi = monthIdx.get(it.date.slice(0, 7));
      if (mi != null) a.byMonth[mi]++;
    }
  }
  return [...acc.entries()].map(([id, a]) => {
    const days = [...a.days].sort();
    let best = { days: 0, end: days[0] };
    let run = 0;
    days.forEach((d, i) => {
      run = i > 0 && daysBetween(days[i - 1], d) === 1 ? run + 1 : 1;
      if (run > best.days) best = { days: run, end: d };
    });
    return {
      ...groupInfo.get(id)!,
      interactions: a.n,
      people: a.people.size,
      days: a.days.size,
      share: weightedTotal ? a.w / weightedTotal : 0,
      first: a.first,
      last: a.last,
      byMonth: a.byMonth,
      longestStreak: best,
    };
  });
}

export type CircleMonth = { month: string; people: number; newPeople: number };

/** Distinct people per month, and people seen for the first time ever (from the full history). */
export function circleByMonth(items: Item[], allItems: Item[], months: string[]): CircleMonth[] {
  const firstSeen = new Map<number, string>();
  for (const it of allItems) if (it.personId != null && !firstSeen.has(it.personId)) firstSeen.set(it.personId, it.date);
  const rows = new Map(months.map((m) => [m, { people: new Set<number>(), newPeople: 0 }]));
  for (const it of items) {
    if (it.personId != null) rows.get(it.date.slice(0, 7))?.people.add(it.personId);
  }
  for (const date of firstSeen.values()) {
    const r = rows.get(date.slice(0, 7));
    if (r) r.newPeople++;
  }
  return months.map((m) => ({ month: m, people: rows.get(m)!.people.size, newPeople: rows.get(m)!.newPeople }));
}

export type WeekendSplit = { category: LabelCategory; total: number; weekendShare: number };

/** Per category: what share of its (weighted) interactions fall on Saturday or Sunday. */
export function weekendSplit(items: Item[], groupInfo: Map<number, GroupInfo>): { rows: WeekendSplit[]; overall: number } {
  const acc = new Map<LabelCategory, { total: number; weekend: number }>();
  let total = 0;
  let weekend = 0;
  for (const it of items) {
    if (!it.groups.length) continue;
    const we = isWeekend(it.date);
    total++;
    if (we) weekend++;
    for (const [cat, w] of categoryWeights(it, groupInfo)) {
      const a = acc.get(cat) ?? { total: 0, weekend: 0 };
      a.total += w;
      if (we) a.weekend += w;
      acc.set(cat, a);
    }
  }
  const rows = CATEGORY_ORDER.filter((c) => acc.has(c)).map((c) => {
    const a = acc.get(c)!;
    return { category: c, total: a.total, weekendShare: a.total ? a.weekend / a.total : 0 };
  });
  return { rows, overall: total ? weekend / total : 0 };
}

export type YearRow = {
  year: string;
  interactions: number;
  people: number;
  byCategory: Partial<Record<LabelCategory, number>>;
  top: { name: string; category: LabelCategory; interactions: number }[];
  partial: boolean;
};

export function yearByYear(items: Item[], groupInfo: Map<number, GroupInfo>, today: string): YearRow[] {
  const years = new Map<string, Item[]>();
  for (const it of items) {
    const y = it.date.slice(0, 4);
    (years.get(y) ?? years.set(y, []).get(y)!).push(it);
  }
  const firstDate = items[0]?.date;
  return [...years.entries()].map(([year, list]) => {
    const byCategory: YearRow["byCategory"] = {};
    const counts = new Map<number, number>();
    const people = new Set<number>();
    for (const it of list) {
      if (it.personId != null) people.add(it.personId);
      for (const [cat, w] of categoryWeights(it, groupInfo)) byCategory[cat] = (byCategory[cat] ?? 0) + w;
      for (const g of it.groups) counts.set(g, (counts.get(g) ?? 0) + 1);
    }
    const top = [...counts.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([id, n]) => ({ name: groupInfo.get(id)!.name, category: groupInfo.get(id)!.category, interactions: n }));
    const partial = year === today.slice(0, 4) || (firstDate != null && year === firstDate.slice(0, 4) && firstDate.slice(5) > "01-07");
    return { year, interactions: list.length, people: people.size, byCategory, top, partial };
  });
}

export type FunFacts = {
  longestStreak: { name: string; category: LabelCategory; days: number; end: string } | null;
  busiestMonth: { month: string; interactions: number } | null;
  mostGroupsInDay: { date: string; groups: number } | null;
  grower: { name: string; category: LabelCategory; now: number; before: number } | null;
  newest: { name: string; category: LabelCategory; first: string } | null;
};

/**
 * Highlights for the period. `grower` compares the last 12 months with the 12 before (from all history);
 * `newest` is the group whose first-ever interaction is the most recent.
 */
export function funFacts(items: Item[], allItems: Item[], groups: GroupRow[], allGroups: GroupRow[], today: string): FunFacts {
  const streak = [...groups].sort((a, b) => b.longestStreak.days - a.longestStreak.days)[0];

  const perMonth = new Map<string, number>();
  const groupsPerDay = new Map<string, Set<number>>();
  for (const it of items) {
    perMonth.set(it.date.slice(0, 7), (perMonth.get(it.date.slice(0, 7)) ?? 0) + 1);
    const s = groupsPerDay.get(it.date) ?? new Set<number>();
    it.groups.forEach((g) => s.add(g));
    groupsPerDay.set(it.date, s);
  }
  const busiest = [...perMonth.entries()].sort((a, b) => b[1] - a[1])[0];
  const mostGroups = [...groupsPerDay.entries()].sort((a, b) => b[1].size - a[1].size || b[0].localeCompare(a[0]))[0];

  const yearAgo = addDays(today, -365);
  const twoYearsAgo = addDays(today, -730);
  const now = new Map<number, number>();
  const before = new Map<number, number>();
  for (const it of allItems) {
    const target = it.date > yearAgo ? now : it.date > twoYearsAgo ? before : null;
    if (target) it.groups.forEach((g) => target.set(g, (target.get(g) ?? 0) + 1));
  }
  const growerId = [...now.entries()].sort((a, b) => b[1] - (before.get(b[0]) ?? 0) - (a[1] - (before.get(a[0]) ?? 0)))[0]?.[0];
  const growerInfo = growerId != null ? allGroups.find((g) => g.id === growerId) : undefined;
  const newest = [...allGroups].sort((a, b) => b.first.localeCompare(a.first))[0];

  return {
    longestStreak: streak ? { name: streak.name, category: streak.category, days: streak.longestStreak.days, end: streak.longestStreak.end } : null,
    busiestMonth: busiest ? { month: busiest[0], interactions: busiest[1] } : null,
    mostGroupsInDay: mostGroups && mostGroups[1].size ? { date: mostGroups[0], groups: mostGroups[1].size } : null,
    grower:
      growerInfo && growerId != null && (now.get(growerId) ?? 0) > (before.get(growerId) ?? 0)
        ? { name: growerInfo.name, category: growerInfo.category, now: now.get(growerId) ?? 0, before: before.get(growerId) ?? 0 }
        : null,
    newest: newest ? { name: newest.name, category: newest.category, first: newest.first } : null,
  };
}
