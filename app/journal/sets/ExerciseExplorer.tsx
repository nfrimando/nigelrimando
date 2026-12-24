"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ReferenceDot,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { HistoryPoint } from "@/app/api/journal/exercise-history/route";

type Exercise = { id: number; name: string; group: string; setCount: number };
type Range = "1y" | "2y" | "all";
type Metric = "top" | "volume";

const RANGES: { label: string; value: Range }[] = [
  { label: "1Y", value: "1y" },
  { label: "2Y", value: "2y" },
  { label: "All", value: "all" },
];

const ACCENT = "#4E6877";
const GRID = "#E5DDD6";
const tickStyle = { fontSize: 10, fill: "#66707A", fontFamily: "var(--font-mono, monospace)" };

function getRangeFrom(range: Range): string | null {
  if (range === "all") return null;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
  const [y, m, d] = today.split("-");
  return `${Number(y) - (range === "2y" ? 2 : 1)}-${m}-${d}`;
}

function parse(date: string) {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function shortDate(date: string, withYear: boolean): string {
  return parse(date).toLocaleDateString("en-US", withYear ? { month: "short", year: "2-digit" } : { month: "short", day: "numeric" });
}

function fmt(v: number): string {
  return Number.isInteger(v) ? String(v) : String(Math.round(v * 10) / 10);
}

export default function ExerciseExplorer({ exercises }: { exercises: Exercise[] }) {
  const defaultId = exercises.find((e) => e.name === "Barbell Bench Press")?.id ?? exercises[0]?.id ?? null;
  const [selectedId, setSelectedId] = useState<number | null>(defaultId);
  const [range, setRange] = useState<Range>("1y");
  const [metric, setMetric] = useState<Metric>("top");
  const [result, setResult] = useState<{ key: string; loaded: boolean; points: HistoryPoint[] } | null>(null);
  const requestKey = `${selectedId}|${range}`;

  useEffect(() => {
    if (selectedId == null) return;
    let cancelled = false;
    const from = getRangeFrom(range);
    fetch(`/api/journal/exercise-history?exerciseId=${selectedId}${from ? `&from=${from}` : ""}`)
      .then((r) => r.json())
      .catch(() => null)
      .then((d) => {
        if (cancelled) return;
        const ok = Array.isArray(d?.points);
        setResult({ key: `${selectedId}|${range}`, loaded: ok ? Boolean(d.loaded) : true, points: ok ? d.points : [] });
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, range]);

  const loading = selectedId != null && result?.key !== requestKey;
  const data = !loading && result ? result : { loaded: true, points: [] as HistoryPoint[] };

  // Picker grouped by muscle, most-used groups and exercises first.
  const grouped = useMemo(() => {
    const m = new Map<string, Exercise[]>();
    for (const e of exercises) m.set(e.group, [...(m.get(e.group) ?? []), e]);
    return [...m.entries()].sort(
      (a, b) => b[1].reduce((s, e) => s + e.setCount, 0) - a[1].reduce((s, e) => s + e.setCount, 0),
    );
  }, [exercises]);

  const { loaded, points } = data;
  const series = points.map((p) => ({
    date: p.date,
    top: loaded ? p.topValue ?? 0 : p.topReps,
    reps: p.topReps,
    volume: loaded ? Math.round(p.volume) : p.volume,
    sets: p.sets,
  }));
  const withYear = range !== "1y";
  const topLabel = loaded ? "Top set" : "Best set";

  const pr = series.reduce<(typeof series)[number] | null>(
    (b, p) => (!b || p.top > b.top || (p.top === b.top && p.reps > b.reps) ? p : b),
    null,
  );
  const latest = series.at(-1);

  if (exercises.length === 0) return null;

  return (
    <section className="bg-[var(--surface)] rounded-[20px] border border-[var(--border)] p-5 sm:p-6">
      <div className="flex flex-col gap-3 mb-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="font-heading font-bold text-sm text-[var(--text)] tracking-tight">Exercise explorer</h2>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">Any exercise, session by session</p>
          </div>
          <Toggle options={RANGES} value={range} onChange={setRange} />
        </div>
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <select
            value={selectedId ?? ""}
            onChange={(e) => setSelectedId(Number(e.target.value))}
            className="text-xs font-mono text-[var(--text)] bg-[var(--surface-alt)] border border-[var(--border)] rounded-[10px] px-3 py-1.5 focus:outline-none focus:ring-1 focus:ring-[var(--accent)] min-w-0 max-w-full sm:max-w-[60%]"
            aria-label="Exercise"
          >
            {grouped.map(([group, list]) => (
              <optgroup key={group} label={group}>
                {list.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <Toggle
            options={[
              { label: topLabel, value: "top" as Metric },
              { label: loaded ? "Volume" : "Total reps", value: "volume" as Metric },
            ]}
            value={metric}
            onChange={setMetric}
          />
        </div>
      </div>

      {/* Summary */}
      {!loading && latest && pr && (
        <div className="grid grid-cols-3 gap-3 mb-4">
          <Mini label="Latest" value={loaded ? `${fmt(latest.top)} × ${fmt(latest.reps)}` : `${fmt(latest.top)} reps`} />
          <Mini label="Best" value={loaded ? `${fmt(pr.top)} × ${fmt(pr.reps)}` : `${fmt(pr.top)} reps`} />
          <Mini label="Sessions" value={String(series.length)} />
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center h-52">
          <div className="w-5 h-5 rounded-full border-2 border-[var(--border)] border-t-[var(--accent)] animate-spin" />
        </div>
      ) : series.length < 2 ? (
        <div className="flex items-center justify-center h-52">
          <p className="text-sm text-[var(--text-muted)]">
            {series.length === 0 ? "No sessions in this range." : "Need at least 2 sessions to show a trend."}
          </p>
        </div>
      ) : metric === "top" ? (
        <ResponsiveContainer width="100%" height={220}>
          <LineChart data={series} margin={{ top: 16, right: 12, left: 0, bottom: 0 }}>
            <CartesianGrid stroke={GRID} strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="date" tickFormatter={(d) => shortDate(d, withYear)} tick={tickStyle} axisLine={false} tickLine={false} minTickGap={24} />
            <YAxis tick={tickStyle} axisLine={false} tickLine={false} width={40} domain={["auto", "auto"]} tickFormatter={(v) => `${v}`} />
            <Tooltip content={<PointTooltip loaded={loaded} metric="top" />} cursor={{ stroke: GRID, strokeWidth: 1 }} />
            <Line
              type="monotone"
              dataKey="top"
              stroke={ACCENT}
              strokeWidth={2}
              dot={series.length <= 60 ? { r: 3, fill: ACCENT, stroke: ACCENT } : false}
              activeDot={{ r: 5, fill: ACCENT, stroke: "#fff", strokeWidth: 2 }}
            />
            {pr && (
              <ReferenceDot
                x={pr.date}
                y={pr.top}
                r={5}
                fill="#fff"
                stroke={ACCENT}
                strokeWidth={2}
                label={{ value: "PR", position: "top", fontSize: 10, fill: "#171A1F", fontFamily: "var(--font-mono, monospace)" }}
              />
            )}
          </LineChart>
        </ResponsiveContainer>
      ) : (
        <ResponsiveContainer width="100%" height={220}>
          <BarChart data={series} margin={{ top: 16, right: 0, left: 0, bottom: 0 }} barCategoryGap={2}>
            <CartesianGrid stroke={GRID} strokeDasharray="3 3" vertical={false} />
            <XAxis dataKey="date" tickFormatter={(d) => shortDate(d, withYear)} tick={tickStyle} axisLine={false} tickLine={false} minTickGap={24} />
            <YAxis
              tick={tickStyle}
              axisLine={false}
              tickLine={false}
              width={48}
              tickFormatter={(v) => Number(v).toLocaleString("en-US")}
            />
            <Tooltip content={<PointTooltip loaded={loaded} metric="volume" />} cursor={{ fill: "#EFE8DF", opacity: 0.6 }} />
            <Bar dataKey="volume" fill={ACCENT} radius={[4, 4, 0, 0]} maxBarSize={16} />
          </BarChart>
        </ResponsiveContainer>
      )}

      {series.length >= 2 && !loading && (
        <p className="text-[11px] text-[var(--text-muted)] font-mono mt-3 text-center">
          {metric === "top"
            ? loaded
              ? "Heaviest set each session (kg)"
              : "Most reps in a single set each session"
            : loaded
              ? "Load × reps summed per session (kg)"
              : "Total reps per session"}
        </p>
      )}
    </section>
  );
}

function PointTooltip({
  active,
  payload,
  loaded,
  metric,
}: {
  active?: boolean;
  payload?: { payload: { date: string; top: number; reps: number; volume: number; sets: number } }[];
  loaded: boolean;
  metric: Metric;
}) {
  if (!active || !payload?.length) return null;
  const p = payload[0].payload;
  return (
    <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[10px] px-3 py-2 shadow-sm">
      <p className="text-[11px] text-[var(--text-muted)] font-mono">
        {parse(p.date).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })}
      </p>
      <p className="text-sm font-bold text-[var(--text)] font-mono mt-0.5">
        {metric === "top"
          ? loaded
            ? `${fmt(p.top)} kg × ${fmt(p.reps)}`
            : `${fmt(p.top)} reps`
          : loaded
            ? `${Math.round(p.volume).toLocaleString("en-US")} kg`
            : `${fmt(p.volume)} reps`}
      </p>
      <p className="text-[11px] text-[var(--text-muted)] font-mono">{p.sets} sets</p>
    </div>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div className="bg-[var(--surface-alt)] rounded-[14px] px-3 py-2.5">
      <p className="text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-widest">{label}</p>
      <p className="font-mono text-sm text-[var(--text)] mt-1 truncate">{value}</p>
    </div>
  );
}

function Toggle<T extends string>({
  options,
  value,
  onChange,
}: {
  options: { label: string; value: T }[];
  value: T;
  onChange: (v: T) => void;
}) {
  return (
    <div className="flex items-center bg-[var(--surface-alt)] border border-[var(--border)] rounded-[10px] p-0.5 shrink-0">
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={`text-[11px] font-mono px-2.5 py-1 rounded-[8px] transition-colors duration-200 ${
            value === o.value ? "bg-[var(--surface)] text-[var(--text)] shadow-sm" : "text-[var(--text-muted)] hover:text-[var(--text)]"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
