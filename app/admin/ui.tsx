"use client";

import { useEffect, useMemo, useState } from "react";
import type { Exercise } from "@/lib/schema";

export type ExerciseOption = Exercise & { setCount: number; lastUsed: string | null };

export const inputClass =
  "w-full px-3 py-2 rounded-[14px] border border-[var(--border)] bg-[var(--surface-alt)] text-[var(--text)] text-sm focus:outline-none focus:ring-2 focus:ring-[var(--accent)]";
export const primaryBtn =
  "bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium min-h-11 px-5 rounded-[14px] transition-colors duration-200 disabled:opacity-50 whitespace-nowrap inline-flex items-center justify-center gap-2";
export const secondaryBtn =
  "bg-[var(--surface-alt)] text-[var(--text-muted)] hover:text-[var(--text)] text-sm font-medium min-h-11 px-5 rounded-[14px] transition-colors duration-200 whitespace-nowrap inline-flex items-center justify-center gap-2 disabled:opacity-50";
export const labelClass = "text-[11px] font-medium text-[var(--text-muted)] uppercase tracking-wide";

export function todayPH(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
}

/** "2026-12-24" → "Thu, Dec 24" (adds the year when it isn't the current one). */
export function formatDay(date: string, withYear?: boolean): string {
  const [y, m, d] = date.split("-").map(Number);
  const showYear = withYear ?? y !== Number(todayPH().slice(0, 4));
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(showYear ? { year: "numeric" } : {}),
  });
}

/** Compact number: 72.5 → "72.5", 80 → "80". */
export function n(v: number | null | undefined): string {
  if (v == null) return "—";
  return Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100);
}

/** One set as "80×8", "BW×10", "30s", "200m". */
export function setLabel(
  s: { value: number | null; actual: number | null; planned?: number | null },
  type: string = "reps",
): string {
  const reps = s.actual ?? s.planned ?? null;
  const unit = type === "seconds" ? "s" : type === "distance" ? "m" : "";
  if (unit) return `${s.value != null ? `${n(s.value)}×` : ""}${n(reps)}${unit}`;
  return `${s.value != null ? n(s.value) : "BW"}×${n(reps)}`;
}

export function Spinner({ light }: { light?: boolean }) {
  return (
    <span
      className={`inline-block w-3.5 h-3.5 rounded-full border-2 border-t-transparent animate-spin ${light ? "border-white" : "border-[var(--accent)]"}`}
    />
  );
}

export function SaveStatus({ pending, failed }: { pending: number; failed: boolean }) {
  if (pending > 0)
    return (
      <span className="text-xs text-[var(--text-muted)] inline-flex items-center gap-2">
        <Spinner /> Saving…
      </span>
    );
  if (failed) return <span className="text-xs text-red-500">Couldn’t save. Check connection.</span>;
  return <span className="text-xs text-[var(--success)]">Saved</span>;
}

/** Bottom sheet on mobile, centered dialog from sm up. */
export function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-black/30 sm:p-4" onClick={onClose}>
      <div
        className="bg-[var(--surface)] w-full sm:max-w-lg rounded-t-[20px] sm:rounded-[20px] border border-[var(--border)] shadow-lg max-h-[88vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-5 pt-4 pb-3 border-b border-[var(--border)]">
          <h3 className="font-heading font-bold text-base text-[var(--text)] tracking-tight">{title}</h3>
          <button onClick={onClose} className="w-9 h-9 -mr-2 rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-alt)]" aria-label="Close">
            ✕
          </button>
        </div>
        <div className="overflow-y-auto px-5 py-4">{children}</div>
      </div>
    </div>
  );
}

/** Searchable exercise list, most recently used first. */
export function ExercisePicker({
  exercises,
  onPick,
  exclude = [],
}: {
  exercises: ExerciseOption[];
  onPick: (ex: ExerciseOption) => void;
  exclude?: number[];
}) {
  const [query, setQuery] = useState("");
  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return exercises
      .filter((e) => !exclude.includes(e.id))
      .filter((e) => !q || e.name.toLowerCase().includes(q) || e.primaryTarget.toLowerCase().includes(q))
      .sort((a, b) => (b.lastUsed ?? "").localeCompare(a.lastUsed ?? "") || a.name.localeCompare(b.name));
  }, [exercises, exclude, query]);

  return (
    <div className="flex flex-col gap-3">
      <input
        type="search"
        autoFocus
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder="Search exercise or muscle…"
        className={inputClass}
      />
      <ul className="flex flex-col divide-y divide-[var(--border)] -mx-1">
        {list.map((ex) => (
          <li key={ex.id}>
            <button
              onClick={() => onPick(ex)}
              className="w-full text-left px-1 py-3 flex items-center justify-between gap-3 hover:bg-[var(--surface-alt)] rounded-[10px] transition-colors"
            >
              <span className="min-w-0">
                <span className="block text-sm text-[var(--text)] truncate">{ex.name}</span>
                <span className="block text-xs text-[var(--text-muted)]">
                  {ex.primaryTarget}
                  {ex.type !== "reps" ? ` · ${ex.type}` : ""}
                </span>
              </span>
              <span className="text-[11px] font-mono text-[var(--text-muted)] shrink-0">
                {ex.lastUsed ? formatDay(ex.lastUsed) : "never"}
              </span>
            </button>
          </li>
        ))}
        {list.length === 0 && <li className="py-6 text-center text-sm text-[var(--text-muted)]">No matches.</li>}
      </ul>
    </div>
  );
}

export async function fetchExerciseOptions(): Promise<ExerciseOption[]> {
  const res = await fetch("/api/admin/exercises");
  return res.ok ? res.json() : [];
}
