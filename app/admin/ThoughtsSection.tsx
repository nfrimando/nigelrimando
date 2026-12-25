"use client";

import { useCallback, useEffect, useState } from "react";
import type { Thought } from "@/lib/schema";
import {
  Card,
  DateHeading,
  EmptyState,
  Fab,
  Field,
  LoadMore,
  PageHeader,
  SearchField,
  Sheet,
  Skeleton,
  Spinner,
  chip,
  ghostBtn,
  inputClass,
  primaryBtn,
  todayPH,
  useDebounced,
  useFeedback,
} from "./ui";

const PAGE_SIZE = 25;
export const THOUGHT_TYPES = ["mood", "reflection", "idea", "goal", "note", "gratitude", "rant", "other"];

type FormState = { entryDate: string; thought: string; type: string };

/** Add (no `thought`) or edit a thought. Used by Thoughts and Today. */
export function ThoughtSheet({
  thought,
  defaultDate,
  onClose,
  onSaved,
  onDeleted,
}: {
  thought?: Thought;
  defaultDate?: string;
  onClose: () => void;
  onSaved: (row: Thought, isNew: boolean) => void;
  onDeleted?: (row: Thought) => void;
}) {
  const { confirm } = useFeedback();
  const [form, setForm] = useState<FormState>(
    thought
      ? { entryDate: thought.entryDate, thought: thought.thought, type: thought.type ?? "" }
      : { entryDate: defaultDate ?? todayPH(), thought: "", type: "" },
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    if (!form.thought.trim()) return setError("Write something first.");
    setBusy(true);
    setError("");
    try {
      const res = await fetch(thought ? `/api/admin/thoughts/${thought.id}` : "/api/admin/thoughts", {
        method: thought ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return setError(json.error || "Couldn’t save.");
      onSaved(json as Thought, !thought);
      onClose();
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!thought) return;
    if (!(await confirm({ title: "Delete this thought?", body: "You can undo right after.", confirmLabel: "Delete", destructive: true }))) return;
    setBusy(true);
    const res = await fetch(`/api/admin/thoughts/${thought.id}`, { method: "DELETE" });
    setBusy(false);
    if (!res.ok) return setError("Couldn’t delete.");
    onDeleted?.(thought);
    onClose();
  }

  return (
    <Sheet
      title={thought ? "Edit thought" : "New thought"}
      onClose={onClose}
      footer={
        <>
          {thought && (
            <button type="button" onClick={remove} disabled={busy} className={`${ghostBtn} text-[var(--warm)]`}>
              Delete
            </button>
          )}
          <button type="button" onClick={save} disabled={busy || !form.thought.trim()} className={`${primaryBtn} flex-1`}>
            {busy && <Spinner light />}
            {thought ? "Save" : "Add thought"}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <textarea
          autoFocus={!thought}
          value={form.thought}
          onChange={(e) => setForm({ ...form, thought: e.target.value })}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save();
          }}
          rows={6}
          placeholder="What’s on your mind?"
          className={`${inputClass} resize-y leading-relaxed py-3`}
        />
        <Field label="Type">
          <div className="flex flex-wrap gap-1.5">
            {THOUGHT_TYPES.map((t) => (
              <button key={t} type="button" onClick={() => setForm({ ...form, type: form.type === t ? "" : t })} className={chip(form.type === t)}>
                {t}
              </button>
            ))}
          </div>
        </Field>
        <Field label="Date">
          <input type="date" value={form.entryDate} onChange={(e) => setForm({ ...form, entryDate: e.target.value })} className={`${inputClass} sm:max-w-48`} />
        </Field>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </Sheet>
  );
}

export default function ThoughtsSection() {
  const { toast } = useFeedback();
  const [data, setData] = useState<Thought[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loaded, setLoaded] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim(), 300);
  const [sheet, setSheet] = useState<{ thought?: Thought } | null>(null);

  /** Page 1 replaces the list; later pages append ("Load more"). The list never unmounts. */
  const fetchPage = useCallback(async (p: number, query: string) => {
    setFetching(true);
    try {
      const params = new URLSearchParams({ page: String(p), limit: String(PAGE_SIZE) });
      if (query) params.set("q", query);
      const res = await fetch(`/api/admin/thoughts?${params}`);
      if (res.ok) {
        const json = await res.json();
        setData((prev) => (p === 1 ? json.data ?? [] : [...prev, ...(json.data ?? [])]));
        setTotal(json.total ?? 0);
        setPage(json.page ?? p);
        setTotalPages(json.totalPages || 1);
      }
    } finally {
      setFetching(false);
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-mount; state is set after the await
    fetchPage(1, q);
  }, [fetchPage, q]);

  async function restore(t: Thought) {
    const res = await fetch("/api/admin/thoughts", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ entryDate: t.entryDate, thought: t.thought, type: t.type, source: t.source }),
    });
    if (res.ok) fetchPage(1, q);
  }

  // Group by date, keeping server order.
  const groups: [string, Thought[]][] = [];
  for (const t of data) {
    const last = groups[groups.length - 1];
    if (last && last[0] === t.entryDate) last[1].push(t);
    else groups.push([t.entryDate, [t]]);
  }

  return (
    <div className="flex flex-col gap-3">
      <PageHeader
        title="Thoughts"
        subtitle={loaded ? `${total.toLocaleString()} ${q ? "matching" : "captured"}` : undefined}
        busy={fetching && loaded}
        actions={
          <button onClick={() => setSheet({})} className={`${primaryBtn} hidden md:inline-flex`}>
            + Thought
          </button>
        }
      />
      <SearchField value={search} onChange={setSearch} placeholder="Search thoughts, types or dates…" />

      {!loaded ? (
        <Skeleton />
      ) : data.length === 0 ? (
        <EmptyState
          title={q ? "No thoughts match." : "No thoughts yet."}
          hint={q ? "Try another word." : "Capture something in the moment."}
          action={!q && <button onClick={() => setSheet({})} className={primaryBtn}>+ Thought</button>}
        />
      ) : (
        <div className="flex flex-col gap-1">
          {groups.map(([date, items]) => (
            <section key={date}>
              <DateHeading date={date} right={items.length > 1 ? `${items.length}` : undefined} />
              <div className="flex flex-col gap-2 mb-3">
                {items.map((t) => (
                  <Card key={t.id} as="div" className="hover:border-[var(--text-muted)]/40 transition-colors duration-200">
                    <button type="button" onClick={() => setSheet({ thought: t })} className="w-full text-left px-4 py-3.5 flex flex-col gap-2 rounded-[20px]">
                      <p className="text-[15px] leading-relaxed text-[var(--text)] whitespace-pre-wrap line-clamp-5">{t.thought}</p>
                      {(t.type || t.source !== "webapp") && (
                        <span className="flex items-center gap-2 text-[11px] text-[var(--text-muted)]">
                          {t.type && <span className="rounded-full bg-[var(--surface-alt)] px-2 py-0.5">{t.type}</span>}
                          {t.source !== "webapp" && <span>via {t.source}</span>}
                        </span>
                      )}
                    </button>
                  </Card>
                ))}
              </div>
            </section>
          ))}
          {page < totalPages && <LoadMore onClick={() => fetchPage(page + 1, q)} loading={fetching} />}
        </div>
      )}

      <Fab onClick={() => setSheet({})} label="New thought" />
      {sheet && (
        <ThoughtSheet
          thought={sheet.thought}
          onClose={() => setSheet(null)}
          onSaved={(row, isNew) => {
            if (isNew) {
              fetchPage(1, q);
              toast("Thought added");
            } else {
              setData((prev) => prev.map((t) => (t.id === row.id ? row : t)));
              toast("Saved");
            }
          }}
          onDeleted={(row) => {
            setData((prev) => prev.filter((t) => t.id !== row.id));
            setTotal((n) => n - 1);
            toast("Thought deleted", { action: { label: "Undo", run: () => restore(row) } });
          }}
        />
      )}
    </div>
  );
}

