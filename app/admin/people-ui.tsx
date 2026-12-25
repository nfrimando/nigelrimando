"use client";

import { useCallback, useEffect, useState } from "react";
import type { LabelWithUsage } from "@/app/api/admin/labels/route";
import type { PersonLabelSpan } from "@/app/api/admin/persons/[id]/labels/route";
import type { LabelQueue } from "@/app/api/admin/interactions/label-queue/route";
import {
  CATEGORY_LABEL,
  LABEL_CATEGORIES,
  SENTIMENTS,
  dayBefore,
  sentimentText,
  shortName,
  spanCovers,
  type LabelCategory,
} from "@/lib/people";
import { Sheet, Spinner, formatDay, inputClass, labelClass, primaryBtn, secondaryBtn, todayPH } from "./ui";

// ── Small pieces ────────────────────────────────────────────────────────────

export const chip = (on: boolean) =>
  `inline-flex items-center gap-1.5 min-h-9 px-3 rounded-full text-xs font-medium border transition-colors duration-200 ${
    on
      ? "bg-[var(--accent)] border-[var(--accent)] text-white"
      : "bg-[var(--surface)] border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]"
  }`;

export function LabelTags({ names, className = "" }: { names: string[]; className?: string }) {
  if (!names.length) return null;
  return <span className={`text-[11px] text-[var(--text-muted)] truncate ${className}`}>{names.join(" · ")}</span>;
}

export function Avatar({ name, imageUrl, size = 28 }: { name: string; imageUrl: string | null; size?: number }) {
  const style = { width: size, height: size };
  // eslint-disable-next-line @next/next/no-img-element
  if (imageUrl) return <img src={imageUrl} alt="" style={style} className="rounded-full object-cover shrink-0" />;
  return (
    <span style={style} className="rounded-full shrink-0 bg-[var(--surface-alt)] text-[var(--text-muted)] text-[11px] font-semibold flex items-center justify-center">
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}

const SENTIMENT_TONE: Record<number, string> = {
  [-2]: "bg-[var(--warm)] border-[var(--warm)] text-white",
  [-1]: "bg-[var(--warm)]/60 border-transparent text-white",
  0: "bg-[var(--text-muted)] border-[var(--text-muted)] text-white",
  1: "bg-[var(--success)]/70 border-transparent text-white",
  2: "bg-[var(--success)] border-[var(--success)] text-white",
};

/** −2…+2 segmented control; tapping the active value clears it. */
export function SentimentPicker({ value, onChange }: { value: number | null; onChange: (v: number | null) => void }) {
  return (
    <div className="grid grid-cols-5 gap-1" role="group" aria-label="Effect on my day">
      {SENTIMENTS.map((s) => (
        <button
          key={s}
          type="button"
          onClick={() => onChange(value === s ? null : s)}
          aria-pressed={value === s}
          className={`min-h-9 rounded-[10px] border font-mono text-xs transition-colors duration-200 ${
            value === s ? SENTIMENT_TONE[s] : "bg-[var(--surface)] border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]"
          }`}
        >
          {sentimentText(s)}
        </button>
      ))}
    </div>
  );
}

export function useLabels() {
  const [labels, setLabels] = useState<LabelWithUsage[]>([]);
  const reload = useCallback(async () => {
    const res = await fetch("/api/admin/labels");
    if (res.ok) setLabels(await res.json());
  }, []);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-mount; state is set after the await
    reload();
  }, [reload]);
  return { labels, reload };
}

function monthDay(date: string | null, fallback: string): string {
  return date ? formatDay(date, true).replace(/^\w+, /, "") : fallback;
}

// ── Person label sheet ──────────────────────────────────────────────────────

type SinceMode = "always" | "today" | "date";

export function PersonLabelSheet({
  person,
  onClose,
  onChanged,
}: {
  person: { id: number; name: string; nickname: string | null; imageUrl: string | null };
  onClose: () => void;
  onChanged?: () => void;
}) {
  const { labels } = useLabels();
  const [spans, setSpans] = useState<PersonLabelSpan[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState<number | null>(null);
  const [sinceMode, setSinceMode] = useState<SinceMode>("always");
  const [sinceDate, setSinceDate] = useState(todayPH());
  const [replaces, setReplaces] = useState<number[]>([]);
  const [ending, setEnding] = useState<{ id: number; date: string } | null>(null);
  const today = todayPH();

  const load = useCallback(async () => {
    const res = await fetch(`/api/admin/persons/${person.id}/labels`);
    if (res.ok) setSpans(await res.json());
  }, [person.id]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-mount; state is set after the await
    load();
  }, [load]);

  const current = (spans ?? []).filter((s) => spanCovers(s, today));
  const past = (spans ?? []).filter((s) => !spanCovers(s, today));
  const heldIds = new Set(current.map((s) => s.labelId));
  const available = labels.filter((l) => l.isActive && !heldIds.has(l.id));

  async function run(fn: () => Promise<Response>) {
    setBusy(true);
    setError("");
    try {
      const res = await fn();
      if (!res.ok) {
        setError((await res.json().catch(() => ({}))).error || "Couldn’t save.");
        return false;
      }
      await load();
      onChanged?.();
      return true;
    } finally {
      setBusy(false);
    }
  }

  function startAdd(labelId: number) {
    setAdding(labelId);
    // First label for someone: assume it was always true. Later ones: a change from today.
    setSinceMode((spans ?? []).length === 0 ? "always" : "today");
    setSinceDate(today);
    setReplaces([]);
  }

  async function confirmAdd() {
    if (adding == null) return;
    const since = sinceMode === "always" ? null : sinceMode === "today" ? today : sinceDate;
    const ok = await run(() =>
      fetch(`/api/admin/persons/${person.id}/labels`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ labelId: adding, since, endLabelIds: since ? replaces : [] }),
      }),
    );
    if (ok) setAdding(null);
  }

  async function endSpan() {
    if (!ending) return;
    const ok = await run(() =>
      fetch(`/api/admin/person-labels/${ending.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ until: ending.date }),
      }),
    );
    if (ok) setEnding(null);
  }

  async function removeSpan(id: number) {
    if (!confirm("Remove this label entirely? Use this only if it was a mistake.")) return;
    const ok = await run(() => fetch(`/api/admin/person-labels/${id}`, { method: "DELETE" }));
    if (ok) setEnding(null);
  }

  const addingLabel = labels.find((l) => l.id === adding);

  return (
    <Sheet title="Relationship" onClose={onClose}>
      <div className="flex flex-col gap-5">
        <div className="flex items-center gap-3">
          <Avatar name={shortName(person)} imageUrl={person.imageUrl} size={40} />
          <div className="min-w-0">
            <p className="font-medium text-[var(--text)] truncate">{shortName(person)}</p>
            {person.nickname && <p className="text-xs text-[var(--text-muted)] truncate">{person.name}</p>}
          </div>
          {busy && <Spinner />}
        </div>

        <section className="flex flex-col gap-2">
          <span className={labelClass}>Now</span>
          {spans === null ? (
            <p className="text-sm text-[var(--text-muted)]">Loading…</p>
          ) : current.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">No label yet.</p>
          ) : (
            <div className="flex flex-col gap-2">
              {current.map((s) => (
                <div key={s.id} className="rounded-[14px] border border-[var(--border)] px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm text-[var(--text)]">
                      {s.name}
                      <span className="text-xs text-[var(--text-muted)] ml-2">since {monthDay(s.since, "always")}</span>
                    </span>
                    {ending?.id !== s.id && (
                      <button type="button" onClick={() => setEnding({ id: s.id, date: today })} className="text-xs text-[var(--text-muted)] hover:text-[var(--text)]">
                        Ended…
                      </button>
                    )}
                  </div>
                  {ending?.id === s.id && (
                    <div className="flex flex-wrap items-center gap-2 mt-2">
                      <span className="text-xs text-[var(--text-muted)]">Last day</span>
                      <input type="date" value={ending.date} onChange={(e) => setEnding({ id: s.id, date: e.target.value })} className={`${inputClass} w-auto py-1.5`} />
                      <button type="button" onClick={endSpan} disabled={busy} className="text-xs font-medium text-[var(--accent)] hover:underline">
                        Save
                      </button>
                      <button type="button" onClick={() => removeSpan(s.id)} disabled={busy} className="text-xs text-[var(--warm)] hover:underline">
                        Remove (mistake)
                      </button>
                      <button type="button" onClick={() => setEnding(null)} className="text-xs text-[var(--text-muted)] hover:underline ml-auto">
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="flex flex-col gap-2">
          <span className={labelClass}>{current.length ? "Add or change to" : "Add a label"}</span>
          <div className="flex flex-wrap gap-1.5">
            {available.map((l) => (
              <button key={l.id} type="button" onClick={() => (adding === l.id ? setAdding(null) : startAdd(l.id))} className={chip(adding === l.id)}>
                {l.name}
              </button>
            ))}
          </div>
          {addingLabel && (
            <div className="flex flex-col gap-3 rounded-[14px] bg-[var(--surface-alt)] p-3">
              <div className="flex flex-col gap-1.5">
                <span className="text-xs text-[var(--text-muted)]">{addingLabel.name} since</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(["always", "today", "date"] as const).map((m) => (
                    <button key={m} type="button" onClick={() => setSinceMode(m)} className={chip(sinceMode === m)}>
                      {m === "always" ? "Always" : m === "today" ? "Today" : "Pick date"}
                    </button>
                  ))}
                  {sinceMode === "date" && (
                    <input type="date" value={sinceDate} onChange={(e) => setSinceDate(e.target.value)} className={`${inputClass} w-auto py-1.5`} />
                  )}
                </div>
              </div>
              {sinceMode !== "always" && current.length > 0 && (
                <div className="flex flex-col gap-1.5">
                  <span className="text-xs text-[var(--text-muted)]">
                    Replaces (ends on {monthDay(dayBefore(sinceMode === "today" ? today : sinceDate), "")})
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {current.map((s) => {
                      const on = replaces.includes(s.labelId);
                      return (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => setReplaces(on ? replaces.filter((x) => x !== s.labelId) : [...replaces, s.labelId])}
                          className={chip(on)}
                        >
                          {s.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
              <button type="button" onClick={confirmAdd} disabled={busy} className={primaryBtn}>
                {busy && <Spinner light />}
                {replaces.length ? "Save change" : "Add label"}
              </button>
            </div>
          )}
        </section>

        {past.length > 0 && (
          <section className="flex flex-col gap-1.5">
            <span className={labelClass}>History</span>
            {past.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-2 text-sm">
                <span className="text-[var(--text-muted)]">
                  <span className="text-[var(--text)]">{s.name}</span> · {monthDay(s.since, "always")} → {monthDay(s.until, "now")}
                </span>
                <button type="button" onClick={() => removeSpan(s.id)} className="text-xs text-[var(--text-muted)] hover:text-[var(--warm)]" aria-label={`Remove ${s.name}`}>
                  ✕
                </button>
              </div>
            ))}
          </section>
        )}

        {error && <p className="text-sm text-red-500">{error}</p>}
      </div>
    </Sheet>
  );
}

// ── One-time labelling queue ────────────────────────────────────────────────

export function LabelQueueSheet({ onClose, onChanged }: { onClose: () => void; onChanged?: () => void }) {
  const { labels } = useLabels();
  const [queue, setQueue] = useState<LabelQueue | null>(null);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number[]>([]);
  const [saving, setSaving] = useState(false);
  const [done, setDone] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/admin/interactions/label-queue")
      .then((r) => (r.ok ? r.json() : null))
      .then(setQueue);
  }, []);

  const person = queue?.people[index];
  const padelLabel = labels.find((l) => l.name === "Padel friend" && l.isActive);
  const active = labels.filter((l) => l.isActive);

  // Pre-select "Padel friend" for people who show up in padel sets.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset selection when the card changes
    setPicked(person?.inPadel && padelLabel ? [padelLabel.id] : []);
  }, [person, padelLabel]);

  async function saveNext() {
    if (!person) return;
    if (picked.length === 0) return setIndex((i) => i + 1);
    setSaving(true);
    setError("");
    try {
      for (const labelId of picked) {
        const res = await fetch(`/api/admin/persons/${person.id}/labels`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ labelId, since: null }),
        });
        if (!res.ok && res.status !== 409) {
          setError((await res.json().catch(() => ({}))).error || "Couldn’t save.");
          return;
        }
      }
      setDone((d) => d + 1);
      setIndex((i) => i + 1);
      onChanged?.();
    } finally {
      setSaving(false);
    }
  }

  const remaining = queue ? queue.people.length - index : 0;

  return (
    <Sheet title="Label people" onClose={onClose}>
      {!queue ? (
        <p className="text-sm text-[var(--text-muted)]">Loading…</p>
      ) : !person ? (
        <div className="flex flex-col gap-3 items-start">
          <p className="text-sm text-[var(--text)]">{done ? `Labelled ${done} ${done === 1 ? "person" : "people"}. ` : ""}Nobody left in the queue.</p>
          <button onClick={onClose} className={secondaryBtn}>
            Close
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          <p className="text-xs text-[var(--text-muted)]">
            {remaining} left · most-seen first · labels apply since always (change them later in the person’s sheet)
          </p>
          <div className="flex items-center gap-3">
            <Avatar name={shortName(person)} imageUrl={person.imageUrl} size={48} />
            <div className="min-w-0">
              <p className="font-heading font-bold text-lg text-[var(--text)] truncate">{shortName(person)}</p>
              <p className="text-xs text-[var(--text-muted)] truncate">
                {person.nickname ? `${person.name} · ` : ""}
                {person.interactions} interaction{person.interactions === 1 ? "" : "s"} · last {formatDay(person.lastInteraction)}
                {person.inPadel ? " · plays padel" : ""}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {active.map((l) => {
              const on = picked.includes(l.id);
              return (
                <button key={l.id} type="button" onClick={() => setPicked(on ? picked.filter((x) => x !== l.id) : [...picked, l.id])} className={chip(on)}>
                  {l.name}
                </button>
              );
            })}
          </div>
          {error && <p className="text-sm text-red-500">{error}</p>}
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <button onClick={saveNext} disabled={saving || picked.length === 0} className={primaryBtn}>
              {saving && <Spinner light />}
              Save & next
            </button>
            <button onClick={() => setIndex((i) => i + 1)} disabled={saving} className={secondaryBtn}>
              Skip
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

// ── Label vocabulary ────────────────────────────────────────────────────────

export function ManageLabelsSheet({ onClose, onChanged }: { onClose: () => void; onChanged?: () => void }) {
  const { labels, reload } = useLabels();
  const [name, setName] = useState("");
  const [category, setCategory] = useState<LabelCategory>("friends");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function call(url: string, method: string, body?: unknown) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch(url, {
        method,
        headers: body ? { "Content-Type": "application/json" } : undefined,
        body: body ? JSON.stringify(body) : undefined,
      });
      if (!res.ok) {
        setError((await res.json().catch(() => ({}))).error || "Couldn’t save.");
        return false;
      }
      await reload();
      onChanged?.();
      return true;
    } finally {
      setBusy(false);
    }
  }

  async function add(e: React.FormEvent) {
    e.preventDefault();
    if (await call("/api/admin/labels", "POST", { name, category })) setName("");
  }

  async function rename(id: number, current: string) {
    const next = prompt("Rename label", current)?.trim();
    if (next && next !== current) await call(`/api/admin/labels/${id}`, "PATCH", { name: next });
  }

  const sorted = [...labels].sort((a, b) => Number(b.isActive) - Number(a.isActive) || a.sortOrder - b.sortOrder);

  return (
    <Sheet title="Labels" onClose={onClose}>
      <div className="flex flex-col gap-5">
        <form onSubmit={add} className="flex flex-col gap-2">
          <span className={labelClass}>New label</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Running friend" className={inputClass} />
          <div className="flex flex-wrap gap-1.5">
            {LABEL_CATEGORIES.map((c) => (
              <button key={c} type="button" onClick={() => setCategory(c)} className={chip(category === c)}>
                {CATEGORY_LABEL[c]}
              </button>
            ))}
          </div>
          <button type="submit" disabled={busy || !name.trim()} className={primaryBtn}>
            Add label
          </button>
        </form>

        <div className="flex flex-col divide-y divide-[var(--border)]">
          {sorted.map((l) => (
            <div key={l.id} className={`py-2.5 flex items-center gap-2 ${l.isActive ? "" : "opacity-50"}`}>
              <div className="flex-1 min-w-0">
                <button type="button" onClick={() => rename(l.id, l.name)} className="text-sm text-[var(--text)] hover:underline text-left">
                  {l.name}
                </button>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {l.people} {l.people === 1 ? "person" : "people"}
                  {l.isActive ? "" : " · retired"}
                </p>
              </div>
              <select
                value={l.category}
                onChange={(e) => call(`/api/admin/labels/${l.id}`, "PATCH", { category: e.target.value })}
                className="h-9 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-2 text-xs text-[var(--text)]"
                aria-label={`Category for ${l.name}`}
              >
                {LABEL_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABEL[c]}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={() =>
                  l.people === 0 && l.isActive
                    ? confirm(`Delete "${l.name}"?`) && call(`/api/admin/labels/${l.id}`, "DELETE")
                    : call(`/api/admin/labels/${l.id}`, "PATCH", { isActive: !l.isActive })
                }
                className="text-xs text-[var(--text-muted)] hover:text-[var(--text)] w-14 text-right"
              >
                {l.people === 0 && l.isActive ? "Delete" : l.isActive ? "Retire" : "Restore"}
              </button>
            </div>
          ))}
        </div>
        {error && <p className="text-sm text-red-500">{error}</p>}
      </div>
    </Sheet>
  );
}
