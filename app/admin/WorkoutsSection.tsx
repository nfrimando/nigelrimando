"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  Card,
  EmptyState,
  Fab,
  Field,
  List,
  ListRow,
  PageHeader,
  Pager,
  Sheet,
  Skeleton,
  Spinner,
  formatDay,
  inputClass,
  labelClass,
  primaryBtn,
  relativeDay,
  todayPH,
} from "@/app/admin/ui";
import { READINESS_META, type Readiness } from "@/lib/readiness";

export type WorkoutSummary = {
  id: number;
  date: string;
  block: string | null;
  week: number | null;
  label: string | null;
  readiness: Readiness | null;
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
  const [loaded, setLoaded] = useState(false);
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
    setLoaded(true);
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
    <section>
      <PageHeader
        title="Workouts"
        subtitle="Plan from a past session, then tick sets off"
        busy={fetching && loaded}
        actions={
          <button onClick={() => setShowNew(true)} className={`${primaryBtn} hidden md:inline-flex`}>
            + New workout
          </button>
        }
      />

      {!loaded ? (
        <Skeleton rows={6} />
      ) : workouts.length === 0 ? (
        <Card>
          <EmptyState
            title="No workouts yet."
            action={
              <button onClick={() => setShowNew(true)} className={primaryBtn}>
                + New workout
              </button>
            }
          />
        </Card>
      ) : (
        <List>
          {workouts.map((w) => {
            const bw = blockWeek(w);
            const pending = w.setCount - w.loggedCount;
            const names = w.exercises.slice(0, 4).join(", ") + (w.exercises.length > 4 ? ` +${w.exercises.length - 4}` : "");
            return (
              <ListRow
                key={w.id}
                href={`/admin/workouts/${w.id}`}
                leading={
                  <span className="relative w-10 h-10 rounded-[12px] bg-[var(--surface-alt)] flex flex-col items-center justify-center leading-none">
                    {w.readiness && (
                      <span
                        className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full ring-2 ring-[var(--surface)]"
                        style={{ background: READINESS_META[w.readiness].color }}
                        title={`${READINESS_META[w.readiness].label}: ${READINESS_META[w.readiness].hint}`}
                        aria-label={`${READINESS_META[w.readiness].label} day`}
                      />
                    )}
                    <span className="text-[9px] uppercase tracking-wide text-[var(--text-muted)]">
                      {new Date(w.date + "T00:00:00").toLocaleDateString("en-US", { month: "short" })}
                    </span>
                    <span className="font-mono text-sm font-semibold text-[var(--text)]">{Number(w.date.slice(8))}</span>
                  </span>
                }
                title={
                  <>
                    {w.label || relativeDay(w.date)}
                    {w.label && <span className="font-normal text-[var(--text-muted)]"> · {relativeDay(w.date)}</span>}
                  </>
                }
                meta={[bw, names].filter(Boolean).join(" · ") || "No exercises yet"}
                trailing={
                  <span
                    className={`font-mono text-[11px] tabular-nums rounded-full px-2 py-0.5 ${
                      pending > 0 ? "text-[var(--warm)] bg-[var(--warm)]/10" : "text-[var(--text-muted)] bg-[var(--surface-alt)]"
                    }`}
                  >
                    {pending > 0 ? `${w.loggedCount}/${w.setCount}` : `${w.setCount} sets`}
                  </span>
                }
              />
            );
          })}
        </List>
      )}

      <Pager page={page} totalPages={totalPages} onPage={load} busy={fetching} />
      <Fab onClick={() => setShowNew(true)} label="New workout" />

      {showNew && <NewWorkoutSheet recent={page === 1 ? workouts.slice(0, 10) : []} onClose={() => setShowNew(false)} />}
    </section>
  );
}

export function NewWorkoutSheet({ recent, onClose, defaultDate }: { recent: WorkoutSummary[]; onClose: () => void; defaultDate?: string }) {
  const router = useRouter();
  const [sourceId, setSourceId] = useState<number | null>(recent[0]?.id ?? null);
  const source = recent.find((w) => w.id === sourceId) ?? null;
  const [date, setDate] = useState(defaultDate ?? todayPH());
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
    <Sheet
      title="New workout"
      onClose={onClose}
      footer={
        <button onClick={create} disabled={saving || !date} className={`${primaryBtn} w-full`}>
          {saving && <Spinner light />}
          {source ? `Copy ${source.setCount} sets as plan` : "Create workout"}
        </button>
      }
    >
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
          <div className="col-span-2">
            <Field label="Date">
              <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
            </Field>
          </div>
          <div className="col-span-2">
            <Field label="Label">
              <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder="e.g. Push A" className={inputClass} />
            </Field>
          </div>
          <Field label="Block">
            <input value={block} onChange={(e) => setBlock(e.target.value)} inputMode="numeric" placeholder="44" className={inputClass} />
          </Field>
          <label className="flex flex-col gap-1.5">
            <span className={labelClass}>Week</span>
            <div className="flex gap-1.5">
              <input value={week} onChange={(e) => setWeek(e.target.value)} inputMode="numeric" placeholder="1" className={inputClass} />
              <button
                type="button"
                onClick={() => setWeek(String((Number(week) || 0) + 1))}
                className="shrink-0 min-w-11 px-3 rounded-[14px] border border-[var(--border)] text-xs font-mono text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-alt)] transition-colors duration-200"
                title="Next week"
              >
                +1
              </button>
            </div>
          </label>
        </div>

        {error && <p className="text-sm text-red-500">{error}</p>}
      </div>
    </Sheet>
  );
}

function SourceOption({ selected, onClick, title, sub }: { selected: boolean; onClick: () => void; title: string; sub: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={selected}
      className={`text-left rounded-[14px] border px-3.5 py-2.5 min-h-12 transition-colors duration-200 ${
        selected ? "border-[var(--accent)] bg-[var(--accent)]/5" : "border-[var(--border)] hover:bg-[var(--surface-alt)]"
      }`}
    >
      <span className="block text-sm text-[var(--text)]">{title}</span>
      {sub && <span className="block text-xs text-[var(--text-muted)] truncate mt-0.5">{sub}</span>}
    </button>
  );
}
