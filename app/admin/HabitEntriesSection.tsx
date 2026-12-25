"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { Habit, HabitEntry } from "@/lib/schema";
import { SHOPS_HABIT_KEY, parseShops, shopLabel } from "@/lib/habits";
import {
  Card,
  EmptyState,
  Fab,
  LoadMore,
  PageHeader,
  SearchField,
  Sheet,
  Skeleton,
  Spinner,
  SuggestInput,
  formatDay,
  inputClass,
  primaryBtn,
  relativeDay,
  secondaryBtn,
  shiftDay,
  todayPH,
  useDebounced,
  useFeedback,
} from "./ui";

const PAGE_DAYS = 30; // whole days per page (per=day), so a day is never split
export type EntryRow = HabitEntry & { habitLabel: string; habitKey: string };

export async function fetchHabitList(): Promise<Habit[]> {
  const res = await fetch("/api/admin/habits");
  return res.ok ? res.json() : [];
}

/** Entries for one date (the list API's `q` matches dates). */
export async function fetchEntriesFor(date: string): Promise<EntryRow[]> {
  const res = await fetch(`/api/admin/habit-entries?${new URLSearchParams({ q: date, limit: "100" })}`);
  if (!res.ok) return [];
  const json = await res.json();
  return (json.data ?? []).filter((e: EntryRow) => e.date === date);
}

const clamp01 = (v: number) => Math.min(1, Math.max(0, Math.round(v * 10) / 10));

/** Chip tone for a logged value (no new colours: success / warm / accent / muted). */
export function entryTone(habit: Pick<Habit, "valueType">, v: number | null): string {
  if (v == null) return "bg-[var(--surface-alt)] text-[var(--text-muted)]";
  if (habit.valueType === "binary") return v === 1 ? "bg-[var(--success)] text-white" : "bg-[var(--warm)] text-white";
  if (habit.valueType === "scaled") return v >= 1 ? "bg-[var(--success)] text-white" : v <= 0 ? "bg-[var(--warm)] text-white" : "bg-[var(--success)]/55 text-white";
  return v > 0 ? "bg-[var(--accent)] text-white" : "bg-[var(--surface-alt)] text-[var(--text-muted)]";
}

export function entryText(habit: Pick<Habit, "valueType" | "label">, v: number | null): string {
  if (v == null) return habit.label;
  if (habit.valueType === "binary") return `${v === 1 ? "✓" : "✗"} ${habit.label}`;
  if (habit.valueType === "count") return `${habit.label} ×${v}`;
  return `${habit.label} · ${v}`;
}

/** Readable shops for a milk tea entry's text_value ("Chatime", or "Coco, Chatime"). */
export function shopsText(text: string | null | undefined): string {
  return parseShops(text).map(shopLabel).join(", ");
}

/** Raw shop list from a draft (keeps blanks so per-cup inputs stay in place while typing). */
function draftShops(notes: string): string[] {
  if (!notes) return [];
  try {
    const v: unknown = JSON.parse(notes);
    return Array.isArray(v) ? v.map((x) => (typeof x === "string" ? x : "")) : [];
  } catch {
    return [notes];
  }
}

/**
 * Milk tea shop picker. One shop = every cup came from there (the usual case);
 * "Different shops" splits it into one input per cup. Emits the JSON array stored in text_value.
 */
function ShopsField({ notes, count, options, onChange }: { notes: string; count: number; options: string[]; onChange: (notes: string) => void }) {
  const shops = draftShops(notes);
  const split = shops.length > 1;
  const emit = (list: string[]) => onChange(list.some((x) => x.trim()) ? JSON.stringify(list) : "");
  const cups = Math.max(count, 1);

  return (
    <div className="flex flex-col gap-1.5">
      {split ? (
        Array.from({ length: Math.max(cups, 2) }, (_, i) => (
          <div key={i} className="flex items-center gap-2">
            <span className="w-12 shrink-0 text-[11px] font-mono text-[var(--text-muted)]">Cup {i + 1}</span>
            <div className="flex-1 min-w-0">
              <SuggestInput
                value={shops[i] ?? ""}
                onChange={(v) => {
                  const next = Array.from({ length: Math.max(cups, 2) }, (_, j) => shops[j] ?? "");
                  next[i] = v;
                  emit(next);
                }}
                options={options}
                placeholder="Shop"
              />
            </div>
          </div>
        ))
      ) : (
        <SuggestInput value={shops[0] ?? ""} onChange={(v) => emit([v])} options={options} placeholder={count > 1 ? `Shop (all ${count} cups)` : "Shop"} />
      )}
      {(count > 1 || split) && (
        <button
          type="button"
          onClick={() => (split ? emit([shops.find((x) => x.trim()) ?? ""]) : emit(Array.from({ length: cups }, () => shops[0] ?? "")))}
          className="self-start min-h-9 text-xs font-medium text-[var(--accent)] hover:text-[var(--accent-hover)]"
        >
          {split ? "All from one shop" : "Different shops"}
        </button>
      )}
    </div>
  );
}

type Draft = { value: string; notes: string; entryId?: number; original: { value: string; notes: string } };

/**
 * Log or edit every habit for one day on a single screen (replaces the step-by-step wizard).
 * Rows are pre-filled from that day's entries. Clearing a logged value deletes that entry.
 * Keyboard (when a row is focused): binary 1 = done, 2 = not done; scaled 0 / 1 / 2 = 0.5, −/+ by 0.1.
 */
export function HabitDaySheet({ date: initialDate, habits, onClose, onSaved }: { date?: string; habits?: Habit[]; onClose: () => void; onSaved: () => void }) {
  const [date, setDate] = useState(initialDate ?? todayPH());
  const [allHabits, setAllHabits] = useState<Habit[]>(habits ?? []);
  const [drafts, setDrafts] = useState<Record<number, Draft> | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!habits) fetchHabitList().then(setAllHabits);
  }, [habits]);

  const [shopOptions, setShopOptions] = useState<string[]>([]);
  const hasShops = allHabits.some((h) => h.key === SHOPS_HABIT_KEY && h.isActive);
  useEffect(() => {
    if (!hasShops) return;
    fetch("/api/admin/habit-entries/shops")
      .then((r) => (r.ok ? r.json() : []))
      .then(setShopOptions)
      .catch(() => {});
  }, [hasShops]);

  useEffect(() => {
    let live = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset while the new day loads
    setDrafts(null);
    fetchEntriesFor(date).then((entries) => {
      if (!live) return;
      const d: Record<number, Draft> = {};
      for (const e of entries) {
        const value = e.numericValue != null ? String(e.numericValue) : "";
        const notes = e.textValue ?? "";
        d[e.habitId] = { value, notes, entryId: e.id, original: { value, notes } };
      }
      setDrafts(d);
    });
    return () => {
      live = false;
    };
  }, [date]);

  // Active habits, plus retired ones that have an entry this day.
  const shown = allHabits.filter((h) => h.isActive || drafts?.[h.id]?.entryId);
  const get = (id: number): Draft => drafts?.[id] ?? { value: "", notes: "", original: { value: "", notes: "" } };
  const set = (id: number, patch: Partial<Pick<Draft, "value" | "notes">>) => setDrafts((d) => ({ ...(d ?? {}), [id]: { ...get(id), ...patch } }));
  const changed = shown.filter((h) => {
    const d = get(h.id);
    return d.value !== d.original.value || d.notes !== d.original.notes;
  });
  const logged = shown.filter((h) => get(h.id).value !== "").length;

  async function save() {
    setBusy(true);
    setError("");
    try {
      const results = await Promise.all(
        changed.map((h) => {
          const d = get(h.id);
          const body = JSON.stringify({ date, habitId: String(h.id), numericValue: d.value, textValue: d.notes });
          const headers = { "Content-Type": "application/json" };
          if (d.entryId && d.value === "" && d.notes === "") return fetch(`/api/admin/habit-entries/${d.entryId}`, { method: "DELETE" });
          if (d.entryId) return fetch(`/api/admin/habit-entries/${d.entryId}`, { method: "PATCH", headers, body });
          return fetch("/api/admin/habit-entries", { method: "POST", headers, body });
        }),
      );
      const failed = results.filter((r) => !r.ok).length;
      if (failed) return setError(`${failed} ${failed === 1 ? "habit" : "habits"} didn’t save. Try again.`);
      onSaved();
      onClose();
    } finally {
      setBusy(false);
    }
  }

  function onRowKey(h: Habit, e: React.KeyboardEvent) {
    if ((e.target as HTMLElement).tagName === "INPUT") return;
    const v = get(h.id).value;
    const map: Record<string, Record<string, string | ((v: string) => string)>> = {
      binary: { "1": "1", "2": "0" },
      scaled: { "0": "0", "1": "1", "2": "0.5", "-": (x) => String(clamp01((parseFloat(x) || 0) - 0.1)), "+": (x) => String(clamp01((parseFloat(x) || 0) + 0.1)), "=": (x) => String(clamp01((parseFloat(x) || 0) + 0.1)) },
    };
    const action = map[h.valueType]?.[e.key];
    if (action == null) return;
    e.preventDefault();
    set(h.id, { value: typeof action === "function" ? action(v) : action });
  }

  return (
    <Sheet
      title="Log habits"
      onClose={onClose}
      footer={
        <>
          <span className="text-xs text-[var(--text-muted)] mr-auto">
            {logged}/{shown.length} logged
          </span>
          <button type="button" onClick={save} disabled={busy || changed.length === 0} className={primaryBtn}>
            {busy && <Spinner light />}
            {changed.length ? `Save ${changed.length}` : "Saved"}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="flex items-center gap-2">
          <button type="button" onClick={() => setDate(shiftDay(date, -1))} className={`${secondaryBtn} px-3`} aria-label="Previous day">
            ‹
          </button>
          <input type="date" value={date} onChange={(e) => e.target.value && setDate(e.target.value)} className={`${inputClass} flex-1 text-center`} aria-label="Date" />
          <button type="button" onClick={() => setDate(shiftDay(date, 1))} className={`${secondaryBtn} px-3`} aria-label="Next day">
            ›
          </button>
        </div>
        <p className="text-xs text-[var(--text-muted)] -mt-2 text-center">{relativeDay(date)}</p>

        {drafts === null ? (
          <div className="py-10 flex justify-center">
            <Spinner />
          </div>
        ) : (
          <ul className="flex flex-col divide-y divide-[var(--border)] -mx-1">
            {shown.map((h) => {
              const d = get(h.id);
              const num = d.value === "" ? null : Number(d.value);
              return (
                <li key={h.id} tabIndex={0} onKeyDown={(e) => onRowKey(h, e)} className="px-1 py-3 flex flex-col gap-2 rounded-[12px] focus:outline-none focus-visible:bg-[var(--surface-alt)]/60">
                  <div className="flex items-center justify-between gap-3">
                    <span className="min-w-0">
                      <span className="block text-sm font-medium text-[var(--text)] truncate">
                        {h.label}
                        {!h.isActive && <span className="ml-2 text-[11px] font-normal text-[var(--text-muted)]">inactive</span>}
                      </span>
                      {h.description && <span className="block text-xs text-[var(--text-muted)] truncate">{h.description}</span>}
                    </span>
                    {h.valueType === "binary" ? (
                      <div className="flex gap-1 shrink-0">
                        {[
                          { v: "1", label: "Done", on: "bg-[var(--success)] text-white border-transparent" },
                          { v: "0", label: "Not", on: "bg-[var(--warm)] text-white border-transparent" },
                        ].map((o) => (
                          <button
                            key={o.v}
                            type="button"
                            onClick={() => set(h.id, { value: d.value === o.v ? "" : o.v })}
                            className={`min-h-10 px-3.5 rounded-[12px] text-xs font-medium border transition-colors duration-200 ${d.value === o.v ? o.on : "bg-[var(--surface)] border-[var(--border)] text-[var(--text-muted)]"}`}
                          >
                            {o.label}
                          </button>
                        ))}
                      </div>
                    ) : h.valueType === "scaled" ? (
                      <div className="flex gap-1 shrink-0">
                        {["0", "0.5", "1"].map((v) => (
                          <button
                            key={v}
                            type="button"
                            onClick={() => set(h.id, { value: d.value === v ? "" : v })}
                            className={`min-h-10 w-11 rounded-[12px] font-mono text-xs border transition-colors duration-200 ${d.value === v ? `${entryTone(h, Number(v))} border-transparent` : "bg-[var(--surface)] border-[var(--border)] text-[var(--text-muted)]"}`}
                          >
                            {v}
                          </button>
                        ))}
                        <input
                          type="text"
                          inputMode="decimal"
                          value={["0", "0.5", "1"].includes(d.value) ? "" : d.value}
                          onChange={(e) => set(h.id, { value: e.target.value.replace(/[^0-9.]/g, "") })}
                          placeholder="…"
                          aria-label={`${h.label} custom value`}
                          className="w-12 min-h-10 rounded-[12px] border border-[var(--border)] bg-[var(--surface)] text-center font-mono text-xs"
                        />
                      </div>
                    ) : (
                      <div className="flex items-center gap-1 shrink-0">
                        <button type="button" onClick={() => set(h.id, { value: String(Math.max(0, (num ?? 0) - 1)) })} className="w-10 h-10 rounded-[12px] border border-[var(--border)] text-[var(--text-muted)]" aria-label="Decrease">
                          −
                        </button>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={d.value}
                          onChange={(e) => set(h.id, { value: e.target.value.replace(/[^0-9.]/g, "") })}
                          placeholder="—"
                          aria-label={`${h.label} count`}
                          className="w-12 h-10 rounded-[12px] border border-[var(--border)] bg-[var(--surface)] text-center font-mono text-sm"
                        />
                        <button type="button" onClick={() => set(h.id, { value: String((num ?? 0) + 1) })} className="w-10 h-10 rounded-[12px] border border-[var(--border)] text-[var(--text-muted)]" aria-label="Increase">
                          +
                        </button>
                      </div>
                    )}
                  </div>
                  {h.key === SHOPS_HABIT_KEY ? (
                    ((num ?? 0) > 0 || d.notes) && <ShopsField notes={d.notes} count={num ?? 0} options={shopOptions} onChange={(notes) => set(h.id, { notes })} />
                  ) : (d.value !== "" || d.notes) && (
                    <input value={d.notes} onChange={(e) => set(h.id, { notes: e.target.value })} placeholder="Note (optional)" className={`${inputClass} min-h-9 py-1.5 text-xs`} />
                  )}
                </li>
              );
            })}
            {shown.length === 0 && <li className="py-8 text-center text-sm text-[var(--text-muted)]">No active habits. Add some under Setup → Habits.</li>}
          </ul>
        )}
        <p className="hidden sm:block text-[11px] text-[var(--text-muted)]">
          Tip: focus a row, then 1/2 for done/not done; for scaled habits 0, 1, 2 (=0.5), −/+.
        </p>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </Sheet>
  );
}

export default function HabitEntriesSection() {
  const { toast } = useFeedback();
  const [data, setData] = useState<EntryRow[]>([]);
  const [total, setTotal] = useState(0);
  const [totalDays, setTotalDays] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loaded, setLoaded] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim(), 300);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [dayOpen, setDayOpen] = useState<string | null>(null);

  const fetchPage = useCallback(async (p: number, query: string) => {
    setFetching(true);
    try {
      const params = new URLSearchParams({ page: String(p), limit: String(PAGE_DAYS), per: "day" });
      if (query) params.set("q", query);
      const res = await fetch(`/api/admin/habit-entries?${params}`);
      if (res.ok) {
        const json = await res.json();
        setData((prev) => (p === 1 ? json.data ?? [] : [...prev, ...(json.data ?? [])]));
        setTotal(json.total ?? 0);
        setTotalDays(json.days ?? 0);
        setPage(json.page ?? p);
        setTotalPages(json.totalPages || 1);
      }
    } finally {
      setFetching(false);
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-mount; state is set after the await
    fetchPage(1, q);
  }, [fetchPage, q]);
  useEffect(() => {
    fetchHabitList().then(setHabits);
  }, []);

  const byDate = useMemo(() => {
    const m = new Map<string, EntryRow[]>();
    for (const r of data) m.set(r.date, [...(m.get(r.date) ?? []), r]);
    return [...m.entries()].sort((a, b) => b[0].localeCompare(a[0]));
  }, [data]);
  const active = habits.filter((h) => h.isActive);
  const habitById = new Map(habits.map((h) => [h.id, h]));
  const today = todayPH();
  const hasToday = byDate.some(([d]) => d === today);

  return (
    <div className="flex flex-col gap-3">
      <PageHeader
        title="Habits log"
        subtitle={loaded ? `${totalDays.toLocaleString()} days · ${total.toLocaleString()} entries` : undefined}
        busy={fetching && loaded}
        actions={
          <button onClick={() => setDayOpen(today)} disabled={!active.length} className={`${primaryBtn} hidden md:inline-flex`}>
            Log today
          </button>
        }
      />
      <SearchField value={search} onChange={setSearch} placeholder="Search habit or date (YYYY-MM-DD)…" />

      {!loaded ? (
        <Skeleton />
      ) : (
        <div className="flex flex-col gap-2.5">
          {!hasToday && !q && active.length > 0 && (
            <button
              onClick={() => setDayOpen(today)}
              className="rounded-[20px] border border-dashed border-[var(--accent)]/50 bg-[var(--accent)]/[0.04] px-4 py-4 text-left hover:bg-[var(--accent)]/[0.07] transition-colors duration-200"
            >
              <span className="block text-sm font-medium text-[var(--text)]">Today isn’t logged yet</span>
              <span className="block text-xs text-[var(--text-muted)] mt-0.5">{active.length} habits · tap to log</span>
            </button>
          )}
          {byDate.length === 0 ? (
            <EmptyState title={q ? "No entries match." : "No entries yet."} />
          ) : (
            byDate.map(([date, entries]) => {
              const byHabit = new Map(entries.map((e) => [e.habitId, e]));
              const missing = q ? [] : active.filter((h) => !byHabit.has(h.id));
              return (
                <Card key={date} as="div">
                  <button type="button" onClick={() => setDayOpen(date)} className="w-full text-left px-4 py-3.5 flex flex-col gap-2.5 rounded-[20px]">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="text-sm font-semibold text-[var(--text)]">
                        {relativeDay(date)}
                        {relativeDay(date) !== formatDay(date) && <span className="font-normal text-[var(--text-muted)]"> · {formatDay(date)}</span>}
                      </span>
                      <span className="text-xs font-mono tabular-nums text-[var(--text-muted)]">
                        {entries.length}/{active.length || entries.length}
                      </span>
                    </span>
                    <span className="flex flex-wrap gap-1.5">
                      {entries.map((e) => {
                        const h = habitById.get(e.habitId) ?? { valueType: "binary", label: e.habitLabel };
                        const note = e.habitKey === SHOPS_HABIT_KEY ? shopsText(e.textValue) : e.textValue;
                        return (
                          <span key={e.id} title={note || undefined} className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${entryTone(h, e.numericValue)}`}>
                            {entryText({ ...h, label: e.habitLabel }, e.numericValue)}
                            {note ? " ·✎" : ""}
                          </span>
                        );
                      })}
                      {missing.map((h) => (
                        <span key={h.id} className="rounded-full px-2.5 py-1 text-[11px] border border-dashed border-[var(--border)] text-[var(--text-muted)]">
                          {h.label}
                        </span>
                      ))}
                    </span>
                  </button>
                </Card>
              );
            })
          )}
          {page < totalPages && <LoadMore onClick={() => fetchPage(page + 1, q)} loading={fetching} />}
        </div>
      )}
      <Fab onClick={() => setDayOpen(today)} label="Log habits" />
      {dayOpen && (
        <HabitDaySheet
          date={dayOpen}
          habits={habits}
          onClose={() => setDayOpen(null)}
          onSaved={() => {
            fetchPage(1, q);
            toast("Habits saved");
          }}
        />
      )}
    </div>
  );
}
