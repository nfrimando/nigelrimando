"use client";

import { useEffect, useState } from "react";

type WorkoutOption = { id: number; date: string; label: string | null; block: string | null; week: number | null };
type SetRow = { actual: number | null; value: number | null; measure: string | null };
type ExerciseGroup = { exerciseId: number; name: string; type: string; group: string; sets: SetRow[] };

function parse(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function n(v: number | null): string {
  if (v == null) return "—";
  return Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100);
}

/** "80×8", "BW×10", "30s", "200m" */
function chip(s: SetRow, type: string): string {
  if (type === "seconds") return `${s.value != null ? `${n(s.value)}kg · ` : ""}${n(s.actual)}s`;
  if (type === "distance") return `${n(s.actual)}m`;
  return `${s.value != null ? n(s.value) : "BW"}×${n(s.actual)}`;
}

/** Collapse identical consecutive sets: 80×8, 80×8, 80×8 → "3 × 80×8". */
function compress(sets: SetRow[], type: string): { label: string; count: number }[] {
  const out: { label: string; count: number }[] = [];
  for (const s of sets) {
    const label = chip(s, type);
    const last = out.at(-1);
    if (last && last.label === label) last.count += 1;
    else out.push({ label, count: 1 });
  }
  return out;
}

export default function WorkoutViewer({ workouts }: { workouts: WorkoutOption[] }) {
  const [selectedId, setSelectedId] = useState<number | null>(workouts[0]?.id ?? null);
  const [result, setResult] = useState<{ id: number; groups: ExerciseGroup[] } | null>(null);

  useEffect(() => {
    if (selectedId == null) return;
    let cancelled = false;
    fetch(`/api/journal/workout?id=${selectedId}`)
      .then((r) => r.json())
      .catch(() => null)
      .then((data) => {
        if (!cancelled) setResult({ id: selectedId, groups: Array.isArray(data?.exercises) ? data.exercises : [] });
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  const loading = selectedId != null && result?.id !== selectedId;
  const groups = loading ? [] : (result?.groups ?? []);

  if (workouts.length === 0) return null;

  const index = workouts.findIndex((w) => w.id === selectedId);
  const selected = workouts[index];
  const meta = selected
    ? [selected.label, selected.block ? `Block ${selected.block}` : null, selected.week ? `Week ${selected.week}` : null]
        .filter(Boolean)
        .join(" · ")
    : "";
  const totalSets = groups.reduce((a, g) => a + g.sets.length, 0);
  const kg = Math.round(
    groups.reduce(
      (a, g) => a + g.sets.reduce((b, s) => b + (s.value && s.actual ? s.value * s.actual * (s.measure === "lbs" ? 0.4536 : 1) : 0), 0),
      0,
    ),
  );

  return (
    <section className="bg-[var(--surface)] rounded-[20px] border border-[var(--border)] p-5 sm:p-6">
      <div className="flex items-start justify-between gap-3 mb-4">
        <div className="min-w-0">
          <h2 className="font-heading font-bold text-sm text-[var(--text)] tracking-tight">Workouts</h2>
          {selected && (
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              {parse(selected.date).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}
            </p>
          )}
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <NavBtn label="Older workout" disabled={index >= workouts.length - 1} onClick={() => setSelectedId(workouts[index + 1].id)}>
            ‹
          </NavBtn>
          <select
            value={selectedId ?? ""}
            onChange={(e) => setSelectedId(Number(e.target.value))}
            className="text-xs font-mono text-[var(--text)] bg-[var(--surface-alt)] border border-[var(--border)] rounded-[10px] px-2.5 py-1.5 focus:outline-none focus:ring-1 focus:ring-[var(--accent)] max-w-[9.5rem]"
            aria-label="Pick a workout"
          >
            {workouts.map((w) => (
              <option key={w.id} value={w.id}>
                {parse(w.date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "2-digit" })}
                {w.label ? ` · ${w.label}` : ""}
              </option>
            ))}
          </select>
          <NavBtn label="Newer workout" disabled={index <= 0} onClick={() => setSelectedId(workouts[index - 1].id)}>
            ›
          </NavBtn>
        </div>
      </div>

      {!loading && groups.length > 0 && (
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-[11px] font-mono text-[var(--text-muted)] mb-3">
          {meta && <span>{meta}</span>}
          <span>{groups.length} exercises</span>
          <span>{totalSets} sets</span>
          {kg > 0 && <span>{kg.toLocaleString("en-US")} kg</span>}
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center py-10">
          <div className="w-5 h-5 rounded-full border-2 border-[var(--border)] border-t-[var(--accent)] animate-spin" />
        </div>
      ) : groups.length === 0 ? (
        <p className="text-sm text-[var(--text-muted)] py-6 text-center">Nothing logged for this workout.</p>
      ) : (
        <ol className="flex flex-col">
          {groups.map((g) => (
            <li key={g.exerciseId} className="py-3 border-t border-[var(--border)] first:border-t-0">
              <div className="flex items-baseline justify-between gap-3">
                <p className="text-sm font-medium text-[var(--text)] truncate">{g.name}</p>
                <span className="text-[10px] uppercase tracking-widest text-[var(--text-muted)] shrink-0">{g.group}</span>
              </div>
              <div className="flex flex-wrap gap-1.5 mt-1.5">
                {compress(g.sets, g.type).map((c, i) => (
                  <span
                    key={i}
                    className="font-mono text-[11px] text-[var(--text)] bg-[var(--surface-alt)] rounded-[8px] px-2 py-0.5"
                  >
                    {c.count > 1 && <span className="text-[var(--text-muted)]">{c.count} × </span>}
                    {c.label}
                  </span>
                ))}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

function NavBtn({ children, label, disabled, onClick }: { children: React.ReactNode; label: string; disabled: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="w-8 h-8 rounded-full text-base text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-alt)] disabled:opacity-25 disabled:hover:bg-transparent transition-colors duration-200"
    >
      {children}
    </button>
  );
}
