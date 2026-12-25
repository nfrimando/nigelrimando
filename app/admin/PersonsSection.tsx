"use client";

import { useEffect, useMemo, useState } from "react";
import type { Person } from "@/lib/schema";
import type { PersonWithMeta } from "@/app/api/admin/persons/route";
import type { PersonLabelSpan } from "@/app/api/admin/persons/[id]/labels/route";
import { Avatar, BulkGroupSheet, LabelQueueSheet, ManageLabelsSheet, PersonLabelSheet, chip, useLabels } from "./people-ui";
import {
  Card,
  Combobox,
  EmptyState,
  Fab,
  Field,
  PageHeader,
  SearchField,
  Sheet,
  Skeleton,
  Spinner,
  formatDay,
  ghostBtn,
  inputClass,
  labelClass,
  primaryBtn,
  secondaryBtn,
  useFeedback,
} from "./ui";
import { descendantIds, groupPath, groupTree, labelsAt, todayPH } from "@/lib/people";

type Draft = { name: string; nickname: string; imageUrl: string };
const draftOf = (p: Person): Draft => ({ name: p.name, nickname: p.nickname ?? "", imageUrl: p.imageUrl ?? "" });

/** Name / nickname / photo fields, shared by "New person" and the Person sheet. */
function DetailsFields({ draft, onChange, onSubmit }: { draft: Draft; onChange: (d: Draft) => void; onSubmit: () => void }) {
  const enter = (e: React.KeyboardEvent) => e.key === "Enter" && onSubmit();
  return (
    <div className="flex flex-col gap-3">
      <Field label="Name">
        <input value={draft.name} onChange={(e) => onChange({ ...draft, name: e.target.value })} onKeyDown={enter} placeholder="Full name" className={inputClass} />
      </Field>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Field label="Nickname">
          <input value={draft.nickname} onChange={(e) => onChange({ ...draft, nickname: e.target.value })} onKeyDown={enter} placeholder="Optional" className={inputClass} />
        </Field>
        <Field label="Photo URL">
          <input type="url" value={draft.imageUrl} onChange={(e) => onChange({ ...draft, imageUrl: e.target.value })} onKeyDown={enter} placeholder="https://…" className={inputClass} />
        </Field>
      </div>
    </div>
  );
}

export default function PersonsSection() {
  const [persons, setPersons] = useState<PersonWithMeta[]>([]);
  const { labels, reload: reloadLabels } = useLabels();
  const [loaded, setLoaded] = useState(false);
  const [labelFilter, setLabelFilter] = useState<number | "none" | null>(null);
  const [search, setSearch] = useState("");
  // People grouped while a filter is on stay visible (instead of vanishing from "No group") until the filter changes.
  const [keep, setKeep] = useState<Set<number>>(new Set());
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [flash, setFlash] = useState("");
  const { confirm, toast } = useFeedback();

  const [openId, setOpenId] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const [showBulk, setShowBulk] = useState(false);
  const [showManage, setShowManage] = useState(false);
  const [showQueue, setShowQueue] = useState(false);

  // Refetches in place: the list never unmounts, so the scroll position stays put.
  async function fetchPersons() {
    try {
      const res = await fetch("/api/admin/persons?with=meta");
      if (res.ok) setPersons(await res.json());
    } finally {
      setLoaded(true);
    }
  }
  useEffect(() => {
    fetchPersons();
  }, []);

  function showError(message: string) {
    toast(message, { tone: "error" });
  }

  function changeFilter(next: number | "none" | null) {
    setLabelFilter(next);
    setKeep(new Set());
  }

  /** A person's groups changed in their sheet: patch just that row. */
  function applySpans(personId: number, spans: PersonLabelSpan[]) {
    const tags = labelsAt(spans, todayPH()).map((s) => ({ labelId: s.labelId, name: s.name, category: s.category }));
    setPersons((prev) => prev.map((p) => (p.id === personId ? { ...p, labels: tags } : p)));
    setKeep((k) => new Set(k).add(personId));
  }

  /** Bulk add/remove, optimistic: rows update now, revert if the save fails. */
  async function applyBulk(labelId: number, action: "add" | "remove", groups: typeof labels) {
    const ids = [...selected];
    const before = persons;
    const g = groups.find((x) => x.id === labelId);
    const tag = { labelId, name: groupPath(groups, labelId), category: g?.category ?? "other" };
    setPersons((prev) =>
      prev.map((p) => {
        if (!selected.has(p.id)) return p;
        const has = p.labels.some((l) => l.labelId === labelId);
        if (action === "add") return has ? p : { ...p, labels: [...p.labels, tag] };
        return { ...p, labels: p.labels.filter((l) => l.labelId !== labelId) };
      }),
    );
    setKeep((k) => new Set([...k, ...ids]));
    setFlash(`${action === "add" ? "Added to" : "Removed from"} ${tag.name} · ${ids.length} ${ids.length === 1 ? "person" : "people"}`);
    const res = await fetch("/api/admin/person-labels/bulk", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ labelId, personIds: ids, action }),
    });
    if (!res.ok) {
      setPersons(before);
      setFlash("");
      showError((await res.json().catch(() => ({}))).error ?? "Couldn’t save. Changes reverted.");
      return;
    }
    reloadLabels(); // people counts in the group manager
  }

  /** Optimistic details save; reverts on error. */
  async function saveDetails(id: number, draft: Draft): Promise<boolean> {
    const before = persons.find((p) => p.id === id);
    if (!before) return false;
    const next = { name: draft.name.trim(), nickname: draft.nickname.trim() || null, imageUrl: draft.imageUrl.trim() || null };
    setPersons((prev) => prev.map((p) => (p.id === id ? { ...p, ...next } : p)));
    const res = await fetch(`/api/admin/persons/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: next.name, nickname: next.nickname ?? "", imageUrl: next.imageUrl ?? "" }),
    });
    if (!res.ok) {
      setPersons((prev) => prev.map((p) => (p.id === id ? before : p)));
      showError((await res.json().catch(() => ({}))).error ?? "Couldn’t save. Changes reverted.");
      return false;
    }
    return true;
  }

  function dropLocal(id: number) {
    setPersons((prev) => prev.filter((x) => x.id !== id));
    setSelected((s) => {
      const n = new Set(s);
      n.delete(id);
      return n;
    });
  }

  /** Returns an error message for the sheet to show, or null when deleted. */
  async function deletePerson(p: PersonWithMeta): Promise<string | null> {
    if (!(await confirm({ title: `Delete ${p.name}?`, confirmLabel: "Delete", destructive: true }))) return null;
    const res = await fetch(`/api/admin/persons/${p.id}`, { method: "DELETE" });
    if (!res.ok) return (await res.json().catch(() => ({}))).error ?? "Couldn’t delete.";
    setOpenId(null);
    dropLocal(p.id);
    toast(`${p.name} deleted`);
    return null;
  }

  /** Move everything from a duplicate onto `into`, delete the duplicate, then show `into`. */
  async function mergePerson(from: PersonWithMeta, into: PersonWithMeta): Promise<string | null> {
    const res = await fetch(`/api/admin/persons/${from.id}/merge`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ intoId: into.id }),
    });
    if (!res.ok) return (await res.json().catch(() => ({}))).error ?? "Couldn’t merge.";
    dropLocal(from.id);
    setOpenId(into.id);
    toast(`Merged into ${into.name}`);
    fetchPersons(); // counts and groups of `into` changed; refetch in place
    reloadLabels();
    return null;
  }

  function toggleSelect(id: number) {
    setSelected((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  }

  const q = search.trim().toLowerCase();
  const filterSubtree = typeof labelFilter === "number" ? descendantIds(labels, labelFilter) : new Set<number>();
  const filtered = persons.filter((p) => {
    const kept = keep.has(p.id);
    if (!kept && labelFilter === "none" && (p.labels.length > 0 || p.interactions === 0)) return false;
    if (!kept && typeof labelFilter === "number" && !p.labels.some((l) => l.labelId === labelFilter || filterSubtree.has(l.labelId)))
      return false;
    if (!q) return true;
    return p.name.toLowerCase().includes(q) || (p.nickname ?? "").toLowerCase().includes(q);
  });

  // People per group, rolled up: someone in "Accenture › Data team" also counts under "Accenture".
  const labelCounts = useMemo(() => {
    const byId = new Map(labels.map((l) => [l.id, l]));
    const m = new Map<number, number>();
    for (const p of persons) {
      const ids = new Set<number>();
      for (const l of p.labels) for (let g = byId.get(l.labelId); g; g = g.parentId != null ? byId.get(g.parentId) : undefined) ids.add(g.id);
      for (const id of ids) m.set(id, (m.get(id) ?? 0) + 1);
    }
    return m;
  }, [persons, labels]);
  const unlabelled = persons.filter((p) => p.labels.length === 0 && p.interactions > 0).length;
  const allVisibleSelected = filtered.length > 0 && filtered.every((p) => selected.has(p.id));
  const heldBySelected = new Set(persons.filter((p) => selected.has(p.id)).flatMap((p) => p.labels.map((l) => l.labelId)));
  const open = persons.find((p) => p.id === openId) ?? null;

  const afterManage = () => {
    fetchPersons();
    reloadLabels();
  };

  return (
    <section>
      <PageHeader
        title="People"
        subtitle={
          <>
            {persons.length} people
            {unlabelled > 0 && <span> · {unlabelled} without a group</span>}
          </>
        }
        actions={
          <>
            <button onClick={() => setShowManage(true)} className={secondaryBtn}>
              Groups
            </button>
            <button onClick={() => setAdding(true)} className={`${primaryBtn} hidden md:inline-flex`}>
              + Person
            </button>
          </>
        }
      />

      <SearchField value={search} onChange={setSearch} placeholder="Search by name or nickname…" className="mb-3" />

      <div className="flex gap-1.5 overflow-x-auto scrollbar-none mb-3 -mx-4 px-4 sm:mx-0 sm:px-0">
        <button onClick={() => changeFilter(null)} aria-pressed={labelFilter === null} className={`${chip(labelFilter === null)} shrink-0`}>
          All
        </button>
        <button onClick={() => changeFilter(labelFilter === "none" ? null : "none")} aria-pressed={labelFilter === "none"} className={`${chip(labelFilter === "none")} shrink-0`}>
          No group <span className="opacity-60 font-mono">{unlabelled}</span>
        </button>
        {groupTree(labels)
          .filter((l) => labelCounts.get(l.id))
          .map((l) => (
            <button key={l.id} onClick={() => changeFilter(labelFilter === l.id ? null : l.id)} aria-pressed={labelFilter === l.id} className={`${chip(labelFilter === l.id)} shrink-0`}>
              {l.depth ? "› " : ""}
              {l.name} <span className="opacity-60 font-mono">{labelCounts.get(l.id)}</span>
            </button>
          ))}
      </div>
      {labelFilter === "none" && unlabelled > 0 && (
        <button onClick={() => setShowQueue(true)} className="text-xs font-medium text-[var(--accent)] hover:underline mb-3 min-h-8">
          Group them one by one (most-seen first) →
        </button>
      )}

      {!loaded ? (
        <Skeleton rows={8} />
      ) : filtered.length === 0 ? (
        <Card>
          <EmptyState title={q ? "No matches." : "Nobody here."} />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <div className="flex items-center gap-3 px-4 h-11 border-b border-[var(--border)] bg-[var(--surface-alt)]/50">
            <input
              type="checkbox"
              aria-label="Select all shown"
              checked={allVisibleSelected}
              onChange={() =>
                setSelected((s) => {
                  const n = new Set(s);
                  for (const p of filtered) {
                    if (allVisibleSelected) n.delete(p.id);
                    else n.add(p.id);
                  }
                  return n;
                })
              }
              className="w-[18px] h-[18px] accent-[var(--accent)] shrink-0"
            />
            <span className={labelClass}>
              {filtered.length} {filtered.length === 1 ? "person" : "people"}
            </span>
            <span className={`${labelClass} ml-auto hidden md:block w-56`}>Groups</span>
            <span className={`${labelClass} hidden sm:block w-24 text-right`}>Interactions</span>
            <span className="w-4" aria-hidden />
          </div>
          <ul className="divide-y divide-[var(--border)]">
            {filtered.map((p) => {
              const isSel = selected.has(p.id);
              const groups = p.labels.map((l) => l.name).join(" · ");
              return (
                <li
                  key={p.id}
                  className={`flex items-center gap-3 px-4 min-h-[60px] transition-colors duration-200 ${
                    isSel ? "bg-[var(--accent)]/[0.06]" : "hover:bg-[var(--surface-alt)]/50"
                  }`}
                >
                  <label className="flex items-center self-stretch cursor-pointer -ml-2 pl-2 pr-1">
                    <input
                      type="checkbox"
                      aria-label={`Select ${p.name}`}
                      checked={isSel}
                      onChange={() => toggleSelect(p.id)}
                      className="w-[18px] h-[18px] accent-[var(--accent)]"
                    />
                  </label>
                  <button type="button" onClick={() => setOpenId(p.id)} className="flex flex-1 min-w-0 items-center gap-3 py-2.5 text-left">
                    <Avatar name={p.nickname || p.name} imageUrl={p.imageUrl} size={36} />
                    <span className="flex-1 min-w-0">
                      <span className="block text-sm font-medium text-[var(--text)] truncate">
                        {p.name}
                        {p.nickname && p.nickname !== p.name && <span className="font-normal text-[var(--text-muted)]"> · {p.nickname}</span>}
                      </span>
                      {/* Groups sit under the name on small screens, in their own column on wide ones. */}
                      <span className="block md:hidden text-xs truncate mt-0.5">
                        {groups ? (
                          <span className="text-[var(--text-muted)]">{groups}</span>
                        ) : p.interactions > 0 ? (
                          <span className="text-[var(--warm)]">No group</span>
                        ) : null}
                      </span>
                    </span>
                    <span className="hidden md:block w-56 text-xs truncate">
                      {groups ? <span className="text-[var(--text)]">{groups}</span> : <span className="text-[var(--text-muted)]">—</span>}
                    </span>
                    <span className="hidden sm:block w-24 text-right">
                      <span className="block font-mono text-xs text-[var(--text)] tabular-nums">{p.interactions || "—"}</span>
                      {p.lastInteraction && <span className="block text-[10px] text-[var(--text-muted)]">{formatDay(p.lastInteraction)}</span>}
                    </span>
                    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden className="shrink-0 text-[var(--text-muted)]/60">
                      <path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {selected.size === 0 && <Fab onClick={() => setAdding(true)} label="Add person" />}

      {selected.size > 0 && (
        <>
          <div className="h-20" aria-hidden />
          <div className="fixed inset-x-0 z-30 px-4 bottom-[calc(72px+env(safe-area-inset-bottom))] md:bottom-0 md:left-60 md:pb-6 pointer-events-none">
            <div className="pointer-events-auto mx-auto max-w-lg flex items-center gap-2 rounded-[20px] border border-[var(--border)] bg-[var(--surface)] shadow-lg px-4 py-2.5 admin-sheet-up">
              <div className="flex-1 min-w-0">
                <p className="text-sm font-medium text-[var(--text)]">{selected.size} selected</p>
                {flash && <p className="text-[11px] text-[var(--success)] truncate">✓ {flash}</p>}
              </div>
              <button
                onClick={() => {
                  setSelected(new Set());
                  setFlash("");
                }}
                className="text-xs text-[var(--text-muted)] hover:text-[var(--text)] min-h-9 px-2"
              >
                Clear
              </button>
              <button onClick={() => setShowBulk(true)} className={primaryBtn}>
                Group…
              </button>
            </div>
          </div>
        </>
      )}

      {open && (
        <PersonSheet
          key={open.id}
          person={open}
          onClose={() => setOpenId(null)}
          onSave={(d) => saveDetails(open.id, d)}
          people={persons}
          onDelete={() => deletePerson(open)}
          onMerge={(into) => mergePerson(open, into)}
          onSpans={(spans) => applySpans(open.id, spans)}
        />
      )}
      {adding && (
        <AddPersonSheet
          onClose={() => setAdding(false)}
          onAdded={(p) => {
            setPersons((prev) =>
              [...prev, { ...p, labels: [], interactions: 0, lastInteraction: null, recent: 0 }].sort((a, b) => a.name.localeCompare(b.name)),
            );
            setAdding(false);
            setOpenId(p.id); // straight into groups
          }}
        />
      )}
      {showBulk && (
        <BulkGroupSheet
          count={selected.size}
          groups={labels}
          heldByAny={heldBySelected}
          onApply={applyBulk}
          onGroupCreated={reloadLabels}
          onClose={() => setShowBulk(false)}
        />
      )}
      {showManage && <ManageLabelsSheet onClose={() => setShowManage(false)} onChanged={afterManage} />}
      {showQueue && (
        <LabelQueueSheet
          onClose={() => {
            setShowQueue(false);
            afterManage();
          }}
        />
      )}
    </section>
  );
}

/** One sheet per person: details (saved explicitly), groups (saved on tap), delete. */
function PersonSheet({
  person,
  people,
  onClose,
  onSave,
  onDelete,
  onMerge,
  onSpans,
}: {
  person: PersonWithMeta;
  people: PersonWithMeta[];
  onClose: () => void;
  onSave: (d: Draft) => Promise<boolean>;
  onDelete: () => Promise<string | null>;
  onMerge: (into: PersonWithMeta) => Promise<string | null>;
  onSpans: (spans: PersonLabelSpan[]) => void;
}) {
  const [footerError, setFooterError] = useState("");
  const [merging, setMerging] = useState(false);
  const [mergeBusy, setMergeBusy] = useState(false);
  const { confirm } = useFeedback();
  const [draft, setDraft] = useState<Draft>(draftOf(person));
  const [saved, setSaved] = useState<Draft>(draftOf(person));
  const [saving, setSaving] = useState(false);
  const dirty = draft.name !== saved.name || draft.nickname !== saved.nickname || draft.imageUrl !== saved.imageUrl;

  async function save() {
    if (!dirty || !draft.name.trim()) return;
    setSaving(true);
    const ok = await onSave(draft);
    setSaving(false);
    if (ok) setSaved(draft);
    else setFooterError("Couldn’t save the details. Check the name and try again.");
  }

  const details = (
    <section className="flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <Avatar name={draft.nickname || draft.name || "?"} imageUrl={draft.imageUrl || null} size={48} />
        <p className="min-w-0 text-xs text-[var(--text-muted)]">
          {person.interactions > 0 && person.lastInteraction ? (
            <>
              <span className="font-mono text-[var(--text)]">{person.interactions}</span> interactions · last{" "}
              {formatDay(person.lastInteraction, true)}
            </>
          ) : (
            "No interactions yet"
          )}
        </p>
      </div>
      <DetailsFields draft={draft} onChange={setDraft} onSubmit={save} />
      {/* Fixed-height slot so nothing below moves when the Save button appears. */}
      <div className="flex items-center gap-2 h-10">
        {dirty ? (
          <>
            <button type="button" onClick={save} disabled={saving || !draft.name.trim()} className={primaryBtn}>
              {saving && <Spinner light />}
              Save details
            </button>
            <button type="button" onClick={() => setDraft(saved)} className={ghostBtn}>
              Discard
            </button>
          </>
        ) : (
          <span className="text-xs text-[var(--text-muted)]">Details up to date</span>
        )}
      </div>
    </section>
  );

  // Likely duplicates (same first word of the name) are suggested before typing; search covers everyone.
  const first = person.name.trim().split(/\s+/)[0]?.toLowerCase() ?? "";
  const others = people.filter((p) => p.id !== person.id).sort((a, b) => b.interactions - a.interactions);
  const likely = others.filter((p) => first && p.name.toLowerCase().startsWith(first));

  async function merge(into: PersonWithMeta) {
    const what = [
      person.interactions ? `${person.interactions} interaction${person.interactions === 1 ? "" : "s"}` : "",
      person.labels.length ? "groups" : "",
      "padel sets and trips",
    ]
      .filter(Boolean)
      .join(", ");
    const ok = await confirm({
      title: `Merge into ${into.name}?`,
      body: `“${person.name}” (#${person.id}) folds into “${into.name}” (#${into.id}). Its ${what} move to ${into.name}, then #${person.id} is deleted. This can’t be undone.`,
      confirmLabel: "Merge",
      destructive: true,
    });
    if (!ok) return;
    setMergeBusy(true);
    setFooterError("");
    const err = await onMerge(into);
    setMergeBusy(false);
    if (err) setFooterError(err);
  }

  const footer = (
    <div className="pt-4 border-t border-[var(--border)] flex flex-col gap-3">
      <div className="flex items-center gap-3">
        <span className="font-mono text-[11px] text-[var(--text-muted)] mr-auto">#{person.id}</span>
        <button
          type="button"
          onClick={() => {
            setMerging((m) => !m);
            setFooterError("");
          }}
          className="text-xs text-[var(--text-muted)] hover:text-[var(--text)] hover:underline min-h-9"
        >
          {merging ? "Cancel merge" : "Duplicate? Merge into…"}
        </button>
        <button
          type="button"
          onClick={async () => {
            setFooterError("");
            const err = await onDelete();
            if (err) setFooterError(err);
          }}
          className="text-xs text-[var(--warm)] hover:underline min-h-9"
        >
          Delete
        </button>
      </div>
      {merging && (
        <div className="flex flex-col gap-2 rounded-[14px] bg-[var(--surface-alt)] p-3">
          <p className="text-xs text-[var(--text-muted)]">
            Keep the other person and fold this one into them. Interactions, groups, padel sets and trips move over; this
            entry is deleted.
          </p>
          <Combobox
            items={others}
            suggestions={likely}
            itemKey={(c) => c.id}
            itemText={(c) => `${c.name} ${c.nickname ?? ""} ${c.id}`}
            renderItem={(c) => (
              <span className={`flex items-center gap-2.5 px-2 py-2 ${mergeBusy ? "opacity-50" : ""}`}>
                <Avatar name={c.nickname || c.name} imageUrl={c.imageUrl} size={28} />
                <span className="flex-1 min-w-0">
                  <span className="block text-sm text-[var(--text)] truncate">
                    {c.name}
                    {c.nickname && c.nickname !== c.name && <span className="text-[var(--text-muted)]"> · {c.nickname}</span>}
                  </span>
                  <span className="block text-[11px] text-[var(--text-muted)] truncate">
                    #{c.id} · {c.interactions} interactions{c.labels.length ? ` · ${c.labels.map((l) => l.name).join(", ")}` : ""}
                  </span>
                </span>
                {mergeBusy && <Spinner />}
              </span>
            )}
            onPick={(c) => !mergeBusy && merge(c)}
            placeholder="Search the person to keep…"
            emptyText="No matches."
            inline
            sticky={false}
            autoFocus
          />
        </div>
      )}
      {footerError && <p className="text-sm text-red-500">{footerError}</p>}
    </div>
  );

  return (
    <PersonLabelSheet
      title="Person"
      person={person}
      details={details}
      footer={footer}
      onChanged={onSpans}
      onClose={() => {
        if (!dirty) return onClose();
        confirm({ title: "Discard unsaved changes?", body: "Name, nickname or photo edits will be lost.", confirmLabel: "Discard", destructive: true }).then(
          (ok) => ok && onClose(),
        );
      }}
    />
  );
}

function AddPersonSheet({ onClose, onAdded }: { onClose: () => void; onAdded: (p: Person) => void }) {
  const [draft, setDraft] = useState<Draft>({ name: "", nickname: "", imageUrl: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function add() {
    if (!draft.name.trim()) return setError("Name is required.");
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/admin/persons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: draft.name.trim(), nickname: draft.nickname.trim(), imageUrl: draft.imageUrl.trim() }),
      });
      if (!res.ok) return setError((await res.json().catch(() => ({}))).error ?? "Couldn’t add.");
      onAdded(await res.json());
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      title="New person"
      onClose={onClose}
      footer={
        <button type="button" onClick={add} disabled={busy || !draft.name.trim()} className={`${primaryBtn} w-full`}>
          {busy && <Spinner light />}
          Add and choose groups
        </button>
      }
    >
      <div className="flex flex-col gap-4">
        <DetailsFields draft={draft} onChange={setDraft} onSubmit={add} />
        {error && <p className="text-sm text-red-500">{error}</p>}
      </div>
    </Sheet>
  );
}
