"use client";

import { useEffect, useState } from "react";
import type { Habit } from "@/lib/schema";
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
  Switch,
  chip,
  ghostBtn,
  inputClass,
  labelClass,
  primaryBtn,
  useFeedback,
} from "./ui";

const HABIT_CATEGORIES = ["work", "health", "relationships", "hobbies", "lifestyle"];
const HABIT_VALUE_TYPES = ["binary", "scaled", "count"] as const;
const VALUE_HINT: Record<string, string> = {
  binary: "Done or not",
  scaled: "0 to 1 (e.g. 0.5 = halfway)",
  count: "A number (e.g. 3 glasses)",
};

type Form = { key: string; label: string; description: string; category: string; valueType: string; isActive: boolean; isPublic: boolean };

function HabitSheet({ habit, onClose, onSaved, onDeleted }: { habit?: Habit; onClose: () => void; onSaved: (h: Habit, isNew: boolean) => void; onDeleted: (id: number) => void }) {
  const { confirm } = useFeedback();
  const [form, setForm] = useState<Form>(
    habit
      ? {
          key: habit.key,
          label: habit.label,
          description: habit.description ?? "",
          category: habit.category,
          valueType: habit.valueType,
          isActive: habit.isActive,
          isPublic: habit.isPublic ?? false,
        }
      : { key: "", label: "", description: "", category: "health", valueType: "binary", isActive: true, isPublic: false },
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const set = <K extends keyof Form>(k: K, v: Form[K]) => setForm((f) => ({ ...f, [k]: v }));

  async function save() {
    setBusy(true);
    setError("");
    try {
      const body = habit
        ? { label: form.label, description: form.description, category: form.category, valueType: form.valueType, isActive: form.isActive, isPublic: form.isPublic }
        : { key: form.key, label: form.label, description: form.description, category: form.category, valueType: form.valueType, isActive: form.isActive };
      const res = await fetch(habit ? `/api/admin/habits/${habit.id}` : "/api/admin/habits", {
        method: habit ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return setError(json.error || "Couldn’t save.");
      onSaved(json as Habit, !habit);
      onClose();
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!habit) return;
    if (!(await confirm({ title: `Delete “${habit.label}”?`, body: "This can’t be undone. To stop tracking it but keep history, turn off Active instead.", confirmLabel: "Delete", destructive: true })))
      return;
    setBusy(true);
    const res = await fetch(`/api/admin/habits/${habit.id}`, { method: "DELETE" });
    setBusy(false);
    if (!res.ok) return setError((await res.json().catch(() => ({}))).error || "Couldn’t delete.");
    onDeleted(habit.id);
    onClose();
  }

  return (
    <Sheet
      title={habit ? "Edit habit" : "New habit"}
      onClose={onClose}
      footer={
        <>
          {habit && (
            <button type="button" onClick={remove} disabled={busy} className={`${ghostBtn} text-[var(--warm)]`}>
              Delete
            </button>
          )}
          <button type="button" onClick={save} disabled={busy || !form.label.trim() || (!habit && !form.key.trim())} className={`${primaryBtn} flex-1`}>
            {busy && <Spinner light />}
            {habit ? "Save" : "Add habit"}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Label">
            <input
              autoFocus={!habit}
              value={form.label}
              onChange={(e) => {
                const label = e.target.value;
                setForm((f) => ({
                  ...f,
                  label,
                  // Suggest a key from the label for new habits until the key is edited by hand.
                  key: habit || (f.key && f.key !== slug(f.label)) ? f.key : slug(label),
                }));
              }}
              placeholder="e.g. Exercise"
              className={inputClass}
            />
          </Field>
          <Field label="Key" hint={habit ? "Keys can’t change." : "Lowercase id used by the bot and API."}>
            <input value={form.key} disabled={!!habit} onChange={(e) => set("key", e.target.value)} placeholder="e.g. exercise" className={`${inputClass} font-mono`} />
          </Field>
        </div>
        <Field label="Description">
          <input value={form.description} onChange={(e) => set("description", e.target.value)} placeholder="Short description…" className={inputClass} />
        </Field>
        <Field label="Category">
          <div className="flex flex-wrap gap-1.5">
            {HABIT_CATEGORIES.map((c) => (
              <button key={c} type="button" onClick={() => set("category", c)} className={chip(form.category === c)}>
                {c}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Value" hint={VALUE_HINT[form.valueType]}>
          <Segmented value={form.valueType} onChange={(v) => set("valueType", v)} options={HABIT_VALUE_TYPES.map((v) => ({ value: v, label: v }))} />
        </Field>
        <div className="flex flex-col divide-y divide-[var(--border)] rounded-[16px] border border-[var(--border)]">
          <div className="flex items-center justify-between gap-3 px-4 py-3">
            <span className="text-sm">
              Active
              <span className="block text-xs text-[var(--text-muted)]">Shown when logging habits</span>
            </span>
            <Switch checked={form.isActive} onChange={(v) => set("isActive", v)} label="Active" />
          </div>
          {habit && (
            <div className="flex items-center justify-between gap-3 px-4 py-3">
              <span className="text-sm">
                Public
                <span className="block text-xs text-[var(--text-muted)]">Shown on /journal/habits</span>
              </span>
              <Switch checked={form.isPublic} onChange={(v) => set("isPublic", v)} label="Public" />
            </div>
          )}
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </Sheet>
  );
}

const slug = (s: string) =>
  s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "");

export default function HabitsSection() {
  const { toast } = useFeedback();
  const [habits, setHabits] = useState<Habit[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [search, setSearch] = useState("");
  const [sheet, setSheet] = useState<{ habit?: Habit } | null>(null);

  async function fetchHabits() {
    const res = await fetch("/api/admin/habits");
    if (res.ok) setHabits(await res.json());
    setLoaded(true);
  }
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-mount; state is set after the await
    fetchHabits();
  }, []);

  async function togglePublic(h: Habit) {
    const next = !h.isPublic;
    setHabits((prev) => prev.map((x) => (x.id === h.id ? { ...x, isPublic: next } : x)));
    const res = await fetch(`/api/admin/habits/${h.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ isPublic: next }),
    });
    if (!res.ok) {
      setHabits((prev) => prev.map((x) => (x.id === h.id ? { ...x, isPublic: !next } : x)));
      toast("Couldn’t change visibility", { tone: "error" });
    }
  }

  const q = search.trim().toLowerCase();
  const filtered = q ? habits.filter((h) => h.label.toLowerCase().includes(q) || h.key.toLowerCase().includes(q)) : habits;
  // Active first (public ones leading), then inactive. Value type is in each row's meta.
  const byPublicThenLabel = (a: Habit, b: Habit) => Number(!!b.isPublic) - Number(!!a.isPublic) || a.label.localeCompare(b.label);
  const groups = [
    { id: "active", title: "Active", hint: "Shown when logging", habits: filtered.filter((h) => h.isActive).sort(byPublicThenLabel) },
    { id: "inactive", title: "Inactive", hint: "Not logged anymore · history kept", habits: filtered.filter((h) => !h.isActive).sort(byPublicThenLabel) },
  ].filter((g) => g.habits.length);

  return (
    <div className="flex flex-col gap-3">
      <PageHeader
        title="Habits"
        subtitle={loaded ? `${habits.filter((h) => h.isActive).length} active · ${habits.length} total` : undefined}
        actions={
          <button onClick={() => setSheet({})} className={`${primaryBtn} hidden md:inline-flex`}>
            + Habit
          </button>
        }
      />
      <SearchField value={search} onChange={setSearch} placeholder="Search label or key…" />
      {!loaded ? (
        <Skeleton />
      ) : groups.length === 0 ? (
        <EmptyState title={q ? "No habits match." : "No habits yet."} />
      ) : (
        groups.map((g) => (
          <section key={g.id} className="flex flex-col gap-2 mt-2">
            <span className={`${labelClass} px-1 flex items-center gap-1.5`}>
              <span
                aria-hidden
                className={`inline-block w-2 h-2 rounded-full ${g.id === "active" ? "bg-[var(--success)]" : "bg-[var(--border)]"}`}
              />
              {g.title} · {g.habits.length}
              <span className="font-normal normal-case tracking-normal text-[var(--text-muted)]">· {g.hint}</span>
            </span>
            <List>
              {g.habits.map((h) => (
                <ListRow
                  key={h.id}
                  onClick={() => setSheet({ habit: h })}
                  title={
                    <span className={`flex items-center gap-2 ${h.isActive ? "" : "text-[var(--text-muted)]"}`}>
                      <span
                        aria-label={h.isActive ? "Active" : "Inactive"}
                        className={`shrink-0 w-2 h-2 rounded-full ${h.isActive ? "bg-[var(--success)]" : "border border-[var(--text-muted)]/50"}`}
                      />
                      {h.label}
                    </span>
                  }
                  meta={[h.valueType, h.category, h.key, h.description].filter(Boolean).join(" · ")}
                  after={
                    <span className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                      <span className="hidden sm:inline">Public</span>
                      <Switch checked={!!h.isPublic} onChange={() => togglePublic(h)} label={`Public: ${h.label}`} />
                    </span>
                  }
                />
              ))}
            </List>
          </section>
        ))
      )}
      <Fab onClick={() => setSheet({})} label="New habit" />
      {sheet && (
        <HabitSheet
          habit={sheet.habit}
          onClose={() => setSheet(null)}
          onSaved={(h, isNew) => {
            if (isNew) fetchHabits();
            else setHabits((prev) => prev.map((x) => (x.id === h.id ? h : x)));
            toast(isNew ? "Habit added" : "Saved");
          }}
          onDeleted={(id) => {
            setHabits((prev) => prev.filter((x) => x.id !== id));
            toast("Habit deleted");
          }}
        />
      )}
    </div>
  );
}
