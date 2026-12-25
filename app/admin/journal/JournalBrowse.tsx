"use client";

import { useCallback, useEffect, useState } from "react";
import type { JournalEntry } from "@/app/api/admin/journal/entries/route";
import { Card, DateHeading, EmptyState, LoadMore, SearchField, Skeleton, Spinner, useDebounced } from "@/app/admin/ui";
import { jotTime } from "./JotSheet";

const DAYS_PER_PAGE = 20;

/** Old answers carry a "[migrated from thoughts …]" note in their snapshot; keep it out of the list. */
function cleanPrompt(p: string): string {
  return p.replace(/\s*\[migrated[^\]]*\]\s*$/, "");
}

/** Search and scroll back through every journal day: nightly answers + jots. */
export default function JournalBrowse({ onOpenDay }: { onOpenDay: (date: string) => void }) {
  const [entries, setEntries] = useState<JournalEntry[]>([]);
  const [nextBefore, setNextBefore] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim(), 300);

  /** No `before` replaces the list; with `before` it appends. The list never unmounts. */
  const fetchPage = useCallback(async (query: string, before?: string) => {
    setFetching(true);
    try {
      const params = new URLSearchParams({ days: String(DAYS_PER_PAGE) });
      if (query) params.set("q", query);
      if (before) params.set("before", before);
      const res = await fetch(`/api/admin/journal/entries?${params}`);
      if (res.ok) {
        const json = await res.json();
        setEntries((prev) => (before ? [...prev, ...(json.data ?? [])] : json.data ?? []));
        setNextBefore(json.nextBefore ?? null);
      }
    } finally {
      setFetching(false);
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on mount / query change; state is set after the await
    fetchPage(q);
  }, [fetchPage, q]);

  const groups: [string, JournalEntry[]][] = [];
  for (const e of entries) {
    const last = groups[groups.length - 1];
    if (last && last[0] === e.date) last[1].push(e);
    else groups.push([e.date, [e]]);
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center gap-2">
        <SearchField value={search} onChange={setSearch} placeholder="Search answers and jots…" className="flex-1" />
        {fetching && loaded && <Spinner />}
      </div>

      {!loaded ? (
        <Skeleton />
      ) : groups.length === 0 ? (
        <EmptyState title={q ? "Nothing matches." : "No journal entries yet."} hint={q ? "Try another word." : undefined} />
      ) : (
        <div className="flex flex-col gap-1">
          {groups.map(([date, items]) => (
            <section key={date}>
              <DateHeading date={date} />
              <Card as="div" className="mb-3 hover:border-[var(--text-muted)]/40 transition-colors duration-200">
                <button
                  type="button"
                  onClick={() => onOpenDay(date)}
                  className="w-full text-left px-4 py-3.5 flex flex-col gap-3 rounded-[20px]"
                >
                  {items.map((e) =>
                    e.kind === "answer" ? (
                      <div key={`a${e.id}`} className="flex flex-col gap-0.5">
                        <span className="text-[11px] text-[var(--text-muted)]">{cleanPrompt(e.prompt)}</span>
                        {e.value != null ? (
                          <span className="font-mono text-sm text-[var(--text)]">
                            {e.value}
                            <span className="text-[var(--text-muted)]"> / 5</span>
                          </span>
                        ) : (
                          <p className="text-[15px] leading-relaxed text-[var(--text)] whitespace-pre-wrap line-clamp-4">{e.text}</p>
                        )}
                      </div>
                    ) : (
                      <div key={`j${e.id}`} className="flex flex-col gap-0.5">
                        <span className="text-[11px] text-[var(--text-muted)]">
                          Jot · {jotTime(e.at)}
                          {e.type && <span className="ml-1.5 rounded-full bg-[var(--surface-alt)] px-2 py-0.5">{e.type}</span>}
                        </span>
                        <p className="text-[15px] leading-relaxed text-[var(--text)] whitespace-pre-wrap line-clamp-4">{e.text}</p>
                      </div>
                    ),
                  )}
                </button>
              </Card>
            </section>
          ))}
          {nextBefore && <LoadMore onClick={() => fetchPage(q, nextBefore)} loading={fetching} />}
        </div>
      )}
    </div>
  );
}
