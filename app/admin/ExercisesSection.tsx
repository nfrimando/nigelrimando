"use client";

import { useEffect, useState } from "react";
import { EXERCISE_TYPES, MUSCLE_GROUPS, type Exercise } from "@/lib/schema";
import {
  EmptyState,
  Fab,
  Field,
  List,
  ListRow,
  PageHeader,
  SearchField,
  Segmented,
  Sheet,
  Skeleton,
  Spinner,
  chip,
  formatDay,
  ghostBtn,
  inputClass,
  primaryBtn,
  useFeedback,
} from "./ui";

type ExerciseRow = Exercise & { setCount?: number; lastUsed?: string | null };
type Form = { name: string; type: string; primaryTarget: string; secondaryTarget: string };
type Sort = "name" | "recent" | "used";

function ExerciseSheet({ exercise, onClose, onSaved, onDeleted }: { exercise?: ExerciseRow; onClose: () => void; onSaved: (e: Exercise, isNew: boolean) => void; onDeleted: (id: number) => void }) {
  const { confirm } = useFeedback();
  const [form, setForm] = useState<Form>(
    exercise
      ? { name: exercise.name, type: exercise.type, primaryTarget: exercise.primaryTarget, secondaryTarget: exercise.secondaryTarget ?? "" }
      : { name: "", type: "reps", primaryTarget: "", secondaryTarget: "" },
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = (k: keyof Form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function save() {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(exercise ? `/api/admin/exercises/${exercise.id}` : "/api/admin/exercises", {
        method: exercise ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return setError(json.error || "Couldn’t save.");
      onSaved(json as Exercise, !exercise);
      onClose();
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!exercise) return;
    const used = exercise.setCount ? ` It has ${exercise.setCount} logged sets.` : "";
    if (!(await confirm({ title: `Delete ${exercise.name}?`, body: `This can’t be undone.${used}`, confirmLabel: "Delete", destructive: true }))) return;
    setBusy(true);
    const res = await fetch(`/api/admin/exercises/${exercise.id}`, { method: "DELETE" });
    setBusy(false);
    if (!res.ok) return setError((await res.json().catch(() => ({}))).error || "Couldn’t delete (it may be used by sets).");
    onDeleted(exercise.id);
    onClose();
  }

  return (
    <Sheet
      title={exercise ? "Edit exercise" : "New exercise"}
      onClose={onClose}
      footer={
        <>
          {exercise && (
            <button type="button" onClick={remove} disabled={busy} className={`${ghostBtn} text-[var(--warm)]`}>
              Delete
            </button>
          )}
          <button type="button" onClick={save} disabled={busy || !form.name.trim() || !form.primaryTarget} className={`${primaryBtn} flex-1`}>
            {busy && <Spinner light />}
            {exercise ? "Save" : "Add exercise"}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {exercise && (exercise.setCount || exercise.lastUsed) && (
          <p className="text-xs text-[var(--text-muted)]">
            <span className="font-mono text-[var(--text)]">{exercise.setCount ?? 0}</span> sets logged
            {exercise.lastUsed ? ` · last ${formatDay(exercise.lastUsed, true)}` : ""}
          </p>
        )}
        <Field label="Name">
          <input autoFocus={!exercise} value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Squat" className={inputClass} />
        </Field>
        <Field label="Counted in" hint={form.type === "distance" ? "Meters" : form.type === "seconds" ? "Seconds held" : "Repetitions"}>
          <Segmented value={form.type} onChange={(v) => set("type", v)} options={EXERCISE_TYPES.map((t) => ({ value: t, label: t }))} />
        </Field>
        <Field label="Primary muscle">
          <div className="flex flex-wrap gap-1.5">
            {MUSCLE_GROUPS.map((m) => (
              <button key={m} type="button" onClick={() => set("primaryTarget", m)} className={chip(form.primaryTarget === m)}>
                {m}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Secondary muscle">
          <div className="flex flex-wrap gap-1.5">
            {MUSCLE_GROUPS.filter((m) => m !== form.primaryTarget).map((m) => (
              <button key={m} type="button" onClick={() => set("secondaryTarget", form.secondaryTarget === m ? "" : m)} className={chip(form.secondaryTarget === m)}>
                {m}
              </button>
            ))}
          </div>
        </Field>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </Sheet>
  );
}

export default function ExercisesSection() {
  const { toast } = useFeedback();
  const [exercises, setExercises] = useState<ExerciseRow[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [search, setSearch] = useState("");
  const [muscle, setMuscle] = useState("");
  const [sort, setSort] = useState<Sort>("recent");
  const [sheet, setSheet] = useState<{ exercise?: ExerciseRow } | null>(null);

  async function fetchExercises() {
    const res = await fetch("/api/admin/exercises");
    if (res.ok) setExercises(await res.json());
    setLoaded(true);
  }
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-mount; state is set after the await
    fetchExercises();
  }, []);

  const q = search.trim().toLowerCase();
  const filtered = exercises
    .filter((e) => (!q || e.name.toLowerCase().includes(q)) && (!muscle || e.primaryTarget === muscle || e.secondaryTarget === muscle))
    .sort((a, b) =>
      sort === "name"
        ? a.name.localeCompare(b.name)
        : sort === "used"
          ? (b.setCount ?? 0) - (a.setCount ?? 0) || a.name.localeCompare(b.name)
          : (b.lastUsed ?? "").localeCompare(a.lastUsed ?? "") || a.name.localeCompare(b.name),
    );
  const muscles = MUSCLE_GROUPS.filter((m) => exercises.some((e) => e.primaryTarget === m));

  return (
    <div className="flex flex-col gap-3">
      <PageHeader
        title="Exercises"
        subtitle={loaded ? `${exercises.length} exercises` : undefined}
        actions={
          <button onClick={() => setSheet({})} className={`${primaryBtn} hidden md:inline-flex`}>
            + Exercise
          </button>
        }
      />
      <div className="flex flex-col sm:flex-row gap-2">
        <SearchField value={search} onChange={setSearch} placeholder="Search exercises…" className="flex-1" />
        <Segmented
          value={sort}
          onChange={setSort}
          className="sm:w-72"
          options={[
            { value: "recent", label: "Recent" },
            { value: "used", label: "Most sets" },
            { value: "name", label: "A–Z" },
          ]}
        />
      </div>
      <div className="flex gap-1.5 overflow-x-auto scrollbar-none -mx-4 px-4 sm:mx-0 sm:px-0">
        <button onClick={() => setMuscle("")} className={`${chip(muscle === "")} shrink-0`}>
          All
        </button>
        {muscles.map((m) => (
          <button key={m} onClick={() => setMuscle(muscle === m ? "" : m)} className={`${chip(muscle === m)} shrink-0`}>
            {m}
          </button>
        ))}
      </div>
      {!loaded ? (
        <Skeleton />
      ) : filtered.length === 0 ? (
        <EmptyState title="No exercises match." />
      ) : (
        <List>
          {filtered.map((ex) => (
            <ListRow
              key={ex.id}
              onClick={() => setSheet({ exercise: ex })}
              title={ex.name}
              meta={[ex.secondaryTarget ? `${ex.primaryTarget} + ${ex.secondaryTarget}` : ex.primaryTarget, ex.type !== "reps" ? ex.type : null].filter(Boolean).join(" · ")}
              trailing={
                <span className="flex flex-col items-end">
                  <span className="font-mono text-xs tabular-nums text-[var(--text)]">{ex.setCount ?? 0} sets</span>
                  <span className="text-[10px] text-[var(--text-muted)]">{ex.lastUsed ? formatDay(ex.lastUsed) : "never"}</span>
                </span>
              }
            />
          ))}
        </List>
      )}
      <Fab onClick={() => setSheet({})} label="New exercise" />
      {sheet && (
        <ExerciseSheet
          exercise={sheet.exercise}
          onClose={() => setSheet(null)}
          onSaved={(e, isNew) => {
            if (isNew) fetchExercises();
            else setExercises((prev) => prev.map((x) => (x.id === e.id ? { ...x, ...e } : x)));
            toast(isNew ? "Exercise added" : "Saved");
          }}
          onDeleted={(id) => {
            setExercises((prev) => prev.filter((x) => x.id !== id));
            toast("Exercise deleted");
          }}
        />
      )}
    </div>
  );
}
