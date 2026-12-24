"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

export type Preset = "3m" | "1y" | "all";
export type FilterState = {
  preset: Preset | null; // null when a month or custom dates are chosen
  month: string | null; // YYYY-MM
  from: string | null; // custom range
  to: string | null;
  venue: string | null;
  person: number | null;
};
type Option<T> = { value: T; label: string };

const PRESETS: Option<Preset>[] = [
  { value: "3m", label: "3 months" },
  { value: "1y", label: "12 months" },
  { value: "all", label: "All time" },
];

const selectClass =
  "h-9 min-w-0 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-2.5 text-xs text-[var(--text)] focus:outline-none focus:ring-2 focus:ring-[var(--accent)]";

function toQuery(s: FilterState): string {
  const q = new URLSearchParams();
  if (s.month) q.set("month", s.month);
  else if (s.from || s.to) {
    if (s.from) q.set("from", s.from);
    if (s.to) q.set("to", s.to);
  } else if (s.preset && s.preset !== "1y") q.set("range", s.preset);
  if (s.venue) q.set("venue", s.venue);
  if (s.person != null) q.set("person", String(s.person));
  const str = q.toString();
  return str ? `?${str}` : "";
}

export default function FilterBar({
  state,
  months,
  venues,
  people,
}: {
  state: FilterState;
  months: Option<string>[];
  venues: Option<string>[];
  people: Option<number>[];
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const custom = !!(state.from || state.to);
  const [showCustom, setShowCustom] = useState(custom);
  const [from, setFrom] = useState(state.from ?? "");
  const [to, setTo] = useState(state.to ?? "");

  const go = (patch: Partial<FilterState>) => {
    const next = { ...state, ...patch };
    start(() => router.push(`/journal/padel${toQuery(next)}`, { scroll: false }));
  };
  const period = { preset: null, month: null, from: null, to: null };
  const hasFilter = state.venue || state.person != null || state.month || custom || state.preset !== "1y";

  return (
    <div className={`flex flex-col gap-2 transition-opacity duration-200 ${pending ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-center gap-2">
        <div className="inline-flex rounded-[12px] bg-[var(--surface-alt)] p-0.5" role="group" aria-label="Period">
          {PRESETS.map((p) => (
            <button
              key={p.value}
              onClick={() => {
                setShowCustom(false);
                go({ ...period, preset: p.value });
              }}
              aria-pressed={state.preset === p.value}
              className={`px-3 h-8 rounded-[10px] text-xs font-medium transition-colors duration-200 ${
                state.preset === p.value ? "bg-[var(--surface)] text-[var(--text)] shadow-sm" : "text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
        <select
          aria-label="Month"
          value={state.month ?? ""}
          onChange={(e) => {
            setShowCustom(false);
            go(e.target.value ? { ...period, month: e.target.value } : { ...period, preset: "1y" });
          }}
          className={`${selectClass} ${state.month ? "!border-[var(--accent)] text-[var(--accent)]" : ""}`}
        >
          <option value="">Pick a month…</option>
          {months.map((m) => (
            <option key={m.value} value={m.value}>
              {m.label}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Venue"
          value={state.venue ?? ""}
          onChange={(e) => go({ venue: e.target.value || null })}
          className={`${selectClass} flex-1 sm:flex-none sm:max-w-[14rem] ${state.venue ? "!border-[var(--accent)] text-[var(--accent)]" : ""}`}
        >
          <option value="">All venues</option>
          {venues.map((v) => (
            <option key={v.value} value={v.value}>
              {v.label}
            </option>
          ))}
        </select>
        <select
          aria-label="Person"
          value={state.person ?? ""}
          onChange={(e) => go({ person: e.target.value ? Number(e.target.value) : null })}
          className={`${selectClass} flex-1 sm:flex-none sm:max-w-[14rem] ${state.person != null ? "!border-[var(--accent)] text-[var(--accent)]" : ""}`}
        >
          <option value="">Anyone</option>
          {people.map((p) => (
            <option key={p.value} value={p.value}>
              {p.label}
            </option>
          ))}
        </select>
        <button
          onClick={() => setShowCustom((s) => !s)}
          aria-expanded={showCustom}
          className={`text-xs h-9 px-1 ${custom ? "text-[var(--accent)]" : "text-[var(--text-muted)] hover:text-[var(--text)]"}`}
        >
          Custom dates {showCustom ? "▴" : "▾"}
        </button>
        {hasFilter && (
          <button
            onClick={() => {
              setShowCustom(false);
              setFrom("");
              setTo("");
              start(() => router.push("/journal/padel", { scroll: false }));
            }}
            className="text-xs h-9 px-1 text-[var(--text-muted)] hover:text-[var(--text)] underline underline-offset-2"
          >
            Reset
          </button>
        )}
      </div>

      {showCustom && (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (!from && !to) return;
            go({ ...period, from: from || null, to: to || null });
          }}
        >
          <input type="date" aria-label="From" value={from} onChange={(e) => setFrom(e.target.value)} className={selectClass} />
          <span className="text-xs text-[var(--text-muted)]">to</span>
          <input type="date" aria-label="To" value={to} onChange={(e) => setTo(e.target.value)} className={selectClass} />
          <button
            type="submit"
            disabled={!from && !to}
            className="h-9 px-3 rounded-[10px] bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-xs font-medium disabled:opacity-50 transition-colors"
          >
            Apply
          </button>
        </form>
      )}
    </div>
  );
}
