"use client";

import { useMemo, useState } from "react";

export type HeatDay = { date: string; sets: number; volume: number; padel: boolean; future: boolean };

// Sequential steel-blue ramp (light → dark) for gym volume; padel uses the brand green.
const GYM_RAMP = ["#B9C7CF", "#8DA3B0", "#6A8595", "#4E6877"];
const PADEL = "#5E8365";
const DAY_LABELS = ["Mon", "", "Wed", "", "Fri", "", "Sun"];

function parse(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export default function ConsistencyHeatmap({ days, weeks }: { days: HeatDay[]; weeks: number }) {
  const [active, setActive] = useState<HeatDay | null>(null);

  // Quartile thresholds over gym days in view, so shading adapts to the window.
  const thresholds = useMemo(() => {
    const vols = days.filter((d) => d.sets > 0).map((d) => d.volume).sort((a, b) => a - b);
    if (vols.length === 0) return [0, 0, 0];
    const q = (p: number) => vols[Math.min(vols.length - 1, Math.floor(p * vols.length))];
    return [q(0.25), q(0.5), q(0.75)];
  }, [days]);

  function gymColor(d: HeatDay) {
    const step = thresholds.filter((t) => d.volume > t).length;
    return GYM_RAMP[step];
  }

  const columns = Array.from({ length: weeks }, (_, w) => days.slice(w * 7, w * 7 + 7));
  const monthLabels = columns.map((col, i) => {
    const firstOfMonth = col.find((d) => d.date.endsWith("-01"));
    if (i === 0 || firstOfMonth) {
      return parse((firstOfMonth ?? col[0]).date).toLocaleDateString("en-US", { month: "short" });
    }
    return "";
  });
  const weeklyCounts = columns.map((col) => col.filter((d) => !d.future && (d.sets > 0 || d.padel)).length);

  const gymDays = days.filter((d) => d.sets > 0).length;
  const padelDays = days.filter((d) => d.padel).length;

  const gridStyle = { gridTemplateColumns: `1.75rem repeat(${weeks}, minmax(0, 1fr))` };

  return (
    <section className="bg-[var(--surface)] rounded-[20px] border border-[var(--border)] p-5 sm:p-6">
      <div className="flex items-start justify-between mb-4 flex-wrap gap-3">
        <div>
          <h2 className="font-heading font-bold text-sm text-[var(--text)] tracking-tight">Consistency</h2>
          <p className="text-[11px] text-[var(--text-muted)] mt-0.5">
            Last {weeks} weeks · {gymDays} gym days · {padelDays} padel days
          </p>
        </div>
        <div className="flex items-center gap-3 flex-wrap">
          <Legend swatch={<span className="flex gap-px">{GYM_RAMP.map((c) => <span key={c} className="w-2 h-3 first:rounded-l-[3px] last:rounded-r-[3px]" style={{ background: c }} />)}</span>} label="Gym (by volume)" />
          <Legend swatch={<span className="w-3 h-3 rounded-[3px]" style={{ background: PADEL }} />} label="Padel" />
          <Legend
            swatch={<span className="w-3 h-3 rounded-[3px]" style={{ background: `linear-gradient(135deg, ${GYM_RAMP[3]} 50%, ${PADEL} 50%)` }} />}
            label="Both"
          />
        </div>
      </div>

      {/* Month labels */}
      <div className="grid gap-[3px] mb-1" style={gridStyle}>
        <span />
        {monthLabels.map((m, i) => (
          <span key={i} className="text-[9px] text-[var(--text-muted)] whitespace-nowrap overflow-visible">
            {m}
          </span>
        ))}
      </div>

      {/* Grid: rows = weekdays, columns = weeks */}
      <div className="grid gap-[3px]" style={{ ...gridStyle, gridTemplateRows: "repeat(7, auto)", gridAutoFlow: "column" }}>
        {DAY_LABELS.map((l, i) => (
          <span key={`l${i}`} className="text-[9px] text-[var(--text-muted)] leading-none self-center">
            {l}
          </span>
        ))}
        {days.map((d) => {
          const gym = d.sets > 0;
          const style =
            gym && d.padel
              ? { background: `linear-gradient(135deg, ${gymColor(d)} 50%, ${PADEL} 50%)` }
              : gym
                ? { background: gymColor(d) }
                : d.padel
                  ? { background: PADEL }
                  : undefined;
          return (
            <button
              key={d.date}
              type="button"
              disabled={d.future}
              onMouseEnter={() => setActive(d)}
              onFocus={() => setActive(d)}
              onClick={() => setActive(d)}
              aria-label={describe(d)}
              className={`aspect-square rounded-[3px] sm:rounded-[4px] transition-[outline] duration-200 ${
                d.future
                  ? "opacity-0 pointer-events-none"
                  : style
                    ? ""
                    : "bg-[var(--surface-alt)]"
              } ${active?.date === d.date ? "outline-2 outline-offset-1 outline-[var(--text)]" : ""}`}
              style={style}
            />
          );
        })}
      </div>

      {/* Weekly active-day counts */}
      <div className="grid gap-[3px] mt-1.5" style={gridStyle}>
        <span className="text-[9px] text-[var(--text-muted)] leading-none">/wk</span>
        {weeklyCounts.map((c, i) => (
          <span key={i} className={`text-[9px] font-mono text-center leading-none ${c === 0 ? "text-[var(--text-muted)]/40" : "text-[var(--text-muted)]"}`}>
            {c}
          </span>
        ))}
      </div>

      <p className="text-xs text-[var(--text-muted)] mt-4 min-h-4 font-mono" aria-live="polite">
        {active ? describe(active) : "Hover or tap a day for details."}
      </p>
    </section>
  );
}

function describe(d: HeatDay): string {
  const label = parse(d.date).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
  const parts = [];
  if (d.sets > 0) parts.push(`Gym · ${d.sets} sets${d.volume > 0 ? ` · ${Math.round(d.volume).toLocaleString("en-US")} kg` : ""}`);
  if (d.padel) parts.push("Padel");
  return `${label} — ${parts.length ? parts.join(" + ") : "Rest"}`;
}

function Legend({ swatch, label }: { swatch: React.ReactNode; label: string }) {
  return (
    <span className="flex items-center gap-1.5">
      {swatch}
      <span className="text-[11px] text-[var(--text-muted)]">{label}</span>
    </span>
  );
}
