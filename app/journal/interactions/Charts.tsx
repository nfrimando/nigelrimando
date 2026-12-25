"use client";

import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import {
  CATEGORY_COLOR,
  CATEGORY_LABEL,
  CATEGORY_ORDER,
  monthLabel,
  type CircleMonth,
  type MonthCategoryRow,
} from "@/lib/interactions-stats";
import type { LabelCategory } from "@/lib/people";

const tickStyle = { fontSize: 10, fill: "#66707A", fontFamily: "var(--font-mono, monospace)" };
const ACCENT = "#4E6877";
const WARM = "#8B6C61";

function TipBox({ children }: { children: React.ReactNode }) {
  return <div className="bg-[var(--surface)] border border-[var(--border)] rounded-[10px] px-3 py-2 shadow-sm min-w-40">{children}</div>;
}

function Dot({ color }: { color: string }) {
  return <span className="inline-block w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: color }} />;
}

/** Categories present anywhere in the data, in the fixed colour order. */
function presentCategories(data: MonthCategoryRow[]): LabelCategory[] {
  return CATEGORY_ORDER.filter((c) => data.some((r) => (r[c] ?? 0) > 0));
}

/** Dashed marker where logging switched from top 5 a day to everyone. */
function switchLine(month: string | null) {
  if (!month) return null;
  return (
    <ReferenceLine
      x={month}
      stroke="#66707A"
      strokeDasharray="4 3"
      strokeWidth={1.5}
      ifOverflow="visible"
      label={{ value: "logging everyone →", position: "top", fontSize: 10, fill: "#66707A", dx: 40 }}
    />
  );
}

export function CategoryLegend({ categories }: { categories: LabelCategory[] }) {
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1.5">
      {categories.map((c) => (
        <span key={c} className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
          <Dot color={CATEGORY_COLOR[c]} />
          {CATEGORY_LABEL[c]}
        </span>
      ))}
    </div>
  );
}

export function MonthlyCategoryChart({ data, switchMonth }: { data: MonthCategoryRow[]; switchMonth: string | null }) {
  // Share by default: raw counts jump when logging switched to everyone.
  const [mode, setMode] = useState<"count" | "share">("share");
  const cats = presentCategories(data);
  const chartData =
    mode === "count"
      ? data
      : data.map((r) => {
          const out: MonthCategoryRow = { month: r.month, total: r.total };
          for (const c of cats) out[c] = r.total ? ((r[c] ?? 0) / r.total) * 100 : 0;
          return out;
        });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between flex-wrap gap-2">
        <CategoryLegend categories={cats} />
        <div className="inline-flex rounded-[10px] bg-[var(--surface-alt)] p-0.5" role="tablist">
          {(["share", "count"] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => setMode(m)}
              className={`px-2.5 h-7 rounded-[8px] text-[11px] font-medium transition-colors duration-200 ${
                mode === m ? "bg-[var(--surface)] text-[var(--text)] shadow-sm" : "text-[var(--text-muted)] hover:text-[var(--text)]"
              }`}
            >
              {m === "count" ? "Count" : "Share"}
            </button>
          ))}
        </div>
      </div>
      <div className="h-56 -ml-2">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} barCategoryGap={1} margin={{ top: 18 }}>
            <CartesianGrid vertical={false} stroke="#EFE8DF" />
            <XAxis dataKey="month" tickFormatter={(m: string) => monthLabel(m, true)} tick={tickStyle} tickLine={false} axisLine={false} minTickGap={24} />
            <YAxis
              tick={tickStyle}
              tickLine={false}
              axisLine={false}
              width={36}
              domain={mode === "share" ? [0, 100] : [0, "auto"]}
              ticks={mode === "share" ? [0, 25, 50, 75, 100] : undefined}
              allowDataOverflow={mode === "share"}
              tickFormatter={(v: number) => (mode === "share" ? `${v}%` : String(v))}
            />
            <Tooltip
              cursor={{ fill: "rgba(78,104,119,0.06)" }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const row = data.find((r) => r.month === (payload[0].payload as MonthCategoryRow).month)!;
                return (
                  <TipBox>
                    <p className="text-[11px] text-[var(--text-muted)] font-mono">{monthLabel(row.month)}</p>
                    <p className="text-sm font-bold text-[var(--text)] font-mono mt-0.5">{row.total} interactions</p>
                    <div className="mt-1.5 flex flex-col gap-0.5">
                      {[...cats].reverse().map((c) =>
                        (row[c] ?? 0) > 0 ? (
                          <div key={c} className="flex items-center gap-1.5 text-[11px] text-[var(--text)]">
                            <Dot color={CATEGORY_COLOR[c]} />
                            <span className="flex-1">{CATEGORY_LABEL[c]}</span>
                            <span className="font-mono text-[var(--text-muted)]">
                              {Math.round(((row[c] ?? 0) / row.total) * 100)}%
                            </span>
                          </div>
                        ) : null,
                      )}
                    </div>
                  </TipBox>
                );
              }}
            />
            {cats.map((c, i) => (
              <Bar
                key={c}
                dataKey={c}
                stackId="a"
                fill={CATEGORY_COLOR[c]}
                stroke="#FFFFFF"
                strokeWidth={1}
                radius={i === cats.length - 1 ? [3, 3, 0, 0] : 0}
                isAnimationActive={false}
              />
            ))}
            {switchLine(switchMonth)}
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}

export function CircleChart({ data, switchMonth }: { data: CircleMonth[]; switchMonth: string | null }) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-x-3 gap-y-1.5">
        <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
          <span className="inline-block w-3 h-[2px] rounded-full" style={{ backgroundColor: ACCENT }} />
          Different people that month
        </span>
        <span className="inline-flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
          <span className="inline-block w-2.5 h-2.5 rounded-[3px]" style={{ backgroundColor: WARM, opacity: 0.55 }} />
          First time logged
        </span>
      </div>
      <div className="h-52 -ml-2">
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 18 }}>
            <CartesianGrid vertical={false} stroke="#EFE8DF" />
            <XAxis dataKey="month" tickFormatter={(m: string) => monthLabel(m, true)} tick={tickStyle} tickLine={false} axisLine={false} minTickGap={24} />
            <YAxis tick={tickStyle} tickLine={false} axisLine={false} width={36} allowDecimals={false} />
            <Tooltip
              cursor={{ stroke: "#66707A", strokeDasharray: "3 3" }}
              content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const r = payload[0].payload as CircleMonth;
                return (
                  <TipBox>
                    <p className="text-[11px] text-[var(--text-muted)] font-mono">{monthLabel(r.month)}</p>
                    <p className="text-sm font-bold text-[var(--text)] font-mono mt-0.5">{r.people} people</p>
                    <p className="text-[11px] text-[var(--text-muted)] font-mono">{r.newPeople} for the first time</p>
                  </TipBox>
                );
              }}
            />
            <Bar dataKey="newPeople" fill={WARM} fillOpacity={0.55} radius={[3, 3, 0, 0]} isAnimationActive={false} />
            {switchLine(switchMonth)}
            <Line dataKey="people" stroke={ACCENT} strokeWidth={2} dot={false} activeDot={{ r: 4, stroke: "#FFFFFF", strokeWidth: 2 }} isAnimationActive={false} />
          </ComposedChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
