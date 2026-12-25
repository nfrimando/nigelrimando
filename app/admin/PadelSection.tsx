"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import type { PadelDaySummary, PickerPerson } from "@/lib/padel";
import {
  Card,
  Combobox,
  EmptyState,
  Fab,
  Field,
  List,
  ListRow,
  PageHeader,
  Pager,
  Sheet,
  Skeleton,
  formatDay,
  iconBtn,
  inputClass,
  primaryBtn,
  relativeDay,
  todayPH,
} from "@/app/admin/ui";
import { Avatar } from "@/app/admin/people-ui";

const nameOf = (p: { name: string; nickname: string | null }) => p.nickname || p.name;

function PlayerOption({ p }: { p: PickerPerson }) {
  return (
    <div className="flex items-center gap-2.5 px-3 py-2">
      <Avatar name={nameOf(p)} imageUrl={p.imageUrl} size={30} />
      <span className="flex-1 min-w-0">
        <span className="block text-sm text-[var(--text)] truncate">
          {nameOf(p)}
          {p.nickname && p.nickname !== p.name && <span className="text-[var(--text-muted)]"> · {p.name}</span>}
        </span>
        <span className="block text-[11px] text-[var(--text-muted)]">
          {p.sets} sets · {p.partnerSets} as partner{p.lastDate ? ` · last ${formatDay(p.lastDate)}` : ""}
        </span>
      </span>
    </div>
  );
}

function sideText(d: PadelDaySummary) {
  if (d.partnerSets == null) return null;
  if (d.partnerSets === d.sets) return "partner";
  if (d.partnerSets === 0) return "opponent";
  return `partner ${d.partnerSets} · opp ${d.sets - d.partnerSets}`;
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
  const [loaded, setLoaded] = useState(false);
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
      setLoaded(true);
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
    <section>
      <PageHeader
        title="Padel"
        subtitle={personId ? undefined : "Days played, newest first"}
        busy={fetching && loaded}
        actions={
          <button onClick={() => setShowNew(true)} className={`${primaryBtn} hidden md:inline-flex`}>
            + Log a day
          </button>
        }
      />

      <div className="mb-4">
        {personId ? (
          <Card className="flex items-center gap-3 px-4 py-3 !border-[var(--accent)]/40 !bg-[var(--accent)]/[0.04]">
            {person && <Avatar name={nameOf(person)} imageUrl={person.imageUrl} size={34} />}
            <div className="flex-1 min-w-0">
              <p className="text-sm font-medium text-[var(--text)] truncate">Days with {person ? nameOf(person) : `#${personId}`}</p>
              {person && (
                <p className="text-[11px] text-[var(--text-muted)]">
                  {person.sets} sets · {person.partnerSets} as my partner · {person.sets - person.partnerSets} against
                </p>
              )}
            </div>
            <button onClick={() => setPerson(null)} className={iconBtn} aria-label="Clear player filter">
              ✕
            </button>
          </Card>
        ) : (
          <Combobox
            items={people}
            itemKey={(p) => p.id}
            itemText={(p) => `${p.name} ${p.nickname ?? ""}`}
            renderItem={(p) => <PlayerOption p={p} />}
            onPick={(p) => setPerson(p.id)}
            placeholder="Find days with a player…"
            label="Search player"
            emptyText="No player matches."
          />
        )}
      </div>

      {!loaded ? (
        <Skeleton rows={6} />
      ) : days.length === 0 ? (
        <Card>
          <EmptyState
            title={personId ? "No days with this player." : "No padel yet."}
            action={
              !personId && (
                <button onClick={() => setShowNew(true)} className={primaryBtn}>
                  + Log a day
                </button>
              )
            }
          />
        </Card>
      ) : (
        <List>
          {days.map((d) => {
            const losses = d.sets - d.wins;
            const side = sideText(d);
            return (
              <ListRow
                key={d.date}
                href={`/admin/padel/${d.date}`}
                leading={
                  <span className="w-10 h-10 rounded-[12px] bg-[var(--surface-alt)] flex flex-col items-center justify-center leading-none">
                    <span className="text-[9px] uppercase tracking-wide text-[var(--text-muted)]">
                      {new Date(d.date + "T00:00:00").toLocaleDateString("en-US", { month: "short" })}
                    </span>
                    <span className="font-mono text-sm font-semibold text-[var(--text)]">{Number(d.date.slice(8))}</span>
                  </span>
                }
                title={
                  <>
                    {relativeDay(d.date)}
                    <span className="font-normal text-[var(--text-muted)]"> · {d.venues.join(" · ") || "No venue"}</span>
                  </>
                }
                meta={
                  <>
                    {d.matches} {d.matches === 1 ? "match" : "matches"} · {d.sets} {d.sets === 1 ? "set" : "sets"}
                    {d.types.includes("competitive") && <span className="text-[var(--accent)]"> · Competitive</span>}
                    {side && ` · ${side}`}
                    {d.hasVideo && <span className="text-[var(--accent)]"> · ▶ video</span>}
                  </>
                }
                trailing={
                  <span className="font-mono text-xs tabular-nums">
                    <span className="text-[var(--success)]">{d.wins}W</span>
                    <span className="text-[var(--text-muted)]"> – </span>
                    <span className="text-[var(--warm)]">{losses}L</span>
                  </span>
                }
              />
            );
          })}
        </List>
      )}

      <Pager page={page} totalPages={totalPages} onPage={load} busy={fetching} />

      <Fab onClick={() => setShowNew(true)} label="Log a padel day" />

      {showNew && (
        <Sheet
          title="Log a padel day"
          onClose={() => setShowNew(false)}
          footer={
            <button type="submit" form="padel-new-day" className={`${primaryBtn} w-full`}>
              Continue
            </button>
          }
        >
          <form
            id="padel-new-day"
            className="flex flex-col gap-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (newDate) router.push(`/admin/padel/${newDate}`);
            }}
          >
            <Field
              label="Date"
              hint="Venue and format start from your last session; you can change them on the next screen. If the day already has sets, it opens them."
            >
              <input type="date" value={newDate} onChange={(e) => setNewDate(e.target.value)} className={inputClass} required />
            </Field>
          </form>
        </Sheet>
      )}
    </section>
  );
}
