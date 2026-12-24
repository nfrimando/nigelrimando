"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Bucket } from "@/lib/padel-core";

const tickStyle = { fontSize: 10, fill: "#66707A", fontFamily: "var(--font-mono, monospace)" };
const ACCENT = "#4E6877";

function parseKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d ?? 1);
}

function bucketLabel(key: string, period: "week" | "month"): string {
  const d = parseKey(key);
  return period === "month"
    ? d.toLocaleDateString("en-US", { month: "short", year: "numeric" })
    : `Week of ${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}`;
}

function FormTooltip({
  active,
  payload,
  period,
}: {
  active?: boolean;
  payload?: { payload: Bucket }[];
  period: "week" | "month";
}) {
  if (!active || !payload?.length) return null;
  const b = payload[0].payload;
  return (
    <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[10px] px-3 py-2 shadow-sm">
      <p className="text-[11px] text-[var(--text-muted)] font-mono">{bucketLabel(b.key, period)}</p>
      {b.sets ? (
        <>
          <p className="text-sm font-bold text-[var(--text)] font-mono mt-0.5">{Math.round((b.winRate ?? 0) * 100)}% won</p>
          <p className="text-[11px] text-[var(--text-muted)] font-mono">
            {b.wins}W – {b.sets - b.wins}L · {b.sets} sets
          </p>
        </>
      ) : (
        <p className="text-[11px] text-[var(--text-muted)] font-mono mt-0.5">No padel</p>
      )}
    </div>
  );
}

export default function FormChart({ data, period }: { data: Bucket[]; period: "week" | "month" }) {
  // Month ticks: label January with the year, other months short; weeks: label the first week of each month.
  const tick = (key: string, i: number) => {
    const d = parseKey(key);
    if (period === "month") {
      return d.getMonth() === 0 || i === 0
        ? d.toLocaleDateString("en-US", { month: "short", year: "2-digit" }).replace(" ", " ’")
        : d.toLocaleDateString("en-US", { month: "short" });
    }
    const prev = i > 0 ? parseKey(data[i - 1].key) : null;
    return !prev || prev.getMonth() !== d.getMonth() ? d.toLocaleDateString("en-US", { month: "short" }) : "";
  };

  const xAxis = (
    <XAxis
      dataKey="key"
      tickFormatter={tick}
      // Months: let recharts drop labels that would collide on narrow screens. Weeks: tick() picks month starts.
      interval={period === "month" ? "preserveStartEnd" : 0}
      minTickGap={6}
      tick={tickStyle}
      axisLine={false}
      tickLine={false}
    />
  );

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="text-[11px] text-[var(--text-muted)] mb-2">Win rate, share of sets won</p>
        <ResponsiveContainer width="100%" height={180}>
          <LineChart data={data} margin={{ top: 8, right: 8, left: 0, bottom: 0 }}>
            <CartesianGrid stroke="#E5DDD6" strokeDasharray="3 3" vertical={false} />
            {xAxis}
            <YAxis
              domain={[0, 1]}
              ticks={[0, 0.25, 0.5, 0.75, 1]}
              tickFormatter={(v) => `${Math.round(v * 100)}%`}
              tick={tickStyle}
              axisLine={false}
              tickLine={false}
              width={40}
            />
            <ReferenceLine y={0.5} stroke="#66707A" strokeDasharray="4 4" strokeOpacity={0.6} />
            <Tooltip content={<FormTooltip period={period} />} cursor={{ stroke: "#D8CFC6" }} />
            <Line
              type="monotone"
              dataKey="winRate"
              stroke={ACCENT}
              strokeWidth={2}
              connectNulls
              dot={{ r: 3.5, fill: ACCENT, stroke: "#FFFFFF", strokeWidth: 2 }}
              activeDot={{ r: 5, fill: ACCENT, stroke: "#FFFFFF", strokeWidth: 2 }}
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div>
        <p className="text-[11px] text-[var(--text-muted)] mb-2">Sets played</p>
        <ResponsiveContainer width="100%" height={110}>
          <BarChart data={data} margin={{ top: 4, right: 8, left: 0, bottom: 0 }} barCategoryGap={2}>
            <CartesianGrid stroke="#E5DDD6" strokeDasharray="3 3" vertical={false} />
            {xAxis}
            <YAxis tick={tickStyle} axisLine={false} tickLine={false} width={40} allowDecimals={false} />
            <Tooltip content={<FormTooltip period={period} />} cursor={{ fill: "#EFE8DF", opacity: 0.6 }} />
            <Bar dataKey="sets" fill={ACCENT} radius={[4, 4, 0, 0]} maxBarSize={22} isAnimationActive={false} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
