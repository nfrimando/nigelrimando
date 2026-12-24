"use client";

import { useState } from "react";
import type { SessionDay, SessionMatch } from "@/lib/padel-core";
import { Avatar } from "./PeopleBoard";

function dayLabel(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** `query` is the page's filter as a query string; the parent re-keys this component when it changes. */
export default function Sessions({
  initial,
  initialHasMore,
  query,
}: {
  initial: SessionDay[];
  initialHasMore: boolean;
  query: string;
}) {
  const [days, setDays] = useState(initial);
  const [hasMore, setHasMore] = useState(initialHasMore);
  const [videoOnly, setVideoOnly] = useState(false);
  const [loading, setLoading] = useState(false);

  async function fetchDays(opts: { before?: string; video: boolean; append: boolean }) {
    setLoading(true);
    const qs = new URLSearchParams(query);
    if (opts.before) qs.set("before", opts.before);
    if (opts.video) qs.set("video", "1");
    try {
      const res = await fetch(`/api/journal/padel/days?${qs}`);
      if (!res.ok) return;
      const json: { days: SessionDay[]; hasMore: boolean } = await res.json();
      setDays((prev) => (opts.append ? [...prev, ...json.days] : json.days));
      setHasMore(json.hasMore);
    } finally {
      setLoading(false);
    }
  }

  function toggleVideo() {
    const next = !videoOnly;
    setVideoOnly(next);
    fetchDays({ video: next, append: false });
  }

  return (
    <section>
      <div className="flex items-baseline justify-between gap-3 mb-4 flex-wrap">
        <h2 className="font-heading font-bold text-sm text-[var(--text)] tracking-tight">Sessions &amp; videos</h2>
        <label className="inline-flex items-center gap-2 text-xs text-[var(--text-muted)] cursor-pointer select-none">
          <input type="checkbox" checked={videoOnly} onChange={toggleVideo} className="accent-[var(--accent)] w-4 h-4" />
          Only days with video
        </label>
      </div>

      <div className={`flex flex-col gap-3 transition-opacity duration-200 ${loading && !hasMore ? "opacity-60" : ""}`}>
        {days.map((d) => {
          const sets = d.matches.flatMap((m) => m.sets);
          const wins = sets.filter((s) => s.gamesWon > s.gamesLost).length;
          return (
            <article key={d.date} className="bg-[var(--surface)] rounded-[20px] border border-[var(--border)] p-4 sm:p-5">
              <header className="flex items-start justify-between gap-3 mb-3">
                <div className="min-w-0">
                  <h3 className="font-heading font-bold text-[15px] text-[var(--text)] tracking-tight">{dayLabel(d.date)}</h3>
                  {d.venues.length > 0 && <p className="text-xs text-[var(--text-muted)] mt-0.5 truncate">{d.venues.join(" · ")}</p>}
                </div>
                <span className="font-mono text-xs shrink-0 mt-0.5">
                  <span className="text-[var(--success)]">{wins}W</span>
                  <span className="text-[var(--text-muted)]"> – </span>
                  <span className="text-[var(--warm)]">{sets.length - wins}L</span>
                </span>
              </header>
              <ul className="flex flex-col">
                {d.matches.map((m) => (
                  <MatchLine key={m.id} match={m} />
                ))}
              </ul>
            </article>
          );
        })}
        {days.length === 0 && !loading && (
          <p className="text-sm text-[var(--text-muted)] py-6 text-center">No sessions to show.</p>
        )}
      </div>

      {hasMore && (
        <button
          onClick={() => fetchDays({ before: days[days.length - 1]?.date, video: videoOnly, append: true })}
          disabled={loading}
          className="mt-4 w-full min-h-11 rounded-[14px] bg-[var(--surface-alt)] text-sm font-medium text-[var(--text-muted)] hover:text-[var(--text)] transition-colors duration-200 disabled:opacity-50"
        >
          {loading ? "Loading…" : "Load more"}
        </button>
      )}
    </section>
  );
}

function MatchLine({ match }: { match: SessionMatch }) {
  const [a, b] = match.opponents;
  return (
    <li className="py-2.5 border-t border-[var(--border)] first:border-t-0 first:pt-0 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-4">
      <div className="flex items-center gap-2 min-w-0 flex-1">
        <Avatar person={match.partner} size={24} />
        <p className="text-sm text-[var(--text)] min-w-0 truncate">
          <span className="text-[var(--text-muted)]">w/</span> {match.partner.name}{" "}
          <span className="text-[var(--text-muted)]">vs</span> {a.name} &amp; {b.name}
        </p>
        {match.type === "competitive" && (
          <span className="shrink-0 text-[10px] font-medium uppercase tracking-wide rounded-full px-2 py-0.5 border border-[var(--accent)]/30 text-[var(--accent)]">
            Comp
          </span>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5 sm:justify-end">
        {match.sets.map((s) => {
          const won = s.gamesWon > s.gamesLost;
          const cls = `inline-flex items-center gap-1 font-mono text-xs rounded-[8px] px-2 py-1 border ${
            won
              ? "text-[var(--success)] border-[var(--success)]/30 bg-[var(--success)]/5"
              : "text-[var(--warm)] border-[var(--warm)]/30 bg-[var(--warm)]/5"
          }`;
          const label = `${s.gamesWon}–${s.gamesLost}`;
          return s.videoUrl ? (
            <a
              key={s.id}
              href={s.videoUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={`${cls} hover:border-[var(--accent)]`}
              aria-label={`Watch set ${label}`}
            >
              {label} <span className="text-[var(--accent)]">▶</span>
            </a>
          ) : (
            <span key={s.id} className={cls}>
              {label}
            </span>
          );
        })}
      </div>
    </li>
  );
}
