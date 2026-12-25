"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import type { PadelDaySummary, PickerPerson } from "@/lib/padel";
import { Sheet, Spinner, formatDay, inputClass, labelClass, primaryBtn, secondaryBtn, todayPH } from "@/app/admin/ui";
import { Avatar } from "@/app/admin/people-ui";

const nameOf = (p: { name: string; nickname: string | null }) => p.nickname || p.name;

/** Search box for "days I played with/against someone"; suggestions are players, most sets first. */
function PlayerSearch({ people, onPick }: { people: PickerPerson[]; onPick: (p: PickerPerson) => void }) {
  const [q, setQ] = useState("");
  const [focused, setFocused] = useState(false);
  const term = q.trim().toLowerCase();
  const matches = term
    ? people.filter((p) => p.name.toLowerCase().includes(term) || (p.nickname ?? "").toLowerCase().includes(term)).slice(0, 8)
    : [];

  return (
    <div className="relative">
      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onFocus={() => setFocused(true)}
        onBlur={() => setTimeout(() => setFocused(false), 150)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && matches[0]) {
            onPick(matches[0]);
            setQ("");
          }
        }}
        placeholder="Find days with a player…"
        className={inputClass}
        aria-label="Search player"
      />
      {focused && term && (
        <ul className="absolute z-20 left-0 right-0 mt-1 rounded-[14px] border border-[var(--border)] bg-[var(--surface)] shadow-lg overflow-hidden">
          {matches.length === 0 ? (
            <li className="px-3 py-2.5 text-sm text-[var(--text-muted)]">No player matches “{q.trim()}”.</li>
          ) : (
            matches.map((p) => (
              <li key={p.id}>
                <button
                  type="button"
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => {
                    onPick(p);
                    setQ("");
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 text-left hover:bg-[var(--surface-alt)]"
                >
                  <Avatar name={nameOf(p)} imageUrl={p.imageUrl} size={28} />
                  <span className="flex-1 min-w-0">
                    <span className="block text-sm text-[var(--text)] truncate">
                      {nameOf(p)}
                      {p.nickname && p.nickname !== p.name && <span className="text-[var(--text-muted)]"> · {p.name}</span>}
                    </span>
                    <span className="block text-[11px] text-[var(--text-muted)]">
                      {p.sets} sets · {p.partnerSets} as partner{p.lastDate ? ` · last ${formatDay(p.lastDate)}` : ""}
                    </span>
                  </span>
                </button>
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

export default function PadelSection() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const personId = Number(searchParams.get("person")) || null;
  const [people, setPeople] = useState<PickerPerson[]>([]);
  const [days, setDays] = useState<PadelDaySummary[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [fetching, setFetching] = useState(true);
  const [showNew, setShowNew] = useState(false);
  const [newDate, setNewDate] = useState(todayPH);

  const fetchPage = useCallback(
    async (p: number) => {
      const params = new URLSearchParams({ page: String(p) });
      if (personId) params.set("person", String(personId));
      const res = await fetch(`/api/admin/padel/days?${params}`);
      if (res.ok) {
        const json = await res.json();
        setDays(json.data);
        setTotalPages(json.totalPages);
        setPage(p);
      }
      setFetching(false);
    },
    [personId],
  );

  function load(p: number) {
    setFetching(true);
    fetchPage(p);
  }

  // Page 1 on mount and whenever the person filter changes.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-mount; state is set after the await
    load(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- load is recreated with fetchPage
  }, [fetchPage]);

  useEffect(() => {
    fetch("/api/admin/padel/days?people=1")
      .then((r) => (r.ok ? r.json() : []))
      .then(setPeople);
  }, []);

  /** The filter lives in the URL so "back" from a day keeps it. */
  function setPerson(id: number | null) {
    const params = new URLSearchParams(searchParams.toString());
    if (id) params.set("person", String(id));
    else params.delete("person");
    router.replace(`/admin?${params}`, { scroll: false });
  }

  const person = personId ? people.find((p) => p.id === personId) : undefined;

  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <h2 className="font-heading font-bold text-base text-[var(--text)] tracking-tight flex items-center gap-2">
          Padel days {fetching && <Spinner />}
        </h2>
        <button onClick={() => setShowNew(true)} className={primaryBtn}>
          + Log a day
        </button>
      </div>

      {personId ? (
        <div className="flex items-center gap-3 rounded-[20px] border border-[var(--accent)]/40 bg-[var(--accent)]/[0.05] px-4 py-3">
          {person && <Avatar name={nameOf(person)} imageUrl={person.imageUrl} size={32} />}
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium text-[var(--text)] truncate">Days with {person ? nameOf(person) : `#${personId}`}</p>
            {person && (
              <p className="text-[11px] text-[var(--text-muted)]">
                {person.sets} sets · {person.partnerSets} as my partner · {person.sets - person.partnerSets} against
              </p>
            )}
          </div>
          <button
            onClick={() => setPerson(null)}
            className="w-9 h-9 -mr-2 rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-alt)] shrink-0"
            aria-label="Clear player filter"
          >
            ✕
          </button>
        </div>
      ) : (
        <PlayerSearch people={people} onPick={(p) => setPerson(p.id)} />
      )}

      <ul className="flex flex-col gap-3">
        {days.map((d) => {
          const losses = d.sets - d.wins;
          return (
            <li key={d.date}>
              <Link
                href={`/admin/padel/${d.date}`}
                className="block bg-[var(--surface)] rounded-[20px] border border-[var(--border)] p-4 sm:p-5 hover:border-[var(--accent)] transition-colors duration-200"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-heading font-bold text-[15px] text-[var(--text)] tracking-tight">
                      {formatDay(d.date)}
                    </p>
                    <p className="text-xs text-[var(--text-muted)] mt-0.5 truncate">
                      {d.venues.join(" · ") || "No venue"}
                    </p>
                  </div>
                  <span className="font-mono text-[11px] rounded-[8px] px-2 py-1 shrink-0 border border-[var(--border)] bg-[var(--surface-alt)] text-[var(--text)]">
                    <span className="text-[var(--success)]">{d.wins}W</span>
                    {" – "}
                    <span className="text-[var(--warm)]">{losses}L</span>
                  </span>
                </div>
                <div className="flex flex-wrap items-center gap-1.5 mt-3 text-[11px] text-[var(--text-muted)]">
                  <span className="bg-[var(--surface-alt)] rounded-full px-2.5 py-0.5">
                    {d.matches} {d.matches === 1 ? "match" : "matches"}
                  </span>
                  <span className="bg-[var(--surface-alt)] rounded-full px-2.5 py-0.5">
                    {d.sets} {d.sets === 1 ? "set" : "sets"}
                  </span>
                  {d.types.includes("competitive") && (
                    <span className="rounded-full px-2.5 py-0.5 border border-[var(--accent)]/30 text-[var(--accent)]">
                      Competitive
                    </span>
                  )}
                  {d.partnerSets != null && (
                    <span className="bg-[var(--surface-alt)] rounded-full px-2.5 py-0.5">
                      {d.partnerSets === d.sets ? "partner" : d.partnerSets === 0 ? "opponent" : `partner ${d.partnerSets} · opp ${d.sets - d.partnerSets}`}
                    </span>
                  )}
                  {d.hasVideo && <span className="px-1 text-[var(--accent)]">▶ video</span>}
                </div>
              </Link>
            </li>
          );
        })}
        {!fetching && days.length === 0 && (
          <li className="text-sm text-[var(--text-muted)] py-8 text-center">{personId ? "No days with this player." : "No padel yet."}</li>
        )}
      </ul>

      {totalPages > 1 && (
        <div className="flex items-center justify-between gap-3">
          <button onClick={() => load(page - 1)} disabled={page <= 1 || fetching} className={secondaryBtn}>
            ← Newer
          </button>
          <span className="text-xs text-[var(--text-muted)] font-mono">
            {page} / {totalPages}
          </span>
          <button onClick={() => load(page + 1)} disabled={page >= totalPages || fetching} className={secondaryBtn}>
            Older →
          </button>
        </div>
      )}

      {showNew && (
        <Sheet title="Log a padel day" onClose={() => setShowNew(false)}>
          <form
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (newDate) router.push(`/admin/padel/${newDate}`);
            }}
          >
            <label className="flex flex-col gap-1">
              <span className={labelClass}>Date</span>
              <input type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} className={inputClass} required />
            </label>
            <p className="text-xs text-[var(--text-muted)]">
              Venue and format start from your last session; you can change them on the next screen. If the day already
              has sets, it opens them.
            </p>
            <button type="submit" className={primaryBtn}>
              Continue
            </button>
          </form>
        </Sheet>
      )}
    </section>
  );
}
