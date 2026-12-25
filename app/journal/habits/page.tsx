export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import Link from "next/link";
import { db } from "@/lib/db";
import { habits, habitEntries } from "@/lib/schema";
import { and, asc, eq, gte } from "drizzle-orm";
import {
  DOW_NAMES,
  MONTH_SHORT,
  addDays,
  computeHabitStats,
  describeValue,
  diffDays,
  fmtDate,
  fmtMonth,
  fmtNum,
  levelOf,
  SHOPS_HABIT_KEY,
  shopBreakdown,
  shopLabel,
  themeFor,
  todayPH,
  yearMetric,
  yearMetricLabel,
  type Entry,
  type HabitStats,
  type HabitTheme,
  type ShopBreakdown,
  type ValueType,
} from "@/lib/habits";
import HabitSelector from "./HabitSelector";
import CountUp from "./CountUp";
import TipLayer from "./TipLayer";
import YearStrips from "./YearStrips";
import { Cup, HabitGlyph } from "./icons";

export const metadata: Metadata = {
  title: "Habits · Nigel Rimando",
  description: "Milk tea, sleep, creatine and the people in my days: years of tiny daily data points, visualised.",
};

const DEFAULT_HABIT = 14; // Milk Tea
const ALPHA = [0, 0.3, 0.52, 0.76, 1];
const MISSING = { backgroundColor: "transparent", boxShadow: "inset 0 0 0 1px #E3D9CE" };
const ZERO = { backgroundColor: "#E9E1D6" };

function cellStyle(lvl: number, rgb: string): React.CSSProperties {
  if (lvl < 0) return MISSING;
  if (lvl === 0) return ZERO;
  return { backgroundColor: `rgba(${rgb},${ALPHA[lvl]})` };
}

// ── Data ────────────────────────────────────────────────────────────────────

async function loadHistory(habitId: number): Promise<Entry[]> {
  const rows = await db
    .select({ date: habitEntries.date, v: habitEntries.numericValue, t: habitEntries.textValue })
    .from(habitEntries)
    .where(eq(habitEntries.habitId, habitId))
    .orderBy(asc(habitEntries.date));
  return rows.filter((r) => r.v !== null) as Entry[];
}

export default async function HabitsJournalPage({ searchParams }: { searchParams: Promise<{ habit?: string }> }) {
  const { habit } = await searchParams;
  const today = todayPH();
  const weekStart = addDays(today, -6);
  const requested = Number(habit ?? DEFAULT_HABIT) || DEFAULT_HABIT;

  // Everything in parallel; the history query runs speculatively for the requested id.
  const [publicHabits, requestedHistory, weekRows] = await Promise.all([
    db.select().from(habits).where(eq(habits.isPublic, true)).orderBy(asc(habits.label)),
    loadHistory(requested),
    db
      .select({ habitId: habitEntries.habitId, date: habitEntries.date, v: habitEntries.numericValue })
      .from(habitEntries)
      .innerJoin(habits, eq(habits.id, habitEntries.habitId))
      .where(and(eq(habits.isPublic, true), gte(habitEntries.date, weekStart))),
  ]);

  const selected =
    publicHabits.find((h) => h.id === requested) ??
    publicHabits.find((h) => h.id === DEFAULT_HABIT) ??
    publicHabits[0] ??
    null;

  if (!selected) {
    return (
      <Shell>
        <p className="mt-8 text-[var(--text-muted)]">No habits configured for this page yet.</p>
      </Shell>
    );
  }

  // Only re-query when the requested id wasn't a public habit (never leaks private ones).
  const history = selected.id === requested ? requestedHistory : await loadHistory(selected.id);
  const type = selected.valueType as ValueType;
  const theme = themeFor(selected.key);
  const stats = computeHabitStats(history, type, today);
  const byDate = new Map(history.map((e) => [e.date, e.v]));

  const weekDates = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const selectorHabits = publicHabits.map((h) => {
    const t = themeFor(h.key);
    const vals = new Map(weekRows.filter((r) => r.habitId === h.id).map((r) => [r.date, r.v]));
    return {
      id: h.id,
      label: h.label,
      icon: t.icon,
      tint: t.tint,
      rgb: t.rgb,
      week: weekDates.map((d) => levelOf(vals.get(d) ?? null, h.valueType as ValueType)),
    };
  });

  return (
    <Shell>
      <header className="habit-rise">
        <h1 className="font-heading font-bold text-3xl sm:text-4xl text-[var(--text)] mt-3 tracking-tight">Habits</h1>
        <p className="text-[15px] text-[var(--text-muted)] mt-2 max-w-[520px]">
          Small daily data points, logged every night for years. Some are wholesome, one is milk tea.
        </p>
      </header>

      <HabitSelector habits={selectorHabits} selectedId={selected.id} />

      <TipLayer className="flex flex-col gap-6">
        <Hero
          key={selected.id}
          habitKey={selected.key}
          label={selected.label}
          description={selected.description}
          type={type}
          theme={theme}
          stats={stats}
          today={today}
        />

        <Facts habitKey={selected.key} type={type} theme={theme} stats={stats} />

        {stats.onThisDay.length > 0 && (
          <OnThisDay habitKey={selected.key} type={type} theme={theme} stats={stats} today={today} />
        )}

        <Section
          title="The last 12 months"
          aside={<Legend type={type} theme={theme} />}
          delay={180}
        >
          <Calendar habitKey={selected.key} type={type} theme={theme} byDate={byDate} today={today} />
        </Section>

        {stats.yearly.length > 1 && (
          <Section title="Year over year" aside={<span>{yearMetricLabel(type, theme.unit?.[1])}</span>} delay={220}>
            <YearBars type={type} theme={theme} stats={stats} />
          </Section>
        )}

        {selected.key === SHOPS_HABIT_KEY && (
          <ShopsSection theme={theme} all={shopBreakdown(history)} year={shopBreakdown(history, 6, addDays(today, -364))} />
        )}

        <Section title="When it happens" aside={<span>weekday × month, all years</span>} delay={240}>
          <Rhythm habitKey={selected.key} type={type} theme={theme} stats={stats} />
        </Section>

        {stats.first && (
          <Section title="Every day, ever" aside={<span>since {fmtDate(stats.first)}</span>} delay={260}>
            <YearStrips
              habitKey={selected.key}
              type={type}
              rgb={theme.rgb}
              today={today}
              years={buildYearStrips(history, type, stats.first, today, theme.unit?.[1] ?? "times")}
            />
          </Section>
        )}
      </TipLayer>

      <p className="text-xs text-[var(--text-muted)] text-center pt-2">
        Logged by hand, nightly. Tap any square for the details.
      </p>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[var(--bg)] px-4 py-8 sm:py-12">
      <div className="max-w-[760px] mx-auto flex flex-col gap-6">
        <Link href="/" className="text-sm text-[var(--text-muted)] hover:text-[var(--text)] transition-colors w-fit">
          ← Home
        </Link>
        {children}
      </div>
    </div>
  );
}

function Section({
  title,
  aside,
  delay = 0,
  children,
}: {
  title: string;
  aside?: React.ReactNode;
  delay?: number;
  children: React.ReactNode;
}) {
  return (
    <section
      className="habit-rise bg-[var(--surface)] rounded-[20px] border border-[var(--border)] p-5 sm:p-6 shadow-[0_1px_2px_rgba(23,26,31,0.04)]"
      style={{ animationDelay: `${delay}ms` }}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2 mb-5">
        <h2 className="font-heading font-bold text-[15px] text-[var(--text)] tracking-tight">{title}</h2>
        {aside && <div className="text-[11px] font-mono text-[var(--text-muted)]">{aside}</div>}
      </div>
      {children}
    </section>
  );
}

// ── Hero ────────────────────────────────────────────────────────────────────

function Hero({
  habitKey,
  label,
  description,
  type,
  theme,
  stats,
  today,
}: {
  habitKey: string;
  label: string;
  description: string | null;
  type: ValueType;
  theme: HabitTheme;
  stats: HabitStats;
  today: string;
}) {
  const unit = theme.unit ?? ["time", "times"];
  let big: React.ReactNode;
  let caption: string;
  const lines: string[] = [];
  let gauge: number | null = null;

  if (type === "count") {
    const sum = stats.year.sum;
    big = <CountUp value={sum} />;
    caption = `${sum === 1 ? unit[0] : unit[1]} in the last 12 months`;
    if (habitKey === "milktea" && sum > 0) lines.push(`≈ ${fmtNum(sum * 0.5)} litres of milk tea, at 500 ml a cup`);
    if (sum >= 365) lines.push(`${(sum / 365).toFixed(1)} ${unit[1]} a day, on average`);
    else if (sum > 0) lines.push(`one every ${(365 / sum).toFixed(1)} days, on average`);
    if (stats.daysSinceLastHit !== null) {
      lines.push(
        stats.daysSinceLastHit === 0
          ? `had one today. no regrets.`
          : `last ${unit[0]}: ${stats.daysSinceLastHit} day${stats.daysSinceLastHit === 1 ? "" : "s"} ago`,
      );
    }
  } else if (type === "binary") {
    big = <CountUp value={stats.currentStreak} />;
    caption = `day streak${stats.currentStreak >= 7 ? " 🔥" : ""}`;
    lines.push(`taken on ${Math.round(stats.year.hitRate * 100)}% of days in the last 12 months`);
    if (habitKey === "creatine" && stats.total > 0 && stats.first) {
      lines.push(`≈ ${fmtNum((stats.total * 5) / 1000)} kg of creatine since ${fmtMonth(stats.first.slice(0, 7))}, at 5 g a scoop`);
    }
    if (stats.longestStreak) lines.push(`record: ${stats.longestStreak.len} days straight`);
  } else if (habitKey === "sleep") {
    big = <CountUp value={Math.round(stats.year.goodRate * 100)} suffix="%" />;
    caption = "good nights in the last 12 months";
    lines.push(`average night: ${Math.round(stats.year.avg * 100)}/100`);
    const best = bestDow(stats);
    if (best !== null) lines.push(`best sleep comes on ${DOW_NAMES[best]} nights`);
    const t = trend(stats);
    if (t) lines.push(t);
  } else {
    gauge = stats.year.avg;
    big = <CountUp value={Math.round(stats.year.avg * 100)} />;
    caption = "average out of 100, last 12 months";
    const t = trend(stats);
    if (t) lines.push(t);
    if (stats.bestMonth) lines.push(`best month ever: ${fmtMonth(stats.bestMonth.ym)} (${Math.round(stats.bestMonth.value * 100)}/100)`);
    const best = bestDow(stats);
    if (best !== null) lines.push(`${DOW_NAMES[best]}s are ${theme.dayNoun}`);
  }

  return (
    <section
      className="habit-rise relative overflow-hidden rounded-[20px] border border-[var(--border)] bg-[var(--surface)] p-5 sm:p-7"
      style={{ backgroundImage: `radial-gradient(120% 80% at 100% 0%, rgba(${theme.rgb},0.10), transparent 60%)`, animationDelay: "60ms" }}
    >
      <div className="flex items-center gap-2.5">
        <span className="grid place-items-center w-9 h-9 rounded-full" style={{ backgroundColor: `rgba(${theme.rgb},0.12)` }}>
          <HabitGlyph kind={theme.icon} size={20} color={theme.tint} />
        </span>
        <div className="min-w-0">
          <p className="font-heading font-bold text-[var(--text)] leading-tight">{label}</p>
          {description && <p className="text-xs text-[var(--text-muted)] truncate">{description}</p>}
        </div>
      </div>

      <div className="mt-6 flex flex-col sm:flex-row sm:items-end gap-6 sm:gap-10">
        <div className="flex items-end gap-5">
          {gauge !== null && <Gauge value={gauge} theme={theme} />}
          <div>
            <p
              className="font-heading font-bold text-6xl sm:text-7xl leading-none tracking-tight"
              style={{ color: theme.tint }}
            >
              {big}
            </p>
            <p className="mt-2 text-sm font-medium text-[var(--text)]">{caption}</p>
          </div>
        </div>
        <ul className="flex flex-col gap-1.5 text-sm text-[var(--text-muted)] sm:pb-1">
          {lines.map((l) => (
            <li key={l} className="flex gap-2">
              <span style={{ color: theme.tint }}>·</span>
              {l}
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-7">
        <p className="text-[10px] font-mono uppercase tracking-widest text-[var(--text-muted)] mb-2.5">Last 30 days</p>
        {type === "count" ? (
          <CupStacks habitKey={habitKey} type={type} theme={theme} stats={stats} />
        ) : (
          <div className="grid grid-cols-10 sm:grid-cols-[repeat(30,minmax(0,1fr))] gap-1.5 sm:gap-1">
            {stats.last30.map((d) => (
              <span
                key={d.date}
                data-tip={`${fmtDate(d.date, { year: false, weekday: true })} · ${describeValue(habitKey, type, d.v)}`}
                className={`grid place-items-center cursor-default rounded-full ${d.v === null ? "opacity-30" : ""}`}
                style={d.date === today ? { outline: `1.5px solid ${theme.tint}`, outlineOffset: 1 } : undefined}
              >
                <HabitGlyph kind={theme.icon} size={20} color={theme.tint} fill={d.v ?? 0} />
              </span>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

function CupStacks({ habitKey, type, theme, stats }: { habitKey: string; type: ValueType; theme: HabitTheme; stats: HabitStats }) {
  const max = Math.max(3, ...stats.last30.map((d) => d.v ?? 0));
  const shown = Math.min(max, 5);
  return (
    <>
      <div className="flex items-end gap-[3px] sm:gap-1" style={{ height: shown * 15 + 6 }}>
        {stats.last30.map((d) => {
          const cups = Math.min(d.v ?? 0, 5);
          return (
            <div
              key={d.date}
              data-tip={`${fmtDate(d.date, { year: false, weekday: true })} · ${describeValue(habitKey, type, d.v)}`}
              className="flex-1 flex flex-col-reverse items-center h-full cursor-default"
            >
              {cups === 0 ? (
                <span
                  className="mb-0.5 w-1 h-1 rounded-full"
                  style={{ backgroundColor: d.v === null ? "#D5CBBF" : `rgba(${theme.rgb},0.35)` }}
                />
              ) : (
                Array.from({ length: cups }, (_, i) => (
                  <Cup key={i} size={15} color={theme.tint} className="-mt-px shrink-0 max-w-full" />
                ))
              )}
            </div>
          );
        })}
      </div>
      <div className="mt-2 flex justify-between text-[10px] font-mono text-[var(--text-muted)]">
        <span>{fmtDate(stats.last30[0].date, { year: false })}</span>
        <span>today</span>
      </div>
    </>
  );
}

function Gauge({ value, theme }: { value: number; theme: HabitTheme }) {
  const r = 34, c = Math.PI * r;
  const v = Math.max(0, Math.min(1, value));
  return (
    <svg width="84" height="48" viewBox="0 0 84 48" aria-hidden className="shrink-0 mb-1">
      <path d="M8 44a34 34 0 0 1 68 0" fill="none" stroke={`rgba(${theme.rgb},0.14)`} strokeWidth="8" strokeLinecap="round" />
      <path
        d="M8 44a34 34 0 0 1 68 0"
        fill="none"
        stroke={theme.tint}
        strokeWidth="8"
        strokeLinecap="round"
        strokeDasharray={`${c * v} ${c}`}
      />
    </svg>
  );
}

function bestDow(stats: HabitStats): number | null {
  let best: number | null = null;
  stats.dowAvg.forEach((a, i) => {
    if (a !== null && (best === null || a > (stats.dowAvg[best] ?? -1))) best = i;
  });
  return best;
}

function trend(stats: HabitStats): string | null {
  if (!stats.prevYear || stats.year.days < 60) return null;
  const d = Math.round((stats.year.avg - stats.prevYear.avg) * 100);
  if (d === 0) return "dead level with the 12 months before";
  return d > 0 ? `up ${d} points on the 12 months before ↗` : `down ${-d} points on the 12 months before ↘`;
}

// ── Fun facts ───────────────────────────────────────────────────────────────

function Facts({ habitKey, type, theme, stats }: { habitKey: string; type: ValueType; theme: HabitTheme; stats: HabitStats }) {
  const unit = theme.unit ?? ["time", "times"];
  const span = (s: { start: string; end: string }) =>
    s.start === s.end ? fmtDate(s.start) : `${fmtDate(s.start, { year: false })} – ${fmtDate(s.end)}`;
  const days = (n: number) => `${n.toLocaleString("en-US")} day${n === 1 ? "" : "s"}`;
  const facts: { label: string; value: string; sub?: string }[] = [];

  facts.push({
    label: "Current streak",
    value: days(stats.currentStreak),
    sub: type === "scaled" ? "okay-or-better days in a row" : "in a row, still counting",
  });
  if (stats.longestStreak) facts.push({ label: "Longest streak", value: days(stats.longestStreak.len), sub: span(stats.longestStreak) });

  const best = bestDow(stats);
  if (best !== null) facts.push({ label: "Best day", value: DOW_NAMES[best], sub: `${DOW_NAMES[best]}s are ${theme.dayNoun}` });

  if (type === "count" && stats.recordDay) {
    facts.push({
      label: "Record day",
      value: `${fmtNum(stats.recordDay.v)} ${unit[1]}`,
      sub: stats.recordDay.times > 1 ? `${stats.recordDay.times} times, latest ${fmtDate(stats.recordDay.date)}` : fmtDate(stats.recordDay.date),
    });
  } else if (stats.bestMonth) {
    facts.push({
      label: "Best month",
      value: fmtMonth(stats.bestMonth.ym),
      sub:
        type === "count"
          ? `${fmtNum(stats.bestMonth.value)} ${unit[1]}`
          : type === "binary"
            ? `averaged ${Math.round(stats.bestMonth.value * 100)}%`
            : `averaged ${Math.round(stats.bestMonth.value * 100)}/100`,
    });
  }

  if (stats.longestDry) {
    facts.push({
      label: type === "count" ? `Longest ${habitKey === "milktea" ? "detox" : "break"}` : type === "scaled" ? "Longest rough patch" : "Longest gap",
      value: days(stats.longestDry.len),
      sub: span(stats.longestDry),
    });
  }

  if (stats.weekendAvg !== null && stats.weekdayAvg !== null) {
    if (type === "count") {
      const ratio = stats.weekdayAvg > 0 ? stats.weekendAvg / stats.weekdayAvg : null;
      facts.push({
        label: "Weekend effect",
        value: ratio === null ? "—" : `${ratio.toFixed(1)}×`,
        sub: ratio === null ? undefined : ratio >= 1 ? "as many per day on weekends" : "as many per day on weekends (restraint!)",
      });
    } else {
      const d = Math.round((stats.weekendAvg - stats.weekdayAvg) * 100);
      facts.push({
        label: "Weekend effect",
        value: `${d > 0 ? "+" : ""}${d} pts`,
        sub: d === 0 ? "weekends look like weekdays" : d > 0 ? "better on weekends" : "better on weekdays",
      });
    }
  }

  facts.push({
    label: "Days logged",
    value: stats.loggedDays.toLocaleString("en-US"),
    sub: stats.first ? `since ${fmtDate(stats.first)}` : undefined,
  });

  if (type === "count") {
    facts.push({ label: "All-time total", value: `${fmtNum(stats.total)} ${unit[1]}`, sub: `on ${days(stats.hitDays)}` });
  } else {
    const pct = stats.loggedDays ? Math.round((stats.hitDays / stats.loggedDays) * 100) : 0;
    facts.push({
      label: type === "binary" ? "Days taken" : "Okay-or-better days",
      value: stats.hitDays.toLocaleString("en-US"),
      sub: `${pct}% of every logged day`,
    });
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
      {facts.slice(0, 8).map((f, i) => (
        <div
          key={f.label}
          className="habit-rise bg-[var(--surface)] rounded-[16px] border border-[var(--border)] p-4"
          style={{ animationDelay: `${100 + i * 20}ms` }}
        >
          <p className="text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-widest">{f.label}</p>
          <p className="mt-2 font-heading font-bold text-lg sm:text-xl text-[var(--text)] leading-tight tracking-tight">{f.value}</p>
          {f.sub && <p className="mt-1 text-[11px] leading-snug text-[var(--text-muted)]">{f.sub}</p>}
        </div>
      ))}
    </div>
  );
}

// ── On this day ─────────────────────────────────────────────────────────────

function OnThisDay({
  habitKey,
  type,
  theme,
  stats,
  today,
}: {
  habitKey: string;
  type: ValueType;
  theme: HabitTheme;
  stats: HabitStats;
  today: string;
}) {
  return (
    <Section title={`On this day · ${fmtDate(today, { year: false })}`} aside={<span>through the years</span>} delay={160}>
      <div className="flex gap-2.5 overflow-x-auto scrollbar-none -mx-1 px-1 pb-1">
        {stats.onThisDay.map((d) => (
          <div
            key={d.year}
            className="shrink-0 min-w-[92px] rounded-[14px] border border-[var(--border)] px-3 py-2.5"
            style={{ backgroundColor: d.v !== null && d.v > 0 ? `rgba(${theme.rgb},0.06)` : undefined }}
          >
            <p className="text-[11px] font-mono text-[var(--text-muted)]">
              {d.year} · {diffDays(today, d.date) >= 730 ? `${Number(today.slice(0, 4)) - d.year}y ago` : "last year"}
            </p>
            <div className={`mt-2 flex items-center gap-1.5 ${d.v === null ? "opacity-40" : ""}`}>
              {type === "count" && (d.v ?? 0) > 0 ? (
                Array.from({ length: Math.min(d.v ?? 0, 4) }, (_, i) => <Cup key={i} size={16} color={theme.tint} />)
              ) : (
                <HabitGlyph kind={theme.icon} size={18} color={theme.tint} fill={d.v ?? 0} />
              )}
            </div>
            <p className="mt-1.5 text-xs font-medium text-[var(--text)]">{describeValue(habitKey, type, d.v)}</p>
          </div>
        ))}
      </div>
    </Section>
  );
}

// ── 12-month calendar ───────────────────────────────────────────────────────

const DOW_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];

function Legend({ type, theme }: { type: ValueType; theme: HabitTheme }) {
  const lvls = type === "binary" ? [0, 2, 4] : type === "count" ? [0, 1, 2, 3, 4] : [0, 1, 2, 3, 4];
  const end = type === "binary" ? "full" : type === "count" ? `4 ${theme.unit?.[1] ?? ""}` : "great";
  return (
    <span className="flex items-center gap-1.5">
      <span>{type === "count" ? "none" : "low"}</span>
      {lvls.map((l) => (
        <span key={l} className="inline-block w-2.5 h-2.5 rounded-[3px]" style={cellStyle(l, theme.rgb)} />
      ))}
      <span>{end}</span>
    </span>
  );
}

function Calendar({
  habitKey,
  type,
  theme,
  byDate,
  today,
}: {
  habitKey: string;
  type: ValueType;
  theme: HabitTheme;
  byDate: Map<string, number>;
  today: string;
}) {
  const [ty, tm] = today.split("-").map(Number);
  const months: { year: number; month: number }[] = [];
  for (let i = 0; i < 12; i++) {
    const d = new Date(ty, tm - 1 - i, 1);
    months.push({ year: d.getFullYear(), month: d.getMonth() + 1 });
  }

  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-7">
      {months.map(({ year, month }, i) => {
        const daysInMonth = new Date(year, month, 0).getDate();
        const offset = (new Date(year, month - 1, 1).getDay() + 6) % 7;
        let sum = 0;
        const cells: React.ReactNode[] = Array.from({ length: offset }, (_, k) => <div key={`p${k}`} />);
        for (let d = 1; d <= daysInMonth; d++) {
          const ds = `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
          if (ds > today) {
            cells.push(<div key={ds} className="aspect-square" />);
            continue;
          }
          const v = byDate.get(ds) ?? null;
          if (v !== null) sum += v;
          cells.push(
            <div
              key={ds}
              data-tip={`${fmtDate(ds, { weekday: true })} · ${describeValue(habitKey, type, v)}`}
              className="aspect-square rounded-[4px] cursor-default transition-transform duration-200 hover:scale-125"
              style={{
                ...cellStyle(levelOf(v, type), theme.rgb),
                ...(ds === today ? { outline: "1.5px solid #171A1F", outlineOffset: 1 } : {}),
              }}
            />,
          );
        }
        return (
          <div key={`${year}-${month}`} className="habit-rise" style={{ animationDelay: `${200 + i * 25}ms` }}>
            <div className="flex items-baseline justify-between mb-2">
              <p className="text-[11px] font-mono font-medium text-[var(--text)] uppercase tracking-widest">
                {MONTH_SHORT[month - 1]} <span className="text-[var(--text-muted)]">{year}</span>
              </p>
              {type === "count" && sum > 0 && (
                <span className="text-[10px] font-mono" style={{ color: theme.tint }}>
                  {fmtNum(sum)}
                </span>
              )}
            </div>
            <div className="grid grid-cols-7 gap-[3px] mb-[3px]">
              {DOW_LETTERS.map((l, k) => (
                <div key={k} className="text-center text-[9px] text-[var(--text-muted)] font-mono leading-4">
                  {l}
                </div>
              ))}
            </div>
            <div className="grid grid-cols-7 gap-[3px]">{cells}</div>
          </div>
        );
      })}
    </div>
  );
}

// ── Year over year ──────────────────────────────────────────────────────────

function YearBars({ type, theme, stats }: { type: ValueType; theme: HabitTheme; stats: HabitStats }) {
  const vals = stats.yearly.map((y) => ({ ...y, m: yearMetric(y, type) }));
  const max = Math.max(...vals.map((v) => v.m), 0.0001);
  const best = vals.reduce((a, b) => (b.m >= a.m ? b : a));
  return (
    <div className="flex items-end gap-2 sm:gap-3 h-44">
      {vals.map((y) => {
        const partial = y.days < 300;
        const isBest = y.year === best.year;
        return (
          <div
            key={y.year}
            data-tip={`${y.year} · ${fmtNum(Math.round(y.m * 10) / 10)} ${yearMetricLabel(type, theme.unit?.[1])} · ${y.days} days logged`}
            className="flex-1 h-full flex flex-col justify-end items-center gap-1.5 cursor-default"
          >
            <span className={`text-[11px] font-mono ${isBest ? "font-semibold" : ""}`} style={{ color: isBest ? theme.tint : "var(--text-muted)" }}>
              {type === "count" ? fmtNum(Math.round(y.m * 10) / 10) : Math.round(y.m)}
              {isBest && " ★"}
            </span>
            <div
              className="w-full max-w-[56px] rounded-t-[8px] rounded-b-[3px] transition-[height] duration-200"
              style={{
                height: `${Math.max(4, (y.m / max) * 100)}%`,
                backgroundColor: isBest ? theme.tint : `rgba(${theme.rgb},0.35)`,
                backgroundImage: partial
                  ? "repeating-linear-gradient(135deg, rgba(255,255,255,0.35) 0 3px, transparent 3px 7px)"
                  : undefined,
              }}
            />
            <span className="text-[11px] font-mono text-[var(--text-muted)]">
              {y.year}
              {partial && <span className="opacity-60">*</span>}
            </span>
          </div>
        );
      })}
    </div>
  );
}

// ── Milk tea shops ──────────────────────────────────────────────────────────

function ShopsSection({ theme, all, year }: { theme: HabitTheme; all: ShopBreakdown; year: ShopBreakdown }) {
  if (all.known === 0) return null;
  const pct = all.cups ? Math.round((all.known / all.cups) * 100) : 0;
  return (
    <Section title="Where the cups come from" aside={<span>{pct}% of cups have a known shop</span>} delay={230}>
      <div className="grid sm:grid-cols-2 gap-8">
        <ShopBars title="All time" theme={theme} data={all} />
        {year.known > 0 && <ShopBars title="Last 12 months" theme={theme} data={year} />}
      </div>
    </Section>
  );
}

function ShopBars({ title, theme, data }: { title: string; theme: HabitTheme; data: ShopBreakdown }) {
  const max = Math.max(...data.top.map((s) => s.cups), 1);
  const share = (n: number) => `${Math.round((n / data.known) * 100)}%`;
  return (
    <div>
      <p className="text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-widest mb-3">{title}</p>
      <ul className="flex flex-col gap-2.5">
        {data.top.map((s, i) => (
          <li key={s.shop} data-tip={`${shopLabel(s.shop)} · ${s.cups.toLocaleString("en-US")} cups · ${share(s.cups)} of known`} className="cursor-default">
            <div className="flex items-baseline justify-between gap-3 text-[13px]">
              <span className={`truncate ${i === 0 ? "font-semibold text-[var(--text)]" : "text-[var(--text)]"}`}>{shopLabel(s.shop)}</span>
              <span className="shrink-0 font-mono text-[11px] text-[var(--text-muted)]">
                {s.cups.toLocaleString("en-US")} · {share(s.cups)}
              </span>
            </div>
            <div className="mt-1 h-1.5 rounded-full bg-[var(--surface-alt)] overflow-hidden">
              <div
                className="h-full rounded-full"
                style={{ width: `${(s.cups / max) * 100}%`, backgroundColor: i === 0 ? theme.tint : `rgba(${theme.rgb},0.45)` }}
              />
            </div>
          </li>
        ))}
      </ul>
      {data.others.shops > 0 && (
        <p className="mt-3 text-[11px] text-[var(--text-muted)]">
          + {data.others.shops} other {data.others.shops === 1 ? "shop" : "shops"} · {data.others.cups.toLocaleString("en-US")} cups
        </p>
      )}
    </div>
  );
}

// ── Rhythm (weekday × month) ────────────────────────────────────────────────

function Rhythm({ habitKey, type, theme, stats }: { habitKey: string; type: ValueType; theme: HabitTheme; stats: HabitStats }) {
  const all = stats.rhythm.flat().filter((v): v is number => v !== null);
  const lo = Math.min(...all), hi = Math.max(...all);
  const norm = (v: number) => (hi > lo ? (v - lo) / (hi - lo) : 1);
  const fmt = (v: number) =>
    type === "count"
      ? `avg ${v.toFixed(2)} ${theme.unit?.[1] ?? ""}`
      : type === "binary"
        ? `${Math.round(v * 100)}% done`
        : `avg ${Math.round(v * 100)}/100`;

  // Find the standout cell for a little caption.
  let peak: { d: number; m: number; v: number } | null = null;
  stats.rhythm.forEach((row, d) => row.forEach((v, m) => {
    if (v !== null && (!peak || v > peak.v)) peak = { d, m, v };
  }));
  const p = peak as { d: number; m: number; v: number } | null;

  return (
    <div>
      <div className="grid grid-cols-[28px_repeat(12,minmax(0,1fr))] gap-[3px] sm:gap-1">
        <div />
        {MONTH_SHORT.map((m) => (
          <div key={m} className="text-center text-[9px] sm:text-[10px] font-mono text-[var(--text-muted)]">
            {m.slice(0, 1)}
            <span className="hidden sm:inline">{m.slice(1)}</span>
          </div>
        ))}
        {stats.rhythm.map((row, d) => (
          <Row key={d} label={DOW_NAMES[d].slice(0, 3)}>
            {row.map((v, m) => (
              <div
                key={m}
                data-tip={v === null ? `${DOW_NAMES[d]}s in ${MONTH_SHORT[m]} · no data` : `${DOW_NAMES[d]}s in ${MONTH_SHORT[m]} · ${fmt(v)}`}
                className="h-5 sm:h-6 rounded-[4px] cursor-default"
                style={v === null ? MISSING : { backgroundColor: `rgba(${theme.rgb},${(0.1 + 0.9 * norm(v)).toFixed(2)})` }}
              />
            ))}
          </Row>
        ))}
      </div>
      {p && (
        <p className="mt-4 text-xs text-[var(--text-muted)]">
          Peak: <span className="font-medium text-[var(--text)]">{DOW_NAMES[p.d]}s in {MONTH_SHORT[p.m]}</span> ({fmt(p.v)}).
          Darker = more, relative to this habit.
          {habitKey === "milktea" && " Patterns firm up as the years pile on."}
        </p>
      )}
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <div className="text-[10px] font-mono text-[var(--text-muted)] flex items-center">{label}</div>
      {children}
    </>
  );
}

// ── All-time year strips (compact payload, rendered client-side) ────────────

function buildYearStrips(history: Entry[], type: ValueType, first: string, today: string, unitPlural: string) {
  const byDate = new Map(history.map((e) => [e.date, e.v]));
  const years: { year: number; levels: string; metric: string }[] = [];
  const firstYear = Number(first.slice(0, 4));
  const thisYear = Number(today.slice(0, 4));
  for (let y = thisYear; y >= firstYear; y--) {
    // One char per day of the year: '.' = not logged, '0'..'4' = level.
    let levels = "";
    let sum = 0, n = 0, hits = 0;
    for (let d = new Date(y, 0, 1); d.getFullYear() === y; d.setDate(d.getDate() + 1)) {
      const ds = `${y}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
      const v = ds <= today ? byDate.get(ds) : undefined;
      const lvl = levelOf(v ?? null, type);
      levels += lvl < 0 ? "." : String(lvl);
      if (v !== undefined) {
        sum += v; n++;
        if (type === "scaled" ? v >= 0.5 : v > 0) hits++;
      }
    }
    const metric =
      n === 0
        ? ""
        : type === "count"
          ? `${fmtNum(sum)} ${unitPlural}`
          : type === "binary"
            ? `${Math.round((hits / n) * 100)}% of days`
            : `avg ${Math.round((sum / n) * 100)}/100`;
    years.push({ year: y, levels, metric });
  }
  return years;
}
