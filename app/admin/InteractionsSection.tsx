"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { InteractionRow } from "@/app/api/admin/interactions/route";
import type { PersonWithMeta } from "@/app/api/admin/persons/route";
import type { LabelQueue } from "@/app/api/admin/interactions/label-queue/route";
import { personLabel, sentimentText, shortName } from "@/lib/people";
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
  iconBtn,
  inputClass,
  labelClass,
  primaryBtn,
  relativeDay,
  secondaryBtn,
  todayPH,
  useFeedback,
} from "./ui";
import { Avatar, LabelQueueSheet, LabelTags, PersonLabelSheet, SentimentPicker, chip } from "./people-ui";

const WINDOW_DAYS = 30;

function addDays(dateStr: string, n: number): string {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(y, m - 1, d + n);
  return [dt.getFullYear(), String(dt.getMonth() + 1).padStart(2, "0"), String(dt.getDate()).padStart(2, "0")].join("-");
}

// Sentiment → name colour. 2 green, 1 light green, -1 light red, -2 red.
function sentimentClasses(s: number | null): string {
  if (s == null || s === 0) return "text-[var(--text)]";
  if (s >= 2) return "text-[var(--success)] font-semibold";
  if (s === 1) return "text-[var(--success)] opacity-70";
  if (s === -1) return "text-[var(--warm)] opacity-70";
  return "text-[var(--warm)] font-semibold";
}

type PersonRef = { id: number; name: string; nickname: string | null; imageUrl: string | null };

/** Search over all people (↑/↓/Enter); shows current groups so the right person is obvious. */
function PersonSearch({
  people,
  exclude,
  onPick,
  autoFocus,
  onCreate,
}: {
  people: PersonWithMeta[];
  exclude: Set<number>;
  onPick: (p: PersonWithMeta) => void;
  autoFocus?: boolean;
  /** Offers "+ Add “query” as a new person" under the results; gets the typed text. */
  onCreate?: (name: string) => void;
}) {
  const [query, setQuery] = useState("");
  // Bumped after "Add new" so the Combobox remounts with an empty box.
  const [resetKey, setResetKey] = useState(0);
  const items = useMemo(
    () =>
      people
        .filter((p) => !exclude.has(p.id))
        .sort((a, b) => b.recent - a.recent || b.interactions - a.interactions),
    [people, exclude],
  );
  const search = (
    <Combobox
      items={items}
      itemKey={(p) => p.id}
      itemText={(p) => `${p.name} ${p.nickname ?? ""}`}
      renderItem={(p) => (
        <span className="flex items-center gap-2.5 px-2.5 py-2">
          <Avatar name={shortName(p)} imageUrl={p.imageUrl} size={28} />
          <span className="min-w-0 flex flex-col">
            <span className="text-sm text-[var(--text)] truncate">{personLabel(p)}</span>
            <LabelTags names={p.labels.map((l) => l.name)} />
          </span>
        </span>
      )}
      onPick={onPick}
      placeholder="Search people…"
      emptyText={onCreate ? "No one matches. Add them below." : "No one matches."}
      inline
      autoFocus={autoFocus}
      onQueryChange={setQuery}
      key={resetKey}
    />
  );
  if (!onCreate) return search;
  const q = query.trim();
  return (
    <div className="flex flex-col gap-2">
      {search}
      {q && (
        <button
          type="button"
          onClick={() => {
            onCreate(q);
            setQuery("");
            setResetKey((k) => k + 1);
          }}
          className={`${chip(false)} self-start border-dashed`}
        >
          + Add “{q}” as a new person
        </button>
      )}
    </div>
  );
}

/** Inline "new person" form: name (prefilled from the search) and an optional nickname. */
function NewPersonForm({
  initialName,
  onCancel,
  onCreated,
}: {
  initialName: string;
  onCancel: () => void;
  onCreated: (p: PersonWithMeta) => void;
}) {
  const [name, setName] = useState(initialName);
  const [nickname, setNickname] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  async function create() {
    if (!name.trim()) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/admin/persons", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name, nickname }),
      });
      if (!res.ok) {
        setError((await res.json().catch(() => ({}))).error || "Couldn’t add them.");
        return;
      }
      const row = await res.json();
      onCreated({ ...row, labels: [], interactions: 0, lastInteraction: null, recent: 0 });
    } catch {
      setError("Couldn’t add them. Check connection.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        create();
      }}
      className="rounded-[16px] border border-dashed border-[var(--accent)] p-3 flex flex-col gap-3 admin-fade-in"
    >
      <span className={labelClass}>New person</span>
      <Field label="Full name">
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="First Last" className={inputClass} autoFocus />
      </Field>
      <Field label="Nickname (optional)">
        <input value={nickname} onChange={(e) => setNickname(e.target.value)} className={inputClass} />
      </Field>
      {error && <p className="text-sm text-red-500">{error}</p>}
      <div className="flex gap-2 justify-end">
        <button type="button" onClick={onCancel} className={ghostBtn}>
          Cancel
        </button>
        <button type="submit" disabled={saving || !name.trim()} className={primaryBtn}>
          {saving && <Spinner light />}
          Add &amp; log
        </button>
      </div>
    </form>
  );
}

// ── Section ─────────────────────────────────────────────────────────────────

export default function InteractionsSection() {
  const today = todayPH();
  const [data, setData] = useState<InteractionRow[]>([]);
  const [fromDate, setFromDate] = useState(() => addDays(today, -WINDOW_DAYS));
  const [earliestDate, setEarliestDate] = useState<string | null>(null);
  const [people, setPeople] = useState<PersonWithMeta[]>([]);
  const [queue, setQueue] = useState<LabelQueue | null>(null);
  const [fetching, setFetching] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [search, setSearch] = useState("");

  const [logDate, setLogDate] = useState<string | null>(null);
  const [editing, setEditing] = useState<InteractionRow | null>(null);
  const [labelPerson, setLabelPerson] = useState<PersonRef | null>(null);
  const [showQueue, setShowQueue] = useState(false);

  const fetchRange = useCallback(async (from: string, to: string) => {
    setFetching(true);
    try {
      const res = await fetch(`/api/admin/interactions?${new URLSearchParams({ from, to })}`);
      if (res.ok) {
        const json = await res.json();
        setData(json.data ?? []);
        setEarliestDate(json.earliestDate ?? null);
      }
    } finally {
      setFetching(false);
      setLoaded(true);
    }
  }, []);

  const fetchPeople = useCallback(async () => {
    const [p, q] = await Promise.all([fetch("/api/admin/persons?with=meta"), fetch("/api/admin/interactions/label-queue")]);
    if (p.ok) setPeople(await p.json());
    if (q.ok) setQueue(await q.json());
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-mount; state is set after the await
    fetchRange(addDays(todayPH(), -WINDOW_DAYS), todayPH());
    fetchPeople();
  }, [fetchRange, fetchPeople]);

  const refresh = () => {
    fetchRange(fromDate, today);
    fetchPeople();
  };

  function loadOlder() {
    const next = addDays(fromDate, -WINDOW_DAYS);
    setFromDate(next);
    fetchRange(next, today);
  }

  const q = search.trim().toLowerCase();
  const filtering = q.length > 0;
  const byDate = new Map<string, InteractionRow[]>();
  for (const row of data) {
    if (
      filtering &&
      ![row.personName, row.personNickname, row.note, ...row.labels.map((l) => l.name)].some((v) => (v ?? "").toLowerCase().includes(q))
    )
      continue;
    const arr = byDate.get(row.entryDate) ?? [];
    arr.push(row);
    byDate.set(row.entryDate, arr);
  }
  const allDates: string[] = [];
  for (let d = today; d >= fromDate; d = addDays(d, -1)) allDates.push(d);
  const visibleDates = filtering ? allDates.filter((d) => byDate.has(d)) : allDates;

  return (
    <section>
      <PageHeader
        title="Interactions"
        subtitle="Who I spent time with, and how it felt"
        busy={fetching && loaded}
        actions={
          <button onClick={() => setLogDate(today)} className={`${primaryBtn} hidden md:inline-flex`}>
            + Log
          </button>
        }
      />

      {queue && queue.unlabelled > 0 && (
        <button
          onClick={() => setShowQueue(true)}
          className="w-full mb-3 flex items-center justify-between gap-3 text-left rounded-[20px] border border-[var(--warm)]/25 bg-[var(--warm)]/[0.05] px-4 py-3 hover:bg-[var(--warm)]/[0.09] transition-colors duration-200"
        >
          <span className="text-sm text-[var(--text)] min-w-0">
            <span className="font-medium">{queue.unlabelled} people without a group</span>
            <span className="block text-xs text-[var(--text-muted)]">{Math.round(queue.labelledShare * 100)}% of interactions grouped</span>
          </span>
          <span className="text-xs font-medium text-[var(--warm)] shrink-0">Group them →</span>
        </button>
      )}

      <SearchField value={search} onChange={setSearch} placeholder="Filter by person, group or note…" className="mb-3" />

      {!loaded ? (
        <Skeleton rows={7} />
      ) : visibleDates.length === 0 ? (
        <Card>
          <EmptyState title={`No interactions match “${search.trim()}”.`} />
        </Card>
      ) : (
        <Card className="overflow-hidden">
          <ul className="divide-y divide-[var(--border)]">
            {visibleDates.map((date) => {
              const dayRows = byDate.get(date) ?? [];
              return (
                <li key={date} className="flex items-start gap-3 px-4 py-3 min-h-[56px]">
                  <div className="w-16 sm:w-28 shrink-0 pt-1">
                    <span className={`block text-xs whitespace-nowrap ${date === today ? "font-semibold text-[var(--accent)]" : "text-[var(--text-muted)]"}`}>
                      {relativeDay(date)}
                    </span>
                    {relativeDay(date) !== formatDay(date) && (
                      <span className="hidden sm:block font-mono text-[10px] text-[var(--text-muted)]/80">{formatDay(date)}</span>
                    )}
                  </div>
                  <div className="flex-1 min-w-0 flex flex-wrap items-center gap-1.5">
                    {dayRows.map((row) => (
                      <button
                        key={row.id}
                        onClick={() => setEditing(row)}
                        title={[row.labels.map((l) => l.name).join(", "), sentimentText(row.sentiment)].filter(Boolean).join(" · ")}
                        className="inline-flex items-center gap-1.5 min-h-8 rounded-full pl-1 pr-2.5 bg-[var(--surface-alt)]/60 hover:bg-[var(--surface-alt)] transition-colors duration-200"
                      >
                        {row.personImageUrl ? (
                          <Avatar name={row.personName ?? "?"} imageUrl={row.personImageUrl} size={22} />
                        ) : (
                          <span className="w-1" />
                        )}
                        <span className={`text-sm ${row.personName ? sentimentClasses(row.sentiment) : "italic text-[var(--text-muted)]"}`}>
                          {row.personName ?? row.note ?? "—"}
                        </span>
                        {row.personId != null && row.labels.length === 0 && (
                          <span className="w-1.5 h-1.5 rounded-full bg-[var(--warm)] opacity-60" title="No group" />
                        )}
                      </button>
                    ))}
                    <button
                      onClick={() => setLogDate(date)}
                      aria-label={`Log interactions for ${date}`}
                      className={`inline-flex items-center justify-center min-h-8 rounded-full text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--surface-alt)] transition-colors duration-200 ${
                        dayRows.length ? "w-8 text-base" : "px-2.5 text-xs font-medium border border-dashed border-[var(--border)]"
                      }`}
                    >
                      {dayRows.length ? "+" : "+ Log"}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </Card>
      )}

      {loaded && !filtering && (!earliestDate || fromDate > earliestDate) && (
        <div className="flex justify-center pt-3">
          <button onClick={loadOlder} disabled={fetching} className={secondaryBtn}>
            {fetching && <Spinner />}
            Load older
          </button>
        </div>
      )}

      <Fab onClick={() => setLogDate(today)} label="Log interactions" />

      {logDate && (
        <LogSheet
          date={logDate}
          people={people}
          alreadyLogged={new Set(data.filter((r) => r.entryDate === logDate).map((r) => r.personId).filter((id): id is number => id != null))}
          onClose={() => setLogDate(null)}
          onSaved={() => {
            setLogDate(null);
            refresh();
          }}
        />
      )}
      {editing && (
        <EditSheet
          row={editing}
          people={people}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            refresh();
          }}
          onLabels={(p) => setLabelPerson(p)}
        />
      )}
      {labelPerson && <PersonLabelSheet
          person={labelPerson}
          onClose={() => {
            setLabelPerson(null);
            refresh();
          }}
        />}
      {showQueue && (
        <LabelQueueSheet
          onClose={() => {
            setShowQueue(false);
            refresh();
          }}
        />
      )}
    </section>
  );
}

// ── Log sheet: several people for one day ───────────────────────────────────

type Draft = { person: PersonWithMeta; sentiment: number | null; note: string; showNote: boolean };

function LogSheet({
  date: initialDate,
  people,
  alreadyLogged,
  onClose,
  onSaved,
}: {
  date: string;
  people: PersonWithMeta[];
  alreadyLogged: Set<number>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [date, setDate] = useState(initialDate);
  const [drafts, setDrafts] = useState<Draft[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  // People created from this sheet: searchable here right away, without refetching the list.
  const [created, setCreated] = useState<PersonWithMeta[]>([]);
  const [newName, setNewName] = useState<string | null>(null);
  const [groupsFor, setGroupsFor] = useState<PersonWithMeta | null>(null);
  const { toast } = useFeedback();
  const allPeople = useMemo(() => [...created, ...people], [created, people]);

  const picked = useMemo(() => new Set([...drafts.map((d) => d.person.id), ...alreadyLogged]), [drafts, alreadyLogged]);
  const recent = useMemo(
    () =>
      people
        .filter((p) => p.recent > 0 && !picked.has(p.id))
        .sort((a, b) => b.recent - a.recent || (b.lastInteraction ?? "").localeCompare(a.lastInteraction ?? ""))
        .slice(0, 12),
    [people, picked],
  );

  // Newest first, so the person just picked sits right under the search box.
  const add = (person: PersonWithMeta) => setDrafts((d) => [{ person, sentiment: 0, note: "", showNote: false }, ...d]);
  const update = (id: number, patch: Partial<Draft>) => setDrafts((d) => d.map((x) => (x.person.id === id ? { ...x, ...patch } : x)));

  async function save() {
    if (!drafts.length) return;
    setSaving(true);
    setError("");
    try {
      const res = await fetch("/api/admin/interactions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          interactions: drafts.map((d) => ({ entryDate: date, personId: d.person.id, sentiment: d.sentiment, note: d.note })),
        }),
      });
      if (res.ok) onSaved();
      else setError((await res.json().catch(() => ({}))).error || "Couldn’t save.");
    } catch {
      setError("Couldn’t save. Check connection.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet
      title="Log interactions"
      onClose={onClose}
      footer={
        <button onClick={save} disabled={saving || drafts.length === 0} className={`${primaryBtn} w-full`}>
          {saving && <Spinner light />}
          {drafts.length ? `Save ${drafts.length} ${drafts.length === 1 ? "person" : "people"}` : "Pick someone"}
        </button>
      }
    >
      <div className="flex flex-col gap-5">
        <Field label="Day">
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
        </Field>

        <div className="flex flex-col gap-2">
          <span className={labelClass}>{drafts.length ? "Add more" : "Who did you interact with?"}</span>
          <PersonSearch people={allPeople} exclude={picked} onPick={add} autoFocus={recent.length === 0} onCreate={setNewName} />
          {newName !== null ? (
            <NewPersonForm
              key={newName}
              initialName={newName}
              onCancel={() => setNewName(null)}
              onCreated={(p) => {
                setCreated((c) => [p, ...c]);
                add(p);
                setNewName(null);
                toast(`Added ${shortName(p)}`);
              }}
            />
          ) : (
            <div className="flex flex-wrap gap-1.5">
              {recent.map((p) => (
                <button key={p.id} type="button" onClick={() => add(p)} className={chip(false)}>
                  {shortName(p)}
                </button>
              ))}
              <button type="button" onClick={() => setNewName("")} className={`${chip(false)} border-dashed`}>
                + New person
              </button>
            </div>
          )}
        </div>

        {drafts.length > 0 && (
          <div className="flex flex-col gap-3">
            <span className={labelClass}>Logging {drafts.length} {drafts.length === 1 ? "person" : "people"}</span>
            {drafts.map((d) => (
              <div key={d.person.id} className="rounded-[16px] border border-[var(--border)] p-3 flex flex-col gap-2.5 admin-fade-in">
                <div className="flex items-center gap-2">
                  <Avatar name={shortName(d.person)} imageUrl={d.person.imageUrl} size={24} />
                  <span className="flex-1 min-w-0 flex flex-col">
                    <span className="text-sm text-[var(--text)] truncate">{shortName(d.person)}</span>
                    <LabelTags names={d.person.labels.map((l) => l.name)} />
                  </span>
                  <button type="button" onClick={() => setDrafts((x) => x.filter((y) => y.person.id !== d.person.id))} className={iconBtn} aria-label="Remove">
                    ✕
                  </button>
                </div>
                <SentimentPicker value={d.sentiment} onChange={(v) => update(d.person.id, { sentiment: v })} />
                <div className="flex items-center gap-4">
                  {d.showNote ? (
                    <input value={d.note} onChange={(e) => update(d.person.id, { note: e.target.value })} placeholder="Note" className={`${inputClass} flex-1`} autoFocus />
                  ) : (
                    <button type="button" onClick={() => update(d.person.id, { showNote: true })} className="text-xs text-[var(--accent)] hover:underline min-h-8">
                      + Note
                    </button>
                  )}
                  {d.person.labels.length === 0 && (
                    <button type="button" onClick={() => setGroupsFor(d.person)} className="text-xs text-[var(--accent)] hover:underline min-h-8 shrink-0">
                      + Groups
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        {error && <p className="text-sm text-red-500">{error}</p>}
      </div>
      {groupsFor && (
        <PersonLabelSheet
          person={groupsFor}
          onClose={() => setGroupsFor(null)}
          onChanged={(spans) => {
            // Show the groups that are open now on the draft card (and in search, for people made here).
            const labels = spans.filter((sp) => sp.until == null).map((sp) => ({ labelId: sp.labelId, name: sp.name, category: sp.category }));
            const patch = (p: PersonWithMeta) => (p.id === groupsFor.id ? ({ ...p, labels } as PersonWithMeta) : p);
            setDrafts((ds) => ds.map((x) => ({ ...x, person: patch(x.person) })));
            setCreated((c) => c.map(patch));
          }}
        />
      )}
    </Sheet>
  );
}

// ── Edit sheet: one interaction ─────────────────────────────────────────────

function EditSheet({
  row,
  people,
  onClose,
  onSaved,
  onLabels,
}: {
  row: InteractionRow;
  people: PersonWithMeta[];
  onClose: () => void;
  onSaved: () => void;
  onLabels: (p: PersonRef) => void;
}) {
  const [date, setDate] = useState(row.entryDate);
  const [personId, setPersonId] = useState<number | null>(row.personId);
  const [changingPerson, setChangingPerson] = useState(false);
  const [sentiment, setSentiment] = useState<number | null>(row.sentiment);
  const [note, setNote] = useState(row.note ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const { confirm, toast } = useFeedback();

  const person = people.find((p) => p.id === personId) ?? null;

  async function save() {
    setSaving(true);
    setError("");
    try {
      const res = await fetch(`/api/admin/interactions/${row.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ entryDate: date, personId, sentiment, note }),
      });
      if (res.ok) onSaved();
      else setError((await res.json().catch(() => ({}))).error || "Couldn’t save.");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!(await confirm({ title: "Delete this interaction?", confirmLabel: "Delete", destructive: true }))) return;
    setSaving(true);
    const res = await fetch(`/api/admin/interactions/${row.id}`, { method: "DELETE" });
    setSaving(false);
    if (res.ok) {
      toast("Interaction deleted");
      onSaved();
    }
    else setError("Couldn’t delete.");
  }

  return (
    <Sheet
      title="Interaction"
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          <button onClick={remove} disabled={saving} className={`${ghostBtn} !text-[var(--warm)]`}>
            Delete
          </button>
          <button onClick={save} disabled={saving} className={`${primaryBtn} flex-1`}>
            {saving && <Spinner light />}
            Save
          </button>
        </div>
      }
    >
      <div className="flex flex-col gap-5">
        <div className="flex flex-col gap-1.5">
          <span className={labelClass}>Person</span>
          {person && !changingPerson ? (
            <div className="flex items-center gap-2.5 rounded-[14px] bg-[var(--surface-alt)] px-3 py-2">
              <Avatar name={shortName(person)} imageUrl={person.imageUrl} size={28} />
              <span className="flex-1 min-w-0 flex flex-col">
                <span className="text-sm text-[var(--text)] truncate">{personLabel(person)}</span>
                <LabelTags names={row.labels.map((l) => l.name)} />
              </span>
              <button type="button" onClick={() => onLabels(person)} className="text-xs font-medium text-[var(--accent)] min-h-8 px-1.5">
                Groups
              </button>
              <button type="button" onClick={() => setChangingPerson(true)} className="text-xs text-[var(--text-muted)] hover:text-[var(--text)] min-h-8 px-1.5">
                Change
              </button>
            </div>
          ) : (
            <PersonSearch
              people={people}
              exclude={new Set()}
              autoFocus
              onPick={(p) => {
                setPersonId(p.id);
                setChangingPerson(false);
              }}
            />
          )}
          {row.labels.length > 0 && personId === row.personId && (
            <p className="text-[11px] text-[var(--text-muted)]">Groups shown are the ones true on {formatDay(row.entryDate, true)}.</p>
          )}
        </div>
        <div className="flex flex-col gap-1.5">
          <span className={labelClass}>Effect on my day</span>
          <SentimentPicker value={sentiment} onChange={setSentiment} />
        </div>
        <div className="flex flex-col gap-1.5">
          <span className={labelClass}>Day</span>
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} className={inputClass} />
        </div>
        <div className="flex flex-col gap-1.5">
          <span className={labelClass}>Note</span>
          <textarea value={note} onChange={(e) => setNote(e.target.value)} rows={2} className={`${inputClass} resize-y`} />
        </div>
        {error && <p className="text-sm text-red-500">{error}</p>}
      </div>
    </Sheet>
  );
}

/** "+ Log" from outside this tab (Today): loads people and what's already logged on `date`. */
export function LogInteractionsSheet({ date, onClose, onSaved }: { date: string; onClose: () => void; onSaved: () => void }) {
  const [people, setPeople] = useState<PersonWithMeta[] | null>(null);
  const [logged, setLogged] = useState<Set<number>>(new Set());
  useEffect(() => {
    Promise.all([
      fetch("/api/admin/persons?with=meta").then((r) => (r.ok ? r.json() : [])),
      fetch(`/api/admin/interactions?${new URLSearchParams({ from: date, to: date })}`).then((r) => (r.ok ? r.json() : { data: [] })),
    ]).then(([p, day]) => {
      setPeople(p);
      setLogged(new Set((day.data ?? []).map((r: InteractionRow) => r.personId).filter((x: number | null): x is number => x != null)));
    });
  }, [date]);
  if (!people) return null;
  return <LogSheet date={date} people={people} alreadyLogged={logged} onClose={onClose} onSaved={onSaved} />;
}
