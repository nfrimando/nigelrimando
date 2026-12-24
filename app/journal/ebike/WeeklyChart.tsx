"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { WeekStat } from "@/lib/transports";
import { formatMinutes, parseDate } from "@/lib/transports";

const tickStyle = { fontSize: 10, fill: "#66707A", fontFamily: "var(--font-mono, monospace)" };
const ACCENT = "#4E6877";

function weekLabel(key: string): string {
  return `Week of ${parseDate(key).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}`;
}

function WeekTooltip({ active, payload }: { active?: boolean; payload?: { payload: WeekStat }[] }) {
  if (!active || !payload?.length) return null;
  const w = payload[0].payload;
  return (
    <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[10px] px-3 py-2 shadow-sm">
      <p className="text-[11px] text-[var(--text-muted)] font-mono">{weekLabel(w.week)}</p>
      {w.rides ? (
        <>
          <p className="text-sm font-bold text-[var(--text)] font-mono mt-0.5">{formatMinutes(w.minutes) ?? "0m"} riding</p>
          <p className="text-[11px] text-[var(--text-muted)] font-mono">
            {w.rides} ride{w.rides === 1 ? "" : "s"} · {w.days} day{w.days === 1 ? "" : "s"}
          </p>
        </>
      ) : (
        <p className="text-[11px] text-[var(--text-muted)] font-mono mt-0.5">No rides</p>
      )}
    </div>
  );
}

/** Riding minutes per week (Mon-start). One series, so no legend. */
export default function WeeklyChart({ data }: { data: WeekStat[] }) {
  const monthTicks = data
    .filter((w, i) => i === 0 || w.week.slice(5, 7) !== data[i - 1].week.slice(5, 7))
    .map((w) => w.week);
  const every = Math.max(1, Math.ceil(monthTicks.length / 8));
  const ticks = monthTicks.filter((_, i) => i % every === 0);

  return (
    <div className="h-48 -ml-2">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 4, right: 4, bottom: 0, left: 0 }} barCategoryGap={data.length > 30 ? 1 : 2}>
          <CartesianGrid vertical={false} stroke="var(--border)" strokeDasharray="0" />
          <XAxis
            dataKey="week"
            ticks={ticks}
            tickFormatter={(k: string) => parseDate(k).toLocaleDateString("en-US", { month: "short" })}
            tick={tickStyle}
            axisLine={false}
            tickLine={false}
            interval={0}
          />
          <YAxis
            tick={tickStyle}
            axisLine={false}
            tickLine={false}
            width={36}
            tickFormatter={(m: number) => (m >= 60 ? `${Math.round(m / 60)}h` : `${m}m`)}
          />
          <Tooltip content={<WeekTooltip />} cursor={{ fill: "var(--surface-alt)" }} />
          <Bar dataKey="minutes" fill={ACCENT} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
