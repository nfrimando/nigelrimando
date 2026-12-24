"use client";

import { useState } from "react";
import type { PublicPerson } from "@/lib/padel-core";

export type BoardRow = PublicPerson & {
  sets: number;
  wins: number;
  losses: number;
  winRate: number;
  recent: { date: string; score: string; won: boolean; videoUrl: string | null }[];
};

type Mode = "partners" | "rivals";
type Sort = "most" | "rate";

const SORTS: Record<Mode, { most: string; rate: string }> = {
  partners: { most: "Most played", rate: "Best together" },
  rivals: { most: "Most faced", rate: "Toughest" },
};

function shortDate(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
}

export function Avatar({ person, size = 32 }: { person: PublicPerson; size?: number }) {
  if (person.imageUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={person.imageUrl}
        alt=""
        width={size}
        height={size}
        className="rounded-full object-cover shrink-0 bg-[var(--surface-alt)]"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      aria-hidden
      className="rounded-full shrink-0 bg-[var(--surface-alt)] text-[var(--text-muted)] font-medium inline-flex items-center justify-center"
      style={{ width: size, height: size, fontSize: size * 0.4 }}
    >
      {person.name.charAt(0).toUpperCase()}
    </span>
  );
}

export default function PeopleBoard({
  partners,
  rivals,
  overallRate,
  minSets,
}: {
  partners: BoardRow[];
  rivals: BoardRow[];
  overallRate: number;
  minSets: number;
}) {
  const [mode, setMode] = useState<Mode>("partners");
  const [sort, setSort] = useState<Sort>("most");
  const [open, setOpen] = useState<number | null>(null);

  const source = mode === "partners" ? partners : rivals;
  const rows =
    sort === "most"
      ? [...source].sort((a, b) => b.sets - a.sets || b.winRate - a.winRate)
      : source
          .filter((r) => r.sets >= minSets)
          .sort((a, b) => (mode === "partners" ? b.winRate - a.winRate : a.winRate - b.winRate) || b.sets - a.sets);
  const shown = rows.slice(0, 8);

  const pill = (active: boolean) =>
    `px-3 py-1.5 rounded-[10px] text-xs font-medium transition-colors duration-200 ${
      active ? "bg-[var(--surface)] text-[var(--text)] shadow-sm" : "text-[var(--text-muted)] hover:text-[var(--text)]"
    }`;

  return (
    <section className="bg-[var(--surface)] rounded-[20px] border border-[var(--border)] p-5 sm:p-6">
      <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
        <div className="inline-flex rounded-[12px] bg-[var(--surface-alt)] p-0.5">
          <button className={pill(mode === "partners")} onClick={() => { setMode("partners"); setOpen(null); }}>
            Partners
          </button>
          <button className={pill(mode === "rivals")} onClick={() => { setMode("rivals"); setOpen(null); }}>
            Rivals
          </button>
        </div>
        <div className="inline-flex gap-1">
          {(["most", "rate"] as const).map((s) => (
            <button
              key={s}
              onClick={() => { setSort(s); setOpen(null); }}
              className={`px-2.5 py-1 rounded-full text-[11px] border transition-colors duration-200 ${
                sort === s
                  ? "border-[var(--accent)] text-[var(--accent)]"
                  : "border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
            >
              {SORTS[mode][s]}
            </button>
          ))}
        </div>
      </div>

      <p className="text-[11px] text-[var(--text-muted)] mb-3">
        {mode === "partners" ? "My win rate with each partner" : "My win rate against each opponent"}
        {sort === "rate" ? `, min ${minSets} sets` : ""}. The tick marks my overall {Math.round(overallRate * 100)}%.
      </p>

      {shown.length === 0 ? (
        <p className="text-sm text-[var(--text-muted)] py-4">Not enough sets in this range yet.</p>
      ) : (
        <ul className="flex flex-col">
          {shown.map((r) => {
            const isOpen = open === r.id;
            return (
              <li key={r.id} className="border-t border-[var(--border)] first:border-t-0">
                <button
                  onClick={() => setOpen(isOpen ? null : r.id)}
                  aria-expanded={isOpen}
                  className="w-full text-left py-3 grid grid-cols-[auto_1fr_auto] items-center gap-3 group"
                >
                  <Avatar person={r} />
                  <span className="min-w-0">
                    <span className="flex items-baseline justify-between gap-2">
                      <span className="text-sm text-[var(--text)] font-medium truncate group-hover:text-[var(--accent)] transition-colors">
                        {r.name}
                      </span>
                      <span className="font-mono text-[11px] text-[var(--text-muted)] shrink-0">
                        {r.wins}W – {r.losses}L
                      </span>
                    </span>
                    <span className="relative block h-2 mt-1.5 rounded-full bg-[var(--surface-alt)]">
                      <span
                        className="absolute inset-y-0 left-0 rounded-full bg-[var(--accent)]"
                        style={{ width: `${r.winRate * 100}%` }}
                      />
                      <span
                        className="absolute -top-0.5 -bottom-0.5 w-0.5 rounded-full bg-[var(--text)]"
                        style={{ left: `calc(${overallRate * 100}% - 1px)` }}
                        aria-hidden
                      />
                    </span>
                  </span>
                  <span className="font-mono text-sm text-[var(--text)] w-11 text-right">{Math.round(r.winRate * 100)}%</span>
                </button>
                {isOpen && (
                  <div className="pb-3 pl-11">
                    <p className="text-[11px] text-[var(--text-muted)] mb-1.5">
                      {r.sets} sets {mode === "partners" ? "together" : "against"}. Latest:
                    </p>
                    <ul className="flex flex-wrap gap-1.5">
                      {[...r.recent].reverse().map((s, i) => {
                        const chip = (
                          <>
                            <span className={s.won ? "text-[var(--success)]" : "text-[var(--warm)]"}>{s.score.replace("-", "–")}</span>
                            <span className="text-[var(--text-muted)]">{shortDate(s.date)}</span>
                            {s.videoUrl && <span className="text-[var(--accent)]">▶</span>}
                          </>
                        );
                        const cls =
                          "inline-flex items-center gap-1.5 font-mono text-[11px] rounded-[8px] border border-[var(--border)] px-2 py-1";
                        return (
                          <li key={i}>
                            {s.videoUrl ? (
                              <a href={s.videoUrl} target="_blank" rel="noopener noreferrer" className={`${cls} hover:border-[var(--accent)]`}>
                                {chip}
                              </a>
                            ) : (
                              <span className={cls}>{chip}</span>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
