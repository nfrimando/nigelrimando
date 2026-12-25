// People, relationship labels and interaction helpers. Client-safe: no DB imports
// (lib/schema.ts imports from here, not the other way round).

// Labels are *groups*: where I know someone from (College, a company › team, Padel), not how close we are.
export const LABEL_CATEGORIES = ["family", "partner", "school", "work", "hobby", "community", "other"] as const;
export type LabelCategory = (typeof LABEL_CATEGORIES)[number];

export const CATEGORY_LABEL: Record<LabelCategory, string> = {
  family: "Family",
  partner: "Partner",
  school: "School",
  work: "Work",
  hobby: "Sport & hobby",
  community: "Community",
  other: "Other",
};

/** Minimal group shape for tree helpers. */
export type GroupNode = { id: number; name: string; category: string; parentId: number | null; sortOrder: number };

/** "Accenture › Data team": the group's name prefixed by its ancestors. */
export function groupPath(groups: GroupNode[] | Map<number, GroupNode>, id: number): string {
  const byId = groups instanceof Map ? groups : new Map(groups.map((g) => [g.id, g]));
  const parts: string[] = [];
  let cur = byId.get(id);
  for (let guard = 0; cur && guard < 6; guard++) {
    parts.unshift(cur.name);
    cur = cur.parentId != null ? byId.get(cur.parentId) : undefined;
  }
  return parts.join(" › ");
}

/** Ids of every group below `id` (not including it). */
export function descendantIds(groups: GroupNode[], id: number): Set<number> {
  const out = new Set<number>();
  const walk = (pid: number) => {
    for (const g of groups) {
      if (g.parentId === pid && !out.has(g.id)) {
        out.add(g.id);
        walk(g.id);
      }
    }
  };
  walk(id);
  return out;
}

/** Groups in display order (category, then each parent followed by its children), with depth. */
export function groupTree<T extends GroupNode>(groups: T[]): (T & { depth: number })[] {
  const byOrder = (a: T, b: T) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name);
  const ids = new Set(groups.map((g) => g.id));
  const out: (T & { depth: number })[] = [];
  const walk = (parentId: number, depth: number) => {
    for (const g of groups.filter((x) => x.parentId === parentId).sort(byOrder)) {
      out.push({ ...g, depth });
      if (depth < 5) walk(g.id, depth + 1);
    }
  };
  for (const cat of LABEL_CATEGORIES) {
    // Roots: no parent, or a parent missing from this list (e.g. filtered out).
    for (const g of groups.filter((x) => x.category === cat && (x.parentId == null || !ids.has(x.parentId))).sort(byOrder)) {
      out.push({ ...g, depth: 0 });
      walk(g.id, 1);
    }
  }
  return out;
}

/** Effect of an interaction on my day. */
export const SENTIMENTS = [-2, -1, 0, 1, 2] as const;

export function isSentiment(v: unknown): v is (typeof SENTIMENTS)[number] {
  return typeof v === "number" && (SENTIMENTS as readonly number[]).includes(v);
}

export function sentimentText(s: number | null): string {
  return s == null ? "" : s > 0 ? `+${s}` : String(s);
}

export type LabelSpan = { labelId: number; since: string | null; until: string | null };

/** Same rule as the `interaction_labels` view: NULL since = always, NULL until = still true. */
export function spanCovers(span: { since: string | null; until: string | null }, date: string): boolean {
  return (span.since == null || span.since <= date) && (span.until == null || span.until >= date);
}

export function labelsAt<T extends LabelSpan>(spans: T[], date: string): T[] {
  return spans.filter((s) => spanCovers(s, date));
}

export function todayPH(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
}

export function currentLabels<T extends LabelSpan>(spans: T[]): T[] {
  return labelsAt(spans, todayPH());
}

/** 'YYYY-MM-DD' minus one day, parsed as a local date. */
export function dayBefore(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const dt = new Date(y, m - 1, d - 1);
  return [dt.getFullYear(), String(dt.getMonth() + 1).padStart(2, "0"), String(dt.getDate()).padStart(2, "0")].join("-");
}

export function personLabel(p: { name: string; nickname: string | null }): string {
  return p.nickname && p.nickname !== p.name ? `${p.nickname} · ${p.name}` : p.name;
}

export function shortName(p: { name: string; nickname: string | null }): string {
  return p.nickname || p.name;
}
