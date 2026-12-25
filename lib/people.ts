// People, relationship labels and interaction helpers. Client-safe: no DB imports
// (lib/schema.ts imports from here, not the other way round).

export const LABEL_CATEGORIES = ["family", "partner", "friends", "hobby", "work", "other"] as const;
export type LabelCategory = (typeof LABEL_CATEGORIES)[number];

export const CATEGORY_LABEL: Record<LabelCategory, string> = {
  family: "Family",
  partner: "Partner",
  friends: "Friends",
  hobby: "Hobby",
  work: "Work",
  other: "Other",
};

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
