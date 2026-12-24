"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

export type WeekVolume = { weekStart: string; kg: number; sets: number; sessions: number };

function parse(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d);
}

const tickStyle = { fontSize: 10, fill: "#66707A", fontFamily: "var(--font-mono, monospace)" };

function VolumeTooltip({ active, payload }: { active?: boolean; payload?: { payload: WeekVolume }[] }) {
  if (!active || !payload?.length) return null;
  const w = payload[0].payload;
  const label = parse(w.weekStart).toLocaleDateString("en-US", { month: "short", day: "numeric" });
  return (
    <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[10px] px-3 py-2 shadow-sm">
      <p className="text-[11px] text-[var(--text-muted)] font-mono">Week of {label}</p>
      <p className="text-sm font-bold text-[var(--text)] font-mono mt-0.5">{w.kg.toLocaleString("en-US")} kg</p>
      <p className="text-[11px] text-[var(--text-muted)] font-mono">
        {w.sets} sets · {w.sessions} active day{w.sessions === 1 ? "" : "s"}
      </p>
    </div>
  );
}

export default function WeeklyVolumeChart({ data }: { data: WeekVolume[] }) {
  // Label the first week of each month; label the opening partial month only if it has room.
  const monthTick = (weekStart: string, i: number) => {
    const d = parse(weekStart);
    const label = d.toLocaleDateString("en-US", { month: "short" });
    if (i === 0) {
      const nextChange = data.findIndex((w, j) => j > 0 && parse(w.weekStart).getMonth() !== d.getMonth());
      return nextChange === -1 || nextChange >= 3 ? label : "";
    }
    return parse(data[i - 1].weekStart).getMonth() !== d.getMonth() ? label : "";
  };

  return (
    <ResponsiveContainer width="100%" height={200}>
      <BarChart data={data} margin={{ top: 4, right: 0, left: 0, bottom: 0 }} barCategoryGap={2}>
        <CartesianGrid stroke="#E5DDD6" strokeDasharray="3 3" vertical={false} />
        <XAxis
          dataKey="weekStart"
          tickFormatter={monthTick}
          interval={0}
          tick={tickStyle}
          axisLine={false}
          tickLine={false}
        />
        <YAxis tick={tickStyle} axisLine={false} tickLine={false} width={48} tickFormatter={(v) => Number(v).toLocaleString("en-US")} />
        <Tooltip content={<VolumeTooltip />} cursor={{ fill: "#EFE8DF", opacity: 0.6 }} />
        <Bar dataKey="kg" fill="#4E6877" radius={[4, 4, 0, 0]} maxBarSize={18} />
      </BarChart>
    </ResponsiveContainer>
  );
}
