"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { LabelWithUsage } from "@/app/api/admin/labels/route";
import type { PersonLabelSpan } from "@/app/api/admin/persons/[id]/labels/route";
import type { LabelQueue } from "@/app/api/admin/interactions/label-queue/route";
import {
  CATEGORY_LABEL,
  LABEL_CATEGORIES,
  SENTIMENTS,
  descendantIds,
  groupPath,
  groupTree,
  sentimentText,
  shortName,
  spanCovers,
  type LabelCategory,
} from "@/lib/people";
import { Sheet, Spinner, chip, formatDay, inputClass, labelClass, primaryBtn, secondaryBtn, todayPH, useFeedback } from "./ui";

// ── Small pieces ────────────────────────────────────────────────────────────

/** Re-exported so older imports from people-ui keep working; the one definition lives in ui.tsx. */
export { chip };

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

// ── Group picker (shared by the person sheet and the queue) ────────────────

async function send(url: string, method: string, body?: unknown): Promise<{ ok: true; data: unknown } | { ok: false; error: string }> {
  const res = await fetch(url, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return res.ok ? { ok: true, data } : { ok: false, error: (data as { error?: string }).error || "Couldn’t save." };
}

const catHeading = "text-[10px] font-semibold uppercase tracking-wider text-[var(--text-muted)]";

/**
 * Active groups as chips under category headings, subgroups after their parent ("› Data team").
 * Ends with "+ New group", which creates a group inline and hands it to `onCreated`.
 */
export function GroupPicker({
  groups,
  selected,
  hidden,
  onPick,
  onCreated,
  disabled,
  allowCreate = true,
}: {
  allowCreate?: boolean;
  groups: LabelWithUsage[];
  selected?: number[];
  hidden?: Set<number>;
  onPick: (id: number) => void;
  onCreated: (group: LabelWithUsage) => void;
  disabled?: boolean;
}) {
  const [creating, setCreating] = useState(false);
  const [filter, setFilter] = useState("");
  const active = groups.filter((g) => g.isActive);
  const all = groupTree(active).filter((g) => !hidden?.has(g.id));
  const words = filter.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const tree = useMemo(
    () => (words.length ? all.filter((g) => words.every((w) => groupPath(active, g.id).toLowerCase().includes(w))) : all),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- recomputed from the filter text and groups
    [filter, groups, hidden],
  );

  return (
    <div className="flex flex-col gap-3">
      {all.length > 10 && (
        <div className="sticky top-0 z-10 -mx-1 px-1 py-1 bg-[var(--surface)]">
        <input
          type="search"
          value={filter}
          onChange={(e) => setFilter(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && tree[0] && !disabled) {
              e.preventDefault();
              onPick(tree[0].id);
              setFilter("");
            } else if (e.key === "Escape" && filter) {
              e.stopPropagation();
              setFilter("");
            }
          }}
          placeholder="Filter groups… (Enter picks the first)"
          aria-label="Filter groups"
          className={inputClass}
        />
        </div>
      )}
      {words.length > 0 && tree.length === 0 && <p className="text-xs text-[var(--text-muted)]">No group matches “{filter.trim()}”.</p>}
      {LABEL_CATEGORIES.map((cat) => {
        const items = tree.filter((g) => g.category === cat);
        if (!items.length) return null;
        return (
          <div key={cat} className="flex flex-col gap-1.5">
            <span className={catHeading}>{CATEGORY_LABEL[cat]}</span>
            <div className="flex flex-wrap gap-1.5">
              {items.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => onPick(g.id)}
                  className={chip(!!selected?.includes(g.id))}
                  title={groupPath(active, g.id)}
                >
                  {g.depth > 0 && <span className="opacity-60">{groupPath(active, g.parentId!)} ›</span>}
                  {g.name}
                </button>
              ))}
            </div>
          </div>
        );
      })}
      {!allowCreate ? null : creating ? (
        <NewGroupForm
          groups={active}
          onCancel={() => setCreating(false)}
          onCreated={(g) => {
            setCreating(false);
            onCreated(g);
          }}
        />
      ) : (
        <button type="button" onClick={() => setCreating(true)} className={`${chip(false)} self-start border-dashed`}>
          + New group
        </button>
      )}
    </div>
  );
}

function NewGroupForm({
  groups,
  onCancel,
  onCreated,
  initialParent = null,
}: {
  groups: LabelWithUsage[];
  onCancel: () => void;
  onCreated: (g: LabelWithUsage) => void;
  initialParent?: number | null;
}) {
  const [name, setName] = useState("");
  const [parentId, setParentId] = useState<number | null>(initialParent);
  const [category, setCategory] = useState<LabelCategory>("school");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    const r = await send("/api/admin/labels", "POST", { name, category, parentId });
    setBusy(false);
    if (!r.ok) return setError(r.error);
    onCreated({ ...(r.data as LabelWithUsage), people: 0, children: 0 });
  }

  return (
    <form onSubmit={create} className="flex flex-col gap-2.5 rounded-[14px] bg-[var(--surface-alt)] p-3">
      <input
        autoFocus
        value={name}
        onChange={(e) => setName(e.target.value)}
        placeholder={parentId ? "e.g. Data team" : "e.g. College, Accenture, Running club"}
        className={inputClass}
      />
      <label className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
        Inside
        <select
          value={parentId ?? ""}
          onChange={(e) => setParentId(e.target.value ? Number(e.target.value) : null)}
          className="h-9 flex-1 min-w-0 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-2 text-xs text-[var(--text)]"
        >
          <option value="">— nothing (top-level group) —</option>
          {groupTree(groups).map((g) => (
            <option key={g.id} value={g.id}>
              {groupPath(groups, g.id)}
            </option>
          ))}
        </select>
      </label>
      {parentId == null && (
        <div className="flex flex-wrap gap-1.5">
          {LABEL_CATEGORIES.map((c) => (
            <button key={c} type="button" onClick={() => setCategory(c)} className={chip(category === c)}>
              {CATEGORY_LABEL[c]}
            </button>
          ))}
        </div>
      )}
      {error && <p className="text-xs text-red-500">{error}</p>}
      <div className="flex items-center gap-2">
        <button type="submit" disabled={busy || !name.trim()} className={`${primaryBtn} flex-1`}>
          {busy && <Spinner light />}
          Create group
        </button>
        <button type="button" onClick={onCancel} className={secondaryBtn}>
          Cancel
        </button>
      </div>
    </form>
  );
}

// ── Person groups sheet ─────────────────────────────────────────────────────

export function PersonLabelSheet({
  person,
  onClose,
  onChanged,
  title = "Groups",
  details,
  footer,
}: {
  person: { id: number; name: string; nickname: string | null; imageUrl: string | null };
  onClose: () => void;
  /** Sheet title; the Persons tab uses "Person". */
  title?: string;
  /** Replaces the avatar + name header (e.g. an edit-details form). */
  details?: React.ReactNode;
  /** Rendered at the bottom (e.g. delete). */
  footer?: React.ReactNode;
  /** Called with the person's spans after every change (optimistically, then confirmed). */
  onChanged?: (spans: PersonLabelSpan[]) => void;
}) {
  const { labels, reload: reloadLabels } = useLabels();
  const { confirm } = useFeedback();
  const [spans, setSpans] = useState<PersonLabelSpan[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [dated, setDated] = useState(false); // add "from a date" instead of "always"
  const [sinceDate, setSinceDate] = useState(todayPH());
  const [menu, setMenu] = useState<{ id: number; date: string } | null>(null);
  const [managing, setManaging] = useState(false);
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
  const held = new Set(current.map((s) => s.labelId));

  /** Show `next` right away, save in the background, roll back if the server refuses. */
  async function optimistic(next: PersonLabelSpan[], url: string, method: string, body?: unknown) {
    const prev = spans ?? [];
    setSpans(next);
    onChanged?.(next);
    setError("");
    setBusy(true);
    try {
      const r = await send(url, method, body);
      if (!r.ok) {
        setSpans(prev);
        onChanged?.(prev);
        setError(r.error);
        return false;
      }
      // POST returns the person's real spans (with ids); swap the temp rows for them.
      if (Array.isArray(r.data)) {
        setSpans(r.data as PersonLabelSpan[]);
        onChanged?.(r.data as PersonLabelSpan[]);
      }
      return true;
    } finally {
      setBusy(false);
    }
  }

  function add(labelId: number, groups = labels) {
    const g = groups.find((x) => x.id === labelId);
    const temp: PersonLabelSpan = {
      id: -Date.now(),
      labelId,
      name: groupPath(groups, labelId),
      category: g?.category ?? "other",
      since: dated ? sinceDate : null,
      until: null,
    };
    return optimistic([...(spans ?? []), temp], `/api/admin/persons/${person.id}/labels`, "POST", {
      labelId,
      since: dated ? sinceDate : null,
    });
  }

  function leave() {
    if (!menu || menu.id < 0) return;
    const { id, date } = menu;
    setMenu(null);
    optimistic(
      (spans ?? []).map((s) => (s.id === id ? { ...s, until: date } : s)),
      `/api/admin/person-labels/${id}`,
      "PATCH",
      { until: date },
    );
  }

  async function remove(id: number) {
    if (id < 0) return; // still saving
    const ok = await confirm({
      title: "Remove this group?",
      body: "It is removed from them entirely, past interactions included. Use this only if it was a mistake; otherwise use “Left on…”.",
      confirmLabel: "Remove",
      destructive: true,
    });
    if (!ok) return;
    setMenu(null);
    optimistic(
      (spans ?? []).filter((s) => s.id !== id),
      `/api/admin/person-labels/${id}`,
      "DELETE",
    );
  }

  return (
    <Sheet title={title} onClose={onClose}>
      <div className="flex flex-col gap-5">
        {details ?? (
          <div className="flex items-center gap-3">
            <Avatar name={shortName(person)} imageUrl={person.imageUrl} size={40} />
            <div className="min-w-0">
              <p className="font-medium text-[var(--text)] truncate">{shortName(person)}</p>
              {person.nickname && <p className="text-xs text-[var(--text-muted)] truncate">{person.name}</p>}
            </div>
            {busy && <Spinner />}
          </div>
        )}

        <section className="flex flex-col gap-2">
          <span className={labelClass}>Known from</span>
          {spans === null ? (
            <p className="text-sm text-[var(--text-muted)]">Loading…</p>
          ) : current.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">No group yet. Tap one below.</p>
          ) : (
            <div className="flex flex-col gap-1.5">
              {current.map((s) => (
                <div key={s.id} className="rounded-[14px] border border-[var(--border)] px-3 py-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm text-[var(--text)] min-w-0 truncate">
                      {s.name}
                      {s.since && <span className="text-xs text-[var(--text-muted)] ml-2">since {monthDay(s.since, "")}</span>}
                    </span>
                    <button
                      type="button"
                      onClick={() => setMenu(menu?.id === s.id ? null : { id: s.id, date: today })}
                      className="min-w-9 min-h-9 -my-1.5 -mr-2 text-[var(--text-muted)] hover:text-[var(--text)]"
                      aria-label={`Options for ${s.name}`}
                    >
                      ⋯
                    </button>
                  </div>
                  {menu?.id === s.id && (
                    <div className="flex flex-wrap items-center gap-2 mt-2 pt-2 border-t border-[var(--border)]">
                      <span className="text-xs text-[var(--text-muted)]">Left on</span>
                      <input
                        type="date"
                        value={menu.date}
                        onChange={(e) => setMenu({ id: s.id, date: e.target.value })}
                        className={`${inputClass} w-auto py-1.5`}
                      />
                      <button type="button" onClick={leave} disabled={busy} className="text-xs font-medium text-[var(--accent)] hover:underline">
                        Save
                      </button>
                      <button type="button" onClick={() => remove(s.id)} disabled={busy} className="text-xs text-[var(--warm)] hover:underline ml-auto">
                        Remove (mistake)
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className={labelClass}>Add</span>
            <span className="flex items-center gap-1.5 text-xs text-[var(--text-muted)]">
              {dated ? (
                <>
                  from
                  <input type="date" value={sinceDate} onChange={(e) => setSinceDate(e.target.value)} className={`${inputClass} w-auto py-1`} />
                  <button type="button" onClick={() => setDated(false)} className="hover:text-[var(--text)]" aria-label="Back to always">
                    ✕
                  </button>
                </>
              ) : (
                <button type="button" onClick={() => setDated(true)} className="hover:text-[var(--text)] hover:underline">
                  always · from a date…
                </button>
              )}
            </span>
          </div>
          <GroupPicker
            groups={labels}
            hidden={held}
            disabled={busy}
            onPick={add}
            onCreated={async (g) => {
              add(g.id, [...labels, g]);
              reloadLabels();
            }}
          />
          <button type="button" onClick={() => setManaging(true)} className="self-start text-xs text-[var(--text-muted)] hover:text-[var(--text)] hover:underline">
            Rename, nest or remove groups…
          </button>
        </section>

        {past.length > 0 && (
          <section className="flex flex-col gap-1.5">
            <span className={labelClass}>Before</span>
            {past.map((s) => (
              <div key={s.id} className="flex items-center justify-between gap-2 text-sm">
                <span className="text-[var(--text-muted)] min-w-0 truncate">
                  <span className="text-[var(--text)]">{s.name}</span> · {monthDay(s.since, "always")} → {monthDay(s.until, "now")}
                </span>
                <button type="button" onClick={() => remove(s.id)} className="text-xs text-[var(--text-muted)] hover:text-[var(--warm)]" aria-label={`Remove ${s.name}`}>
                  ✕
                </button>
              </div>
            ))}
          </section>
        )}

        {error && <p className="text-sm text-red-500">{error}</p>}
        {footer}
      </div>
      {managing && (
        <ManageLabelsSheet
          onClose={() => setManaging(false)}
          onChanged={async () => {
            reloadLabels();
            const res = await fetch(`/api/admin/persons/${person.id}/labels`);
            if (res.ok) {
              const next: PersonLabelSpan[] = await res.json();
              setSpans(next);
              onChanged?.(next);
            }
          }}
        />
      )}
    </Sheet>
  );
}

// ── One-time grouping queue ─────────────────────────────────────────────────

export function LabelQueueSheet({ onClose, onChanged }: { onClose: () => void; onChanged?: () => void }) {
  const { labels, reload } = useLabels();
  const [queue, setQueue] = useState<LabelQueue | null>(null);
  const [index, setIndex] = useState(0);
  const [picked, setPicked] = useState<number[]>([]);
  const [saving, setSaving] = useState(0); // saves in flight
  const [done, setDone] = useState(0);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/admin/interactions/label-queue")
      .then((r) => (r.ok ? r.json() : null))
      .then(setQueue);
  }, []);

  const person = queue?.people[index];
  const padel = labels.find((l) => l.isActive && l.parentId == null && /^padel\b/i.test(l.name));

  // Pre-select the Padel group for people who show up in padel sets.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- reset selection when the card changes
    setPicked(person?.inPadel && padel ? [padel.id] : []);
  }, [person, padel]);

  const toggle = (id: number) => setPicked((p) => (p.includes(id) ? p.filter((x) => x !== id) : [...p, id]));

  // Optimistic: move to the next person immediately and save in the background.
  function saveNext() {
    if (!person) return;
    const ids = picked;
    setIndex((i) => i + 1);
    if (ids.length === 0) return;
    setSaving((n) => n + 1);
    setError("");
    Promise.all(ids.map((labelId) => send(`/api/admin/persons/${person.id}/labels`, "POST", { labelId, since: null })))
      .then((results) => {
        const failed = results.find((r) => !r.ok && !/already/i.test(r.error));
        if (failed && !failed.ok) setError(`${shortName(person)} wasn’t saved: ${failed.error}`);
        else setDone((d) => d + 1);
        onChanged?.();
      })
      .finally(() => setSaving((n) => n - 1));
  }

  const remaining = queue ? queue.people.length - index : 0;

  return (
    <Sheet title="Group people" onClose={onClose}>
      {!queue ? (
        <p className="text-sm text-[var(--text-muted)]">Loading…</p>
      ) : !person ? (
        <div className="flex flex-col gap-3 items-start">
          <p className="text-sm text-[var(--text)]">{done ? `Grouped ${done} ${done === 1 ? "person" : "people"}. ` : ""}Nobody left in the queue.</p>
          <button onClick={onClose} className={secondaryBtn}>
            Close
          </button>
        </div>
      ) : (
        <div className="flex flex-col gap-5">
          <p className="text-xs text-[var(--text-muted)]">
            {remaining} left · most-seen first · where do you know them from? (pick any; applies since always)
            {saving > 0 && <span className="ml-1 inline-flex align-middle"><Spinner /></span>}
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
          <GroupPicker
            groups={labels}
            selected={picked}
            onPick={toggle}
            onCreated={async (g) => {
              await reload();
              setPicked((p) => [...p, g.id]);
            }}
          />
          {error && <p className="text-sm text-red-500">{error}</p>}
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <button onClick={saveNext} disabled={picked.length === 0} className={primaryBtn}>
              Save & next
            </button>
            <button onClick={() => setIndex((i) => i + 1)} className={secondaryBtn}>
              Skip
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

// ── Manage groups (vocabulary) ──────────────────────────────────────────────

export function ManageLabelsSheet({ onClose, onChanged }: { onClose: () => void; onChanged?: () => void }) {
  const { labels, reload } = useLabels();
  const { confirm } = useFeedback();
  const [adding, setAdding] = useState<{ parentId: number | null } | null>(null);
  const [editing, setEditing] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function call(url: string, method: string, body?: unknown) {
    setBusy(true);
    setError("");
    try {
      const r = await send(url, method, body);
      if (!r.ok) return setError(r.error), false;
      await reload();
      onChanged?.();
      return true;
    } finally {
      setBusy(false);
    }
  }

  const tree = groupTree(labels);

  return (
    <Sheet title="Groups" onClose={onClose}>
      <div className="flex flex-col gap-5">
        <p className="text-xs text-[var(--text-muted)]">
          Groups are where you know someone from: High school, College, a company (with teams inside), Padel. Nest a group
          to roll it up, e.g. Accenture › Data team.
        </p>
        {adding?.parentId === null ? (
          <NewGroupForm
            groups={labels.filter((l) => l.isActive)}
            onCancel={() => setAdding(null)}
            onCreated={async () => {
              setAdding(null);
              await reload();
              onChanged?.();
            }}
          />
        ) : (
          <button type="button" onClick={() => setAdding({ parentId: null })} className={`${secondaryBtn} self-start`}>
            + Group
          </button>
        )}

        {LABEL_CATEGORIES.map((cat) => {
          const items = tree.filter((g) => g.category === cat);
          if (!items.length) return null;
          return (
            <section key={cat} className="flex flex-col gap-1">
              <span className={catHeading}>{CATEGORY_LABEL[cat]}</span>
              <div className="flex flex-col divide-y divide-[var(--border)]">
                {items.map((g) => (
                  <div key={g.id} style={{ paddingLeft: g.depth * 16 }} className="py-2">
                    {editing === g.id ? (
                      <EditGroupRow
                        group={g}
                        groups={labels}
                        busy={busy}
                        onSave={async (patch) => (await call(`/api/admin/labels/${g.id}`, "PATCH", patch)) && setEditing(null)}
                        onDelete={async () =>
                          (await confirm({ title: `Delete “${g.name}”?`, confirmLabel: "Delete", destructive: true })) &&
                          (await call(`/api/admin/labels/${g.id}`, "DELETE")) &&
                          setEditing(null)
                        }
                        onToggleActive={() => call(`/api/admin/labels/${g.id}`, "PATCH", { isActive: !g.isActive })}
                        onCancel={() => setEditing(null)}
                      />
                    ) : (
                      <div className={`flex items-center gap-2 ${g.isActive ? "" : "opacity-50"}`}>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm text-[var(--text)] truncate">
                            {g.depth > 0 && <span className="text-[var(--text-muted)]">› </span>}
                            {g.name}
                          </p>
                          <p className="text-[11px] text-[var(--text-muted)]">
                            {g.people} {g.people === 1 ? "person" : "people"}
                            {g.isActive ? "" : " · retired"}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setAdding({ parentId: g.id })}
                          className="text-xs text-[var(--text-muted)] hover:text-[var(--text)] min-h-9 px-1"
                        >
                          + Subgroup
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditing(g.id)}
                          className="text-xs font-medium text-[var(--accent)] hover:underline min-h-9 px-1"
                        >
                          Edit
                        </button>
                      </div>
                    )}
                    {adding?.parentId === g.id && (
                      <div className="mt-2">
                        <NewGroupForm
                          groups={labels.filter((l) => l.isActive)}
                          initialParent={g.id}
                          onCancel={() => setAdding(null)}
                          onCreated={async () => {
                            setAdding(null);
                            await reload();
                            onChanged?.();
                          }}
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </section>
          );
        })}
        {error && <p className="text-sm text-red-500">{error}</p>}
      </div>
    </Sheet>
  );
}

function EditGroupRow({
  group,
  groups,
  busy,
  onSave,
  onDelete,
  onToggleActive,
  onCancel,
}: {
  group: LabelWithUsage;
  groups: LabelWithUsage[];
  busy: boolean;
  onSave: (patch: { name: string; parentId: number | null; category?: LabelCategory }) => void;
  onDelete: () => void;
  onToggleActive: () => void;
  onCancel: () => void;
}) {
  const [name, setName] = useState(group.name);
  const [parentId, setParentId] = useState<number | null>(group.parentId);
  const [category, setCategory] = useState<LabelCategory>(group.category);
  const blocked = descendantIds(groups, group.id);
  const parents = groupTree(groups).filter((g) => g.id !== group.id && !blocked.has(g.id));
  const deleteBlock = group.children > 0 ? "has subgroups" : group.people > 0 ? "in use, retire instead" : "";

  return (
    <div className="flex flex-col gap-2.5 rounded-[14px] bg-[var(--surface-alt)] p-3">
      <input value={name} onChange={(e) => setName(e.target.value)} className={inputClass} aria-label="Group name" />
      <label className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
        Inside
        <select
          value={parentId ?? ""}
          onChange={(e) => setParentId(e.target.value ? Number(e.target.value) : null)}
          className="h-9 flex-1 min-w-0 rounded-[10px] border border-[var(--border)] bg-[var(--surface)] px-2 text-xs text-[var(--text)]"
        >
          <option value="">— nothing (top-level group) —</option>
          {parents.map((g) => (
            <option key={g.id} value={g.id}>
              {groupPath(groups, g.id)}
            </option>
          ))}
        </select>
      </label>
      {parentId == null && (
        <div className="flex flex-wrap gap-1.5">
          {LABEL_CATEGORIES.map((c) => (
            <button key={c} type="button" onClick={() => setCategory(c)} className={chip(category === c)}>
              {CATEGORY_LABEL[c]}
            </button>
          ))}
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy || !name.trim()}
          onClick={() => onSave({ name, parentId, ...(parentId == null ? { category } : {}) })}
          className={primaryBtn}
        >
          {busy && <Spinner light />}
          Save
        </button>
        <button type="button" onClick={onCancel} className={secondaryBtn}>
          Cancel
        </button>
        <span className="ml-auto flex items-center gap-3">
          <button type="button" onClick={onToggleActive} disabled={busy} className="text-xs text-[var(--text-muted)] hover:text-[var(--text)]">
            {group.isActive ? "Retire" : "Restore"}
          </button>
          <button
            type="button"
            onClick={onDelete}
            disabled={busy || !!deleteBlock}
            title={deleteBlock ? `Can’t delete: ${deleteBlock}` : undefined}
            className="text-xs text-[var(--warm)] hover:underline disabled:opacity-40 disabled:no-underline"
          >
            Delete{deleteBlock ? ` (${deleteBlock})` : ""}
          </button>
        </span>
      </div>
    </div>
  );
}

// ── Bulk: put many selected people in one group ─────────────────────────────

export function BulkGroupSheet({
  count,
  groups,
  heldByAny,
  onApply,
  onGroupCreated,
  onClose,
}: {
  count: number;
  groups: LabelWithUsage[];
  /** Groups at least one selected person is in (the only ones "Remove" can act on). */
  heldByAny: Set<number>;
  onApply: (labelId: number, action: "add" | "remove", groups: LabelWithUsage[]) => void;
  onGroupCreated: () => void;
  onClose: () => void;
}) {
  const [action, setAction] = useState<"add" | "remove">("add");
  const { confirm } = useFeedback();
  const notHeld = new Set(groups.filter((g) => !heldByAny.has(g.id)).map((g) => g.id));

  return (
    <Sheet title={`${count} ${count === 1 ? "person" : "people"} selected`} onClose={onClose}>
      <div className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-1 rounded-[14px] bg-[var(--surface-alt)] p-1">
          {(["add", "remove"] as const).map((a) => (
            <button
              key={a}
              type="button"
              onClick={() => setAction(a)}
              className={`min-h-9 rounded-[10px] text-xs font-medium transition-colors duration-200 ${
                action === a ? "bg-[var(--surface)] text-[var(--text)] shadow-sm" : "text-[var(--text-muted)]"
              }`}
            >
              {a === "add" ? "Add to group" : "Remove from group"}
            </button>
          ))}
        </div>
        <p className="text-xs text-[var(--text-muted)]">
          {action === "add"
            ? "Tap a group: everyone selected joins it (since always). People already in it are skipped."
            : "Tap a group to take everyone selected out of it (deletes it as a mistake; use a person’s sheet for “Left on…”)."}
        </p>
        {action === "remove" && heldByAny.size === 0 ? (
          <p className="text-sm text-[var(--text-muted)]">Nobody selected is in a group yet.</p>
        ) : (
          <GroupPicker
            groups={groups}
            hidden={action === "remove" ? notHeld : undefined}
            allowCreate={action === "add"}
            onPick={async (id) => {
              if (
                action === "remove" &&
                !(await confirm({
                  title: `Remove ${count} ${count === 1 ? "person" : "people"} from “${groupPath(groups, id)}”?`,
                  confirmLabel: "Remove",
                  destructive: true,
                }))
              )
                return;
              onApply(id, action, groups);
              onClose();
            }}
            onCreated={(g) => {
              onApply(g.id, "add", [...groups, g]);
              onGroupCreated();
              onClose();
            }}
          />
        )}
      </div>
    </Sheet>
  );
}
