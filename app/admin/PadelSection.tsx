"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { PadelDaySummary } from "@/lib/padel";
import { Sheet, Spinner, formatDay, inputClass, labelClass, primaryBtn, secondaryBtn, todayPH } from "@/app/admin/ui";

export default function PadelSection() {
  const router = useRouter();
  const [days, setDays] = useState<PadelDaySummary[]>([]);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [fetching, setFetching] = useState(true);
  const [showNew, setShowNew] = useState(false);
  const [newDate, setNewDate] = useState(todayPH);

  async function fetchPage(p: number) {
    const res = await fetch(`/api/admin/padel/days?page=${p}`);
    if (res.ok) {
      const json = await res.json();
      setDays(json.data);
      setTotalPages(json.totalPages);
      setPage(p);
    }
    setFetching(false);
  }

  function load(p: number) {
    setFetching(true);
    fetchPage(p);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-mount; state is set after the await
    fetchPage(1);
  }, []);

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
                  {d.hasVideo && <span className="px-1 text-[var(--accent)]">▶ video</span>}
                </div>
              </Link>
            </li>
          );
        })}
        {!fetching && days.length === 0 && (
          <li className="text-sm text-[var(--text-muted)] py-8 text-center">No padel yet.</li>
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
