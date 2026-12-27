"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { LastSet, WorkoutDetail, WorkoutSetRow } from "@/lib/workouts";
import { READINESS, READINESS_META, type Readiness } from "@/lib/readiness";
import {
  EditorHeader,
  ExercisePicker,
  type ExerciseOption,
  SaveStatus,
  Sheet,
  Spinner,
  fetchExerciseOptions,
  formatDay,
  inputClass,
  labelClass,
  n,
  primaryBtn,
  secondaryBtn,
  setLabel,
  useFeedback,
} from "@/app/admin/ui";

type Group = { exerciseId: number; name: string; type: string; sets: WorkoutSetRow[] };
type SetPatch = Partial<Pick<WorkoutSetRow, "planned" | "actual" | "value" | "measure" | "notes">>;

export default function WorkoutEditor({ initial }: { initial: WorkoutDetail }) {
  const router = useRouter();
  const { confirm } = useFeedback();
  const [detail, setDetail] = useState(initial);
  const [pending, setPending] = useState(0);
  const [failed, setFailed] = useState(false);
  const [exerciseOptions, setExerciseOptions] = useState<ExerciseOption[] | null>(null);
  const [sheet, setSheet] = useState<{ kind: "add" } | { kind: "swap"; exerciseId: number } | null>(null);

  const { workout } = detail;

  const groups = useMemo(() => {
    const out: Group[] = [];
    for (const s of detail.sets) {
      let g = out.find((x) => x.exerciseId === s.exerciseId);
      if (!g) {
        g = { exerciseId: s.exerciseId, name: s.exerciseName, type: s.exerciseType, sets: [] };
        out.push(g);
      }
      g.sets.push(s);
    }
    return out;
  }, [detail.sets]);

  const previousByExercise = useMemo(() => {
    const m = new Map<number, LastSet[]>();
    for (const p of detail.previous) m.set(p.exerciseId, [...(m.get(p.exerciseId) ?? []), p]);
    return m;
  }, [detail.previous]);

  const unlogged = detail.sets.filter((s) => s.actual == null && s.planned != null).length;
  const logged = detail.sets.filter((s) => s.actual != null).length;

  /** Run a request, tracking the saving indicator. Returns parsed JSON or null on failure. */
  const call = useCallback(async <T,>(url: string, init: RequestInit): Promise<T | null> => {
    setPending((p) => p + 1);
    try {
      const res = await fetch(url, {
        ...init,
        headers: { "Content-Type": "application/json", ...(init.headers ?? {}) },
      });
      if (!res.ok) throw new Error(String(res.status));
      setFailed(false);
      return (await res.json()) as T;
    } catch {
      setFailed(true);
      return null;
    } finally {
      setPending((p) => p - 1);
    }
  }, []);

  async function ensureExercises() {
    if (!exerciseOptions) setExerciseOptions(await fetchExerciseOptions());
  }

  // ── Set-level ──────────────────────────────────────────────────────────────

  async function patchSet(id: number, patch: SetPatch) {
    const before = detail.sets.find((s) => s.id === id);
    if (!before) return;
    setDetail((d) => ({ ...d, sets: d.sets.map((s) => (s.id === id ? { ...s, ...patch } : s)) }));
    const row = await call<WorkoutSetRow>(`/api/admin/sets/${id}`, { method: "PATCH", body: JSON.stringify(patch) });
    setDetail((d) => ({
      ...d,
      sets: d.sets.map((s) =>
        s.id === id
          ? row
            ? { ...s, planned: row.planned, actual: row.actual, value: row.value, measure: row.measure, notes: row.notes }
            : before
          : s,
      ),
    }));
  }

  async function deleteSet(id: number) {
    const ok = await call(`/api/admin/sets/${id}`, { method: "DELETE" });
    if (ok) await refresh();
  }

  async function addSet(group: Group) {
    const last = group.sets[group.sets.length - 1];
    const rows = await call<WorkoutSetRow[]>("/api/admin/sets", {
      method: "POST",
      body: JSON.stringify({
        workoutId: workout.id,
        exerciseId: group.exerciseId,
        planned: last?.planned ?? last?.actual ?? null,
        value: last?.value ?? null,
        measure: last?.measure ?? null,
        notes: last?.notes ?? null,
      }),
    });
    if (rows) {
      setDetail((d) => {
        const extra = rows.map((r) => ({ ...r, exerciseName: group.name, exerciseType: group.type }));
        // insert right after the group's last set to keep display order
        const idx = d.sets.findLastIndex((s) => s.exerciseId === group.exerciseId);
        const next = [...d.sets];
        next.splice(idx + 1, 0, ...extra);
        return { ...d, sets: next };
      });
    }
  }

  // ── Exercise-level ─────────────────────────────────────────────────────────

  async function refresh() {
    const d = await call<WorkoutDetail>(`/api/admin/workouts/${workout.id}`, { method: "GET" });
    if (d) setDetail(d);
  }

  async function move(exerciseId: number, dir: -1 | 1) {
    const order = groups.map((g) => g.exerciseId);
    const i = order.indexOf(exerciseId);
    const j = i + dir;
    if (j < 0 || j >= order.length) return;
    [order[i], order[j]] = [order[j], order[i]];
    // optimistic: re-sort sets by the new exercise order
    setDetail((d) => ({
      ...d,
      sets: [...d.sets].sort(
        (a, b) => order.indexOf(a.exerciseId) - order.indexOf(b.exerciseId) || (a.setNumber ?? 0) - (b.setNumber ?? 0),
      ),
    }));
    const d = await call<WorkoutDetail>(`/api/admin/workouts/${workout.id}/exercises`, {
      method: "PUT",
      body: JSON.stringify({ exerciseIds: order }),
    });
    if (d) setDetail(d);
  }

  async function removeExercise(group: Group) {
    if (!(await confirm({ title: `Remove ${group.name}?`, body: `Its ${group.sets.length} sets are removed from this workout.`, confirmLabel: "Remove", destructive: true })))
      return;
    const d = await call<WorkoutDetail>(`/api/admin/workouts/${workout.id}/exercises?exerciseId=${group.exerciseId}`, {
      method: "DELETE",
    });
    if (d) setDetail(d);
  }

  async function swapExercise(fromExerciseId: number, to: ExerciseOption) {
    setSheet(null);
    const d = await call<WorkoutDetail>(`/api/admin/workouts/${workout.id}/exercises`, {
      method: "PATCH",
      body: JSON.stringify({ fromExerciseId, toExerciseId: to.id }),
    });
    if (d) setDetail(d);
  }

  async function addExercise(ex: ExerciseOption, setsToAdd: { planned: number | null; value: number | null; measure: string | null; notes: string | null }[]) {
    setSheet(null);
    const rows = await call<WorkoutSetRow[]>("/api/admin/sets", {
      method: "POST",
      body: JSON.stringify({ workoutId: workout.id, exerciseId: ex.id, sets: setsToAdd }),
    });
    if (rows) await refresh();
  }

  // ── Workout-level ──────────────────────────────────────────────────────────

  async function patchWorkout(patch: Record<string, unknown>) {
    setDetail((d) => ({ ...d, workout: { ...d.workout, ...patch } }));
    const d = await call<WorkoutDetail>(`/api/admin/workouts/${workout.id}`, {
      method: "PATCH",
      body: JSON.stringify(patch),
    });
    if (d) setDetail(d);
  }

  async function markAllDone() {
    setDetail((d) => ({
      ...d,
      sets: d.sets.map((s) => (s.actual == null && s.planned != null ? { ...s, actual: s.planned } : s)),
    }));
    const d = await call<WorkoutDetail>(`/api/admin/workouts/${workout.id}`, {
      method: "PATCH",
      body: JSON.stringify({ markAllDone: true }),
    });
    if (d) setDetail(d);
  }

  async function deleteWorkout() {
    if (
      !(await confirm({
        title: "Delete this workout?",
        body: `Its ${detail.sets.length} sets go too. This can’t be undone.`,
        confirmLabel: "Delete workout",
        destructive: true,
      }))
    )
      return;
    const ok = await call(`/api/admin/workouts/${workout.id}`, { method: "DELETE" });
    if (ok) router.push("/admin?tab=Workouts");
  }

  return (
    <div className="min-h-screen bg-[var(--bg)] pb-28">
      <EditorHeader
        back="/admin?tab=Workouts"
        backLabel="Workouts"
        title={formatDay(workout.date)}
        right={<SaveStatus pending={pending} failed={failed} />}
      />

      <main className="max-w-[760px] mx-auto px-4 py-5 flex flex-col gap-4">
        <WorkoutHeader workout={workout} logged={logged} total={detail.sets.length} onPatch={patchWorkout} onDelete={deleteWorkout} />

        {groups.map((g, i) => (
          <ExerciseCard
            key={g.exerciseId}
            group={g}
            previous={previousByExercise.get(g.exerciseId) ?? []}
            isFirst={i === 0}
            isLast={i === groups.length - 1}
            onMove={(dir) => move(g.exerciseId, dir)}
            onRemove={() => removeExercise(g)}
            onSwap={() => {
              ensureExercises();
              setSheet({ kind: "swap", exerciseId: g.exerciseId });
            }}
            onAddSet={() => addSet(g)}
            onPatchSet={patchSet}
            onDeleteSet={deleteSet}
          />
        ))}

        <button
          onClick={() => {
            ensureExercises();
            setSheet({ kind: "add" });
          }}
          className="min-h-14 rounded-[20px] border border-dashed border-[var(--border)] text-sm font-medium text-[var(--text-muted)] hover:text-[var(--accent)] hover:border-[var(--accent)] transition-colors duration-200"
        >
          + Add exercise
        </button>
      </main>

      {/* Bottom action bar */}
      {unlogged > 0 && (
        <div className="fixed bottom-0 inset-x-0 z-30 bg-[var(--surface)]/92 backdrop-blur-md border-t border-[var(--border)] pb-[env(safe-area-inset-bottom)] admin-sheet-up">
          <div className="max-w-[760px] mx-auto px-4 py-3 flex items-center justify-between gap-3">
            <span className="text-xs text-[var(--text-muted)]">
              <span className="font-mono text-[var(--text)]">{unlogged}</span> planned set{unlogged === 1 ? "" : "s"} left
            </span>
            <button onClick={markAllDone} className={primaryBtn}>
              ✓ Mark all done
            </button>
          </div>
        </div>
      )}

      {sheet?.kind === "add" && (
        <Sheet title="Add exercise" onClose={() => setSheet(null)}>
          {exerciseOptions ? (
            <AddExerciseFlow
              exercises={exerciseOptions}
              exclude={groups.map((g) => g.exerciseId)}
              workoutId={workout.id}
              date={workout.date}
              onAdd={addExercise}
            />
          ) : (
            <div className="py-10 flex justify-center"><Spinner /></div>
          )}
        </Sheet>
      )}
      {sheet?.kind === "swap" && (
        <Sheet title="Swap exercise" onClose={() => setSheet(null)}>
          {exerciseOptions ? (
            <ExercisePicker
              exercises={exerciseOptions}
              exclude={[sheet.exerciseId]}
              onPick={(ex) => swapExercise(sheet.exerciseId, ex)}
            />
          ) : (
            <div className="py-10 flex justify-center"><Spinner /></div>
          )}
        </Sheet>
      )}
    </div>
  );
}

// ── Pieces ───────────────────────────────────────────────────────────────────

function ReadinessPicker({ value, onChange }: { value: Readiness | null; onChange: (r: Readiness | null) => void }) {
  return (
    <div className="mt-4">
      <p className={`${labelClass} mb-2`}>How I feel</p>
      <div className="grid grid-cols-3 gap-2">
        {READINESS.map((r) => {
          const m = READINESS_META[r];
          const on = value === r;
          return (
            <button
              key={r}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(on ? null : r)}
              title={on ? "Tap again to clear" : m.hint}
              className={`min-h-11 rounded-[14px] border px-2 py-2 flex flex-col items-center justify-center gap-0.5 transition-colors duration-200 ${
                on ? "" : "border-[var(--border)] hover:bg-[var(--surface-alt)]"
              }`}
              style={on ? { borderColor: m.color, background: `${m.color}1A` } : undefined}
            >
              <span className="flex items-center gap-1.5 text-sm text-[var(--text)]">
                <span
                  className="w-2.5 h-2.5 rounded-full transition-opacity duration-200"
                  style={{ background: m.color, opacity: on || value == null ? 1 : 0.35 }}
                />
                {m.label}
              </span>
              <span className="text-[11px] leading-tight text-[var(--text-muted)] text-center">{m.hint}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function WorkoutHeader({
  workout,
  logged,
  total,
  onPatch,
  onDelete,
}: {
  workout: WorkoutDetail["workout"];
  logged: number;
  total: number;
  onPatch: (p: Record<string, unknown>) => void;
  onDelete: () => void;
}) {
  const [editing, setEditing] = useState(false);
  const summary = [workout.block ? `Block ${workout.block}` : null, workout.week ? `Week ${workout.week}` : null]
    .filter(Boolean)
    .join(" · ");

  return (
    <section className="bg-[var(--surface)] rounded-[20px] border border-[var(--border)] p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-heading font-bold text-xl text-[var(--text)] tracking-tight">
            {formatDay(workout.date, true)}
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-0.5">
            {[workout.label, summary].filter(Boolean).join(" · ") || "No label"}
          </p>
        </div>
        <div className="text-right shrink-0">
          <p className="font-mono text-sm text-[var(--text)]">
            {logged}/{total}
          </p>
          <p className="text-[11px] text-[var(--text-muted)]">sets logged</p>
        </div>
      </div>

      <ReadinessPicker value={workout.readiness} onChange={(readiness) => onPatch({ readiness })} />

      {editing ? (
        <div className="grid grid-cols-2 gap-3 mt-4">
          <label className="flex flex-col gap-1 col-span-2">
            <span className={labelClass}>Date</span>
            <input
              type="date"
              defaultValue={workout.date}
              onBlur={(e) => e.target.value && e.target.value !== workout.date && onPatch({ date: e.target.value })}
              className={inputClass}
            />
          </label>
          <label className="flex flex-col gap-1 col-span-2">
            <span className={labelClass}>Label</span>
            <input
              defaultValue={workout.label ?? ""}
              placeholder="e.g. Push A"
              onBlur={(e) => e.target.value !== (workout.label ?? "") && onPatch({ label: e.target.value })}
              className={inputClass}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Block</span>
            <input
              defaultValue={workout.block ?? ""}
              inputMode="numeric"
              onBlur={(e) => e.target.value !== (workout.block ?? "") && onPatch({ block: e.target.value })}
              className={inputClass}
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Week</span>
            <input
              defaultValue={workout.week ?? ""}
              inputMode="numeric"
              onBlur={(e) => e.target.value !== String(workout.week ?? "") && onPatch({ week: e.target.value })}
              className={inputClass}
            />
          </label>
          <label className="flex flex-col gap-1 col-span-2">
            <span className={labelClass}>Notes</span>
            <textarea
              defaultValue={workout.notes ?? ""}
              rows={2}
              placeholder="How did it feel?"
              onBlur={(e) => e.target.value !== (workout.notes ?? "") && onPatch({ notes: e.target.value })}
              className={inputClass}
            />
          </label>
          <div className="col-span-2 flex items-center justify-between pt-1">
            <button onClick={onDelete} className="text-xs text-red-400 hover:text-red-600 py-2">
              Delete workout
            </button>
            <button onClick={() => setEditing(false)} className={secondaryBtn}>
              Done
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3 mt-3">
          <p className="text-sm text-[var(--text-muted)] italic truncate">{workout.notes ?? ""}</p>
          <button onClick={() => setEditing(true)} className="text-xs text-[var(--accent)] hover:text-[var(--accent-hover)] py-2 shrink-0">
            Edit details
          </button>
        </div>
      )}
    </section>
  );
}

function ExerciseCard({
  group,
  previous,
  isFirst,
  isLast,
  onMove,
  onRemove,
  onSwap,
  onAddSet,
  onPatchSet,
  onDeleteSet,
}: {
  group: Group;
  previous: LastSet[];
  isFirst: boolean;
  isLast: boolean;
  onMove: (dir: -1 | 1) => void;
  onRemove: () => void;
  onSwap: () => void;
  onAddSet: () => void;
  onPatchSet: (id: number, patch: SetPatch) => void;
  onDeleteSet: (id: number) => void;
}) {
  const [menu, setMenu] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!menu) return;
    const close = (e: MouseEvent) => !menuRef.current?.contains(e.target as Node) && setMenu(false);
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [menu]);

  const repsUnit = group.type === "seconds" ? "sec" : group.type === "distance" ? "m" : "reps";

  return (
    <section className="bg-[var(--surface)] rounded-[20px] border border-[var(--border)] p-4 sm:p-5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 pt-1">
          <h2 className="font-heading font-bold text-[15px] text-[var(--text)] tracking-tight">{group.name}</h2>
          {previous.length > 0 && (
            <p className="text-xs text-[var(--text-muted)] mt-0.5 font-mono truncate">
              Last {formatDay(previous[0].date)}: {previous.map((p) => setLabel(p, group.type)).join(" · ")}
            </p>
          )}
        </div>
        <div className="flex items-center shrink-0 -mr-1.5" ref={menuRef}>
          <IconBtn label="Move up" disabled={isFirst} onClick={() => onMove(-1)}>↑</IconBtn>
          <IconBtn label="Move down" disabled={isLast} onClick={() => onMove(1)}>↓</IconBtn>
          <div className="relative">
            <IconBtn label="More" onClick={() => setMenu((m) => !m)}>⋯</IconBtn>
            {menu && (
              <div className="absolute right-0 top-full mt-1 z-20 w-40 bg-[var(--surface)] border border-[var(--border)] rounded-[14px] shadow-lg py-1">
                <button onClick={() => { setMenu(false); onSwap(); }} className="w-full text-left px-4 py-2.5 text-sm text-[var(--text)] hover:bg-[var(--surface-alt)]">
                  Swap exercise
                </button>
                <button onClick={() => { setMenu(false); onRemove(); }} className="w-full text-left px-4 py-2.5 text-sm text-red-500 hover:bg-[var(--surface-alt)]">
                  Remove
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="grid grid-cols-[1.75rem_1fr_1fr_3rem] items-center gap-x-2 mt-3 mb-1 px-0.5">
        <span className={labelClass}>Set</span>
        <span className={labelClass}>Load</span>
        <span className={labelClass}>{repsUnit}</span>
        <span className={`${labelClass} text-center`}>Done</span>
      </div>
      <div className="flex flex-col">
        {group.sets.map((s) => (
          <SetRow key={s.id} set={s} repsUnit={repsUnit} onPatch={(p) => onPatchSet(s.id, p)} onDelete={() => onDeleteSet(s.id)} />
        ))}
      </div>

      <button onClick={onAddSet} className="mt-2 w-full min-h-11 rounded-[14px] text-sm text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--surface-alt)] transition-colors duration-200">
        + Set
      </button>
    </section>
  );
}

function SetRow({
  set,
  repsUnit,
  onPatch,
  onDelete,
}: {
  set: WorkoutSetRow;
  repsUnit: string;
  onPatch: (p: SetPatch) => void;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const { actual, planned } = set;

  const state: "todo" | "done" | "partial" | "failed" =
    actual == null ? "todo" : actual === 0 ? "failed" : planned == null || actual === planned ? "done" : "partial";

  function tapStatus() {
    if (state === "todo" && planned != null) onPatch({ actual: planned });
    else setOpen((o) => !o);
  }

  const statusClass = {
    todo: "border-2 border-[var(--border)] text-transparent",
    done: "bg-[var(--success)] text-white",
    partial: "bg-[var(--warm)]/15 text-[var(--warm)] text-[11px] font-mono",
    failed: "bg-red-50 text-red-500",
  }[state];

  return (
    <div className="border-t border-[var(--border)] first:border-t-0">
      <div className="grid grid-cols-[1.75rem_1fr_1fr_3rem] items-center gap-x-2 py-1.5">
        <button onClick={() => setOpen((o) => !o)} className="font-mono text-xs text-[var(--text-muted)] h-11 text-left" aria-label="Set options">
          {set.setNumber ?? "·"}
        </button>
        <div className="flex items-center gap-1">
          <NumField
            value={set.value}
            placeholder="BW"
            onCommit={(v) => onPatch({ value: v, ...(v == null ? { measure: null } : {}) })}
          />
          {set.value != null && (
            <button
              onClick={() => onPatch({ measure: set.measure === "lbs" ? "kg" : "lbs" })}
              className="text-[11px] text-[var(--text-muted)] w-7 shrink-0"
              title="Toggle unit"
            >
              {set.measure ?? "kg"}
            </button>
          )}
        </div>
        <NumField value={planned} placeholder="max" onCommit={(v) => onPatch({ planned: v })} />
        <button
          onClick={tapStatus}
          aria-label={state === "todo" ? "Mark done" : "Adjust"}
          className={`h-11 w-11 justify-self-center rounded-full flex items-center justify-center transition-colors duration-200 ${statusClass}`}
        >
          {state === "done" ? "✓" : state === "failed" ? "✕" : state === "partial" ? `${n(actual)}/${n(planned)}` : "✓"}
        </button>
      </div>
      {set.notes && !open && <p className="text-[11px] text-[var(--text-muted)] italic -mt-1 pb-1.5 pl-9 truncate">{set.notes}</p>}

      {open && (
        <div className="bg-[var(--surface-alt)] rounded-[14px] p-3 mb-2 flex flex-col gap-3">
          <div className="flex items-center justify-between gap-2">
            <span className={labelClass}>Did</span>
            <div className="flex items-center gap-1.5">
              <StepBtn onClick={() => onPatch({ actual: Math.max(0, (actual ?? planned ?? 0) - 1) })}>−</StepBtn>
              <div className="w-20">
                <NumField value={actual} placeholder="—" onLight onCommit={(v) => onPatch({ actual: v })} />
              </div>
              <StepBtn onClick={() => onPatch({ actual: (actual ?? planned ?? 0) + 1 })}>+</StepBtn>
              <span className="text-xs text-[var(--text-muted)] w-8">{repsUnit}</span>
            </div>
          </div>
          <div className="flex gap-2">
            <button onClick={() => onPatch({ actual: 0 })} className="flex-1 min-h-10 rounded-[12px] border border-[var(--border)] bg-[var(--surface)] text-sm text-red-500">
              ✕ Couldn’t
            </button>
            <button onClick={() => onPatch({ actual: null })} className="flex-1 min-h-10 rounded-[12px] border border-[var(--border)] bg-[var(--surface)] text-sm text-[var(--text-muted)]">
              Not done yet
            </button>
          </div>
          <input
            defaultValue={set.notes ?? ""}
            placeholder="Notes (e.g. @8, 8-12)"
            onBlur={(e) => e.target.value !== (set.notes ?? "") && onPatch({ notes: e.target.value || null })}
            className={`${inputClass} bg-[var(--surface)]`}
          />
          <div className="flex items-center justify-between">
            <button onClick={onDelete} className="text-xs text-red-400 hover:text-red-600 py-2">
              Delete set
            </button>
            <button onClick={() => setOpen(false)} className="text-xs text-[var(--accent)] py-2 px-2">
              Close
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

/** Numeric input that keeps a local draft and commits on blur / Enter. */
function NumField({
  value,
  placeholder,
  onLight,
  onCommit,
}: {
  value: number | null;
  placeholder?: string;
  /** sitting on a surface-alt panel: use the white surface so it stays visible */
  onLight?: boolean;
  onCommit: (v: number | null) => void;
}) {
  const [draft, setDraft] = useState(value == null ? "" : n(value));
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    // the saved value changed (server response, stepper, mark-all-done): show it
    setSeen(value);
    setDraft(value == null ? "" : n(value));
  }

  function commit() {
    const t = draft.trim();
    const parsed = t === "" ? null : Number(t);
    if (parsed !== null && !Number.isFinite(parsed)) return setDraft(value == null ? "" : n(value));
    if (parsed !== value) onCommit(parsed);
  }

  return (
    <input
      value={draft}
      inputMode="decimal"
      placeholder={placeholder}
      onChange={(e) => setDraft(e.target.value.replace(",", "."))}
      onBlur={commit}
      onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
      onFocus={(e) => e.target.select()}
      className={`w-full min-w-0 h-11 px-2.5 rounded-[12px] border ${onLight ? "border-[var(--border)] bg-[var(--surface)] text-center" : "border-transparent bg-[var(--surface-alt)]"} text-[var(--text)] text-[15px] font-mono focus:outline-none focus:ring-2 focus:ring-[var(--accent)] focus:bg-[var(--surface)] placeholder:text-[var(--text-muted)]/50`}
    />
  );
}

function IconBtn({
  children,
  label,
  disabled,
  onClick,
}: {
  children: React.ReactNode;
  label: string;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="w-10 h-10 rounded-full text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-alt)] disabled:opacity-25 disabled:hover:bg-transparent transition-colors"
    >
      {children}
    </button>
  );
}

function StepBtn({ children, onClick }: { children: React.ReactNode; onClick: () => void }) {
  return (
    <button onClick={onClick} className="w-10 h-10 rounded-full bg-[var(--surface)] border border-[var(--border)] text-lg text-[var(--text)] leading-none">
      {children}
    </button>
  );
}

// ── Add exercise ─────────────────────────────────────────────────────────────

type DraftSet = { planned: number | null; value: number | null; measure: string | null; notes: string | null };

function AddExerciseFlow({
  exercises,
  exclude,
  workoutId,
  date,
  onAdd,
}: {
  exercises: ExerciseOption[];
  exclude: number[];
  workoutId: number;
  date: string;
  onAdd: (ex: ExerciseOption, sets: DraftSet[]) => void;
}) {
  const [picked, setPicked] = useState<ExerciseOption | null>(null);
  const [last, setLast] = useState<LastSet[] | null>(null);
  const [count, setCount] = useState("3");
  const [reps, setReps] = useState("");
  const [load, setLoad] = useState("");

  async function pick(ex: ExerciseOption) {
    setPicked(ex);
    setLast(null);
    const res = await fetch(`/api/admin/exercises/${ex.id}/last?before=${date}&excludeWorkoutId=${workoutId}`);
    const rows: LastSet[] = res.ok ? await res.json() : [];
    setLast(rows);
    const top = rows[0];
    if (top) {
      setCount(String(rows.length));
      setReps(top.planned != null ? n(top.planned) : top.actual != null ? n(top.actual) : "");
      setLoad(top.value != null ? n(top.value) : "");
    }
  }

  if (!picked) return <ExercisePicker exercises={exercises} exclude={exclude} onPick={pick} />;

  const custom = (): DraftSet[] =>
    Array.from({ length: Math.min(20, Math.max(1, Number(count) || 1)) }, () => ({
      planned: reps === "" ? null : Number(reps),
      value: load === "" ? null : Number(load),
      measure: load === "" ? null : "kg",
      notes: null,
    }));

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <p className="font-heading font-bold text-[15px] text-[var(--text)]">{picked.name}</p>
        <button onClick={() => setPicked(null)} className="text-xs text-[var(--accent)] py-2">
          Change
        </button>
      </div>

      {last === null ? (
        <div className="py-4 flex justify-center"><Spinner /></div>
      ) : last.length > 0 ? (
        <button
          onClick={() =>
            onAdd(
              picked,
              last.map((s) => ({ planned: s.planned ?? s.actual, value: s.value, measure: s.measure, notes: s.notes })),
            )
          }
          className="text-left rounded-[14px] border border-[var(--accent)] bg-[var(--accent)]/5 px-4 py-3"
        >
          <span className="block text-sm font-medium text-[var(--text)]">Same as last time</span>
          <span className="block text-xs font-mono text-[var(--text-muted)] mt-0.5">
            {formatDay(last[0].date)}: {last.map((s) => setLabel(s, picked.type)).join(" · ")}
          </span>
        </button>
      ) : (
        <p className="text-xs text-[var(--text-muted)]">No previous sessions for this exercise.</p>
      )}

      <div>
        <p className={`${labelClass} mb-2`}>{last?.length ? "Or set it up" : "Set it up"}</p>
        <div className="grid grid-cols-3 gap-2">
          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-[var(--text-muted)]">Sets</span>
            <input value={count} onChange={(e) => setCount(e.target.value)} inputMode="numeric" className={inputClass} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-[var(--text-muted)]">
              {picked.type === "seconds" ? "Seconds" : picked.type === "distance" ? "Meters" : "Reps"}
            </span>
            <input value={reps} onChange={(e) => setReps(e.target.value)} inputMode="decimal" placeholder="max" className={inputClass} />
          </label>
          <label className="flex flex-col gap-1">
            <span className="text-[11px] text-[var(--text-muted)]">Load (kg)</span>
            <input value={load} onChange={(e) => setLoad(e.target.value)} inputMode="decimal" placeholder="BW" className={inputClass} />
          </label>
        </div>
      </div>

      <button onClick={() => onAdd(picked, custom())} className={primaryBtn}>
        Add {Math.max(1, Number(count) || 1)} set{Number(count) === 1 ? "" : "s"}
      </button>
    </div>
  );
}
