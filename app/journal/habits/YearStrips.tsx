"use client";

import { describeValue, fmtDate, type ValueType } from "@/lib/habits";

const ALPHA = [0, 0.3, 0.52, 0.76, 1];

/**
 * One GitHub-style strip per year (Monday-first weeks as columns). The server sends one char per day
 * ('.' = not logged, '0'..'4' = level) so thousands of cells cost a few KB instead of a big HTML payload.
 */
export default function YearStrips({
  habitKey,
  type,
  rgb,
  today,
  years,
}: {
  habitKey: string;
  type: ValueType;
  rgb: string;
  today: string;
  years: { year: number; levels: string; metric: string }[];
}) {
  // Level back to a value for the tooltip: counts are 0..4, scaled/binary are quarter steps.
  const valueOf = (lvl: number) => (type === "count" ? lvl : lvl / 4);

  return (
    <div className="flex flex-col gap-4">
      {years.map(({ year, levels, metric }) => {
        const offset = (new Date(year, 0, 1).getDay() + 6) % 7;
        const cells: React.ReactNode[] = Array.from({ length: offset }, (_, k) => <div key={`p${k}`} />);
        for (let i = 0; i < levels.length; i++) {
          const d = new Date(year, 0, 1 + i);
          const ds = `${year}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
          const ch = levels[i];
          if (ds > today) {
            cells.push(<div key={i} />);
            continue;
          }
          const lvl = ch === "." ? -1 : Number(ch);
          cells.push(
            <div
              key={i}
              data-tip={`${fmtDate(ds, { weekday: true })} · ${lvl < 0 ? "not logged" : describeValue(habitKey, type, valueOf(lvl))}`}
              className="aspect-square rounded-[2px]"
              style={
                lvl < 0
                  ? { boxShadow: "inset 0 0 0 1px #E3D9CE" }
                  : { backgroundColor: lvl === 0 ? "#E9E1D6" : `rgba(${rgb},${ALPHA[lvl]})` }
              }
            />,
          );
        }
        return (
          <div key={year}>
            <div className="flex items-baseline justify-between mb-1.5">
              <span className="text-[11px] font-mono font-medium text-[var(--text)]">{year}</span>
              {metric && <span className="text-[10px] font-mono text-[var(--text-muted)]">{metric}</span>}
            </div>
            <div
              className="grid gap-[2px]"
              style={{ gridTemplateRows: "repeat(7, auto)", gridAutoFlow: "column", gridAutoColumns: "minmax(0, 1fr)" }}
            >
              {cells}
            </div>
          </div>
        );
      })}
      <p className="text-[11px] text-[var(--text-muted)]">
        Each column is a week, Monday on top. Hollow squares are days that slipped through the logbook.
      </p>
    </div>
  );
}
