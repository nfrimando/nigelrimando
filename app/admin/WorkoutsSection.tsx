"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Sheet,
  Spinner,
  formatDay,
  inputClass,
  labelClass,
  primaryBtn,
  secondaryBtn,
  todayPH,
} from "@/app/admin/ui";

type WorkoutSummary = {
  id: number;
  date: string;
  block: string | null;
  week: number | null;
  label: string | null;
  setCount: number;
  loggedCount: number;
  exercises: string[];
};

function blockWeek(w: { block: string | null; week: number | null }): string | null {
  const parts = [w.block ? `Block ${w.block}` : null, w.week ? `Wk ${w.week}` : null].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

export default function WorkoutsSection() {
  const [workouts, setWorkouts] = useState<WorkoutSummary[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [fetching, setFetching] = useState(true);
  const [showNew, setShowNew] = useState(false);

  async function fetchPage(p: number) {
    const res = await fetch(`/api/admin/workouts?page=${p}&limit=20`);
    if (res.ok) {
      const json = await res.json();
      setWorkouts(json.data);
      setTotalPages(json.totalPages);
      setPage(p);
    }
    setFetching(false);
  }

  function load(p: number) {
    setFetching(true);
    fetchPage(p);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-mount; state is set after the await
    fetchPage(1);
  }, []);

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-heading font-bold text-base text-[var(--text)] tracking-tight flex items-center gap-2">
          Workouts {fetching && <Spinner />}
        </h2>
        <button onClick={() => setShowNew(true)} className={primaryBtn}>
          + New workout
        </button>
      </div>

      <ul className="flex flex-col gap-3">
        {workouts.map((w) => {
          const bw = blockWeek(w);
          const pending = w.setCount - w.loggedCount;
          return (
            <li key={w.id}>
              <Link
                href={`/admin/workouts/${w.id}`}
                className="block bg-[var(--surface)] rounded-[20px] border border-[var(--border)] p-4 sm:p-5 hover:border-[var(--accent)] transition-colors duration-200"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-heading font-bold text-[15px] text-[var(--text)] tracking-tight">
                      {formatDay(w.date)}
                      {w.label && <span className="font-sans font-normal text-[var(--text-muted)]"> · {w.label}</span>}
                    </p>
                    {bw && <p className="text-xs text-[var(--text-muted)] mt-0.5">{bw}</p>}
                  </div>
                  <span
                    className={`font-mono text-[11px] rounded-[8px] px-2 py-1 shrink-0 border ${
                      pending > 0
                        ? "text-[var(--warm)] border-[var(--warm)]/30 bg-[var(--warm)]/5"
                        : "text-[var(--accent)] border-[var(--border)] bg-[var(--surface-alt)]"
                    }`}
                  >
                    {pending > 0 ? `${w.loggedCount}/${w.setCount} logged` : `${w.setCount} sets`}
                  </span>
                </div>
                {w.exercises.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-3">
                    {w.exercises.slice(0, 6).map((name) => (
                      <span key={name} className="text-[11px] text-[var(--text-muted)] bg-[var(--surface-alt)] rounded-full px-2.5 py-0.5">
                        {name}
                      </span>
                    ))}
                    {w.exercises.length > 6 && (
                      <span className="text-[11px] text-[var(--text-muted)] px-1 py-0.5">+{w.exercises.length - 6}</span>
                    )}
                  </div>
                )}
              </Link>
            </li>
          );
        })}
        {!fetching && workouts.length === 0 && (
          <li className="text-sm text-[var(--text-muted)] py-8 text-center">No workouts yet.</li>
        )}
      </ul>

      {totalPages > 1 && (
        <div className="flex items-center justify-between">
          <button onClick={() => load(page - 1)} disabled={page <= 1 || fetching} className={secondaryBtn}>
            ← Newer
          </button>
          <span className="text-xs text-[var(--text-muted)] font-mono">
            {page} / {totalPages}
          </span>
          <button onClick={() => load(page + 1)} disabled={page >= totalPages || fetching} className={secondaryBtn}>
            Older →
          </button>
        </div>
      )}

      {showNew && <NewWorkoutSheet recent={page === 1 ? workouts.slice(0, 10) : []} onClose={() => setShowNew(false)} />}
    </section>
  );
}

function NewWorkoutSheet({ recent, onClose }: { recent: WorkoutSummary[]; onClose: () => void }) {
  const router = useRouter();
  const [sourceId, setSourceId] = useState<number | null>(recent[0]?.id ?? null);
  const source = recent.find((w) => w.id === sourceId) ?? null;
  const [date, setDate] = useState(todayPH());
  const [label, setLabel] = useState(source?.label ?? "");
  const [block, setBlock] = useState(source?.block ?? "");
  const [week, setWeek] = useState(source?.week != null ? String(source.week) : "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  function pickSource(w: WorkoutSummary | null) {
    setSourceId(w?.id ?? null);
    if (w) {
      setLabel(w.label ?? "");
      setBlock(w.block ?? "");
      setWeek(w.week != null ? String(w.week) : "");
    }
  }

  async function create() {
    setSaving(true);
    setError("");
    const res = await fetch("/api/admin/workouts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ date, label, block, week, fromWorkoutId: sourceId }),
    });
    if (res.ok) {
      const w = await res.json();
      router.push(`/admin/workouts/${w.id}`);
    } else {
      setSaving(false);
      setError((await res.json().catch(() => ({}))).error ?? "Failed to create workout.");
    }
  }

  return (
    <Sheet title="New workout" onClose={onClose}>
      <div className="flex flex-col gap-5">
        <div>
          <p className={`${labelClass} mb-2`}>Start from</p>
          <div className="flex flex-col gap-2">
            <SourceOption selected={sourceId === null} onClick={() => pickSource(null)} title="Blank workout" sub="Add exercises as you go" />
            {recent.map((w) => (
              <SourceOption
                key={w.id}
                selected={sourceId === w.id}
                onClick={() => pickSource(w)}
                title={`${formatDay(w.date)}${w.label ? ` · ${w.label}` : ""}`}
                sub={[blockWeek(w), w.exercises.slice(0, 4).join(", ") + (w.exercises.length > 4 ? "…" : "")]
                  .filter(Boolean)
                  .join(" — ")}
              />
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <label className="flex flex-col gap-1 col-span-2">
            <span className={labelClass}>Date</span>
            <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
          </label>
          <label className="flex flex-col gap-1 col-span-2">
            <span className={labelClass}>Label</span>
            <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Push A" className={inputClass} />
          </label>
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Block</span>
            <input value={block} onChange={(e) => setBlock(e.target.value)} inputMode="numeric" placeholder="44" className={inputClass} />
          </label>
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Week</span>
            <div className="flex gap-1.5">
              <input value={week} onChange={(e) => setWeek(e.target.value)} inputMode="numeric" placeholder="1" className={inputClass} />
              <button
                type="button"
                onClick={() => setWeek(String((Number(week) || 0) + 1))}
                className="shrink-0 px-3 rounded-[14px] border border-[var(--border)] text-xs text-[var(--text-muted)] hover:text-[var(--text)]"
                title="Next week"
              >
                +1
              </button>
            </div>
          </label>
        </div>

        {error && <p className="text-sm text-red-500">{error}</p>}
        <button onClick={create} disabled={saving || !date} className={primaryBtn}>
          {saving && <Spinner light />}
          {source ? `Copy ${source.setCount} sets as plan` : "Create workout"}
        </button>
      </div>
    </Sheet>
  );
}

function SourceOption({ selected, onClick, title, sub }: { selected: boolean; onClick: () => void; title: string; sub: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`text-left rounded-[14px] border px-3.5 py-2.5 transition-colors duration-200 ${
        selected ? "border-[var(--accent)] bg-[var(--accent)]/5" : "border-[var(--border)] hover:bg-[var(--surface-alt)]"
      }`}
    >
      <span className="block text-sm text-[var(--text)]">{title}</span>
      {sub && <span className="block text-xs text-[var(--text-muted)] truncate mt-0.5">{sub}</span>}
    </button>
  );
}
