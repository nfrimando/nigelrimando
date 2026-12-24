import Link from "next/link";
import { db } from "@/lib/db";
import { sets, exercises, padelSets, workouts } from "@/lib/schema";
import { and, asc, desc, eq, gt, gte, inArray, isNotNull, sql } from "drizzle-orm";
import ConsistencyHeatmap, { type HeatDay } from "./ConsistencyHeatmap";
import WeeklyVolumeChart, { type WeekVolume } from "./WeeklyVolumeChart";
import WorkoutViewer from "./WorkoutViewer";
import ExerciseExplorer from "./ExerciseExplorer";

export const dynamic = "force-dynamic";

// All date arithmetic uses Philippines time (Asia/Manila, UTC+8).
// The server runs in UTC; using toISOString() would give the wrong date
// during the 8 hours before midnight PH where UTC is still the prior day.
function todayPH(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
}

function ymd(d: Date): string {
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
}

function parse(date: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function shortDate(date: string, withYear = false): string {
  return parse(date).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    ...(withYear ? { year: "numeric" } : {}),
  });
}

function fmt(v: number): string {
  return Number.isInteger(v) ? String(v) : String(Math.round(v * 10) / 10);
}

const HEATMAP_WEEKS = 26;
const MUSCLE_WEEKS = 12;
const KEY_LIFTS = [
  { name: "Barbell Bench Press", short: "Bench press" },
  { name: "Barbell Squat (Low Bar)", short: "Squat" },
  { name: "Deadlift", short: "Deadlift" },
  { name: "Barbell Overhead Press", short: "Overhead press" },
];

// Load × reps for logged sets with a load. Loads are stored in kg; lbs is converted.
const volumeExpr = sql<number>`COALESCE(SUM(CASE WHEN ${sets.value} > 0 AND ${sets.actual} > 0
  THEN ${sets.value} * ${sets.actual} * (CASE WHEN ${sets.measure} = 'lbs' THEN 0.4536 ELSE 1 END) END), 0)`;

export default async function JournalSetsPage() {
  const today = todayPH();
  const todayDate = parse(today);
  const year = today.slice(0, 4);

  // Monday of the current week, and the first Monday of the heatmap window.
  const dow = todayDate.getDay();
  const thisMonday = new Date(todayDate.getFullYear(), todayDate.getMonth(), todayDate.getDate() - (dow === 0 ? 6 : dow - 1));
  const mondayMinus = (weeks: number) =>
    new Date(thisMonday.getFullYear(), thisMonday.getMonth(), thisMonday.getDate() - weeks * 7);
  const muscleStart = ymd(mondayMinus(MUSCLE_WEEKS - 1));
  const oneYearAgo = ymd(new Date(todayDate.getFullYear() - 1, todayDate.getMonth(), todayDate.getDate()));
  const twoYearsAgo = ymd(new Date(todayDate.getFullYear() - 2, todayDate.getMonth(), todayDate.getDate()));

  const [gymDaysRaw, padelDatesRaw, muscleRaw, liftRaw, workoutsRaw, exerciseRaw] = await Promise.all([
    db
      .select({ date: sets.date, setCount: sql<number>`COUNT(*)`, volume: volumeExpr })
      .from(sets)
      .where(isNotNull(sets.actual))
      .groupBy(sets.date),
    db.selectDistinct({ date: padelSets.date }).from(padelSets),
    db
      .select({ group: exercises.primaryTarget, setCount: sql<number>`COUNT(*)`, volume: volumeExpr })
      .from(sets)
      .innerJoin(exercises, eq(exercises.id, sets.exerciseId))
      .where(and(gte(sets.date, muscleStart), gt(sets.actual, 0)))
      .groupBy(exercises.primaryTarget),
    db
      .select({ name: exercises.name, date: sets.date, value: sets.value, actual: sets.actual })
      .from(sets)
      .innerJoin(exercises, eq(exercises.id, sets.exerciseId))
      .where(and(inArray(exercises.name, KEY_LIFTS.map((l) => l.name)), gt(sets.actual, 0), gt(sets.value, 0)))
      .orderBy(asc(sets.date)),
    db
      .select({ id: workouts.id, date: workouts.date, label: workouts.label, block: workouts.block, week: workouts.week })
      .from(workouts)
      .where(gte(workouts.date, oneYearAgo))
      .orderBy(desc(workouts.date), desc(workouts.id)),
    db
      .select({
        id: exercises.id,
        name: exercises.name,
        group: exercises.primaryTarget,
        setCount: sql<number>`COUNT(*)`,
      })
      .from(sets)
      .innerJoin(exercises, eq(exercises.id, sets.exerciseId))
      .where(gt(sets.actual, 0))
      .groupBy(exercises.id),
  ]);

  // ── Days ──────────────────────────────────────────────────────────────────
  const gymByDate = new Map(gymDaysRaw.map((r) => [r.date, r]));
  const padelDates = new Set(padelDatesRaw.map((r) => r.date));
  const gymDates = [...gymByDate.keys()].sort();
  const lastWorkout = gymDates.filter((d) => d <= today).at(-1) ?? null;

  const gymThisYear = gymDaysRaw.filter((r) => r.date.startsWith(year));
  const padelThisYear = [...padelDates].filter((d) => d.startsWith(year));
  const activeThisYear = new Set([...gymThisYear.map((r) => r.date), ...padelThisYear]);
  const volumeThisYear = gymThisYear.reduce((a, r) => a + Number(r.volume), 0);
  const setsThisYear = gymThisYear.reduce((a, r) => a + Number(r.setCount), 0);

  const activeLast12 = new Set(
    [...gymDates, ...padelDates].filter((d) => d >= muscleStart && d <= today),
  );
  const perWeek = activeLast12.size / MUSCLE_WEEKS;

  let daysSince: number | null = null;
  if (lastWorkout) daysSince = Math.round((todayDate.getTime() - parse(lastWorkout).getTime()) / 86_400_000);

  // ── Heatmap + weekly volume ──────────────────────────────────────────────
  const heatDays: HeatDay[] = [];
  const weeks: WeekVolume[] = [];
  for (let w = 0; w < HEATMAP_WEEKS; w++) {
    const monday = mondayMinus(HEATMAP_WEEKS - 1 - w);
    const week: WeekVolume = { weekStart: ymd(monday), tonnes: 0, sets: 0, sessions: 0 };
    for (let d = 0; d < 7; d++) {
      const date = ymd(new Date(monday.getFullYear(), monday.getMonth(), monday.getDate() + d));
      const gym = gymByDate.get(date);
      const padel = padelDates.has(date);
      const future = date > today;
      heatDays.push({
        date,
        sets: gym ? Number(gym.setCount) : 0,
        volume: gym ? Number(gym.volume) : 0,
        padel,
        future,
      });
      if (!future) {
        if (gym) {
          week.tonnes += Number(gym.volume) / 1000;
          week.sets += Number(gym.setCount);
        }
        if (gym || padel) week.sessions += 1;
      }
    }
    week.tonnes = Math.round(week.tonnes * 10) / 10;
    weeks.push(week);
  }

  // ── Sets per week by muscle group (last 12 weeks) ────────────────────────
  const muscles = muscleRaw
    .map((r) => ({
      group: r.group,
      perWeek: Number(r.setCount) / MUSCLE_WEEKS,
      tonnes: Number(r.volume) / 1000,
    }))
    .filter((r) => r.perWeek > 0)
    .sort((a, b) => b.perWeek - a.perWeek);
  const maxMuscle = Math.max(1, ...muscles.map((m) => m.perWeek));

  // ── Key lifts ────────────────────────────────────────────────────────────
  const keyLifts = KEY_LIFTS.map((lift) => {
    // top set per session: heaviest load, most reps at that load
    const byDate = new Map<string, { value: number; reps: number }>();
    for (const r of liftRaw) {
      if (r.name !== lift.name || r.value == null || r.actual == null) continue;
      const cur = byDate.get(r.date);
      if (!cur || r.value > cur.value || (r.value === cur.value && r.actual > cur.reps)) {
        byDate.set(r.date, { value: r.value, reps: r.actual });
      }
    }
    const sessions = [...byDate.entries()].map(([date, top]) => ({ date, ...top }));
    if (sessions.length === 0) return null;
    const latest = sessions.at(-1)!;
    const best = sessions.reduce((b, s) => (s.value > b.value || (s.value === b.value && s.reps > b.reps) ? s : b));
    // Best top set per month: heavy/light days alternate, so per-session points are noise.
    const monthly = new Map<string, number>();
    for (const s of sessions) {
      if (s.date < twoYearsAgo) continue;
      const m = s.date.slice(0, 7);
      monthly.set(m, Math.max(monthly.get(m) ?? 0, s.value));
    }
    const spark = [...monthly.values()];
    return { ...lift, latest, best, spark, count: sessions.length };
  }).filter((l): l is NonNullable<typeof l> => l !== null);

  // ── Viewer + explorer inputs ─────────────────────────────────────────────
  const viewerWorkouts = workoutsRaw.filter((w) => gymByDate.has(w.date) && w.date <= today);
  const explorerExercises = exerciseRaw
    .map((e) => ({ id: e.id, name: e.name, group: e.group, setCount: Number(e.setCount) }))
    .sort((a, b) => b.setCount - a.setCount);

  return (
    <div className="min-h-screen bg-[var(--bg)] px-4 py-8 sm:py-12">
      <div className="max-w-[760px] mx-auto flex flex-col gap-8">
        {/* Header */}
        <div>
          <Link href="/" className="text-sm text-[var(--text-muted)] hover:text-[var(--text)] transition-colors">
            ← Home
          </Link>
          <h1 className="font-heading font-bold text-2xl text-[var(--text)] tracking-tight mt-3">Exercise journal</h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">
            Every set logged since 2021: lifting, plus padel on the side. Never gonna stop being consistent.
          </p>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
          <StatCard
            label={`Active days · ${year}`}
            value={activeThisYear.size.toLocaleString()}
            sub={`${gymThisYear.length} gym · ${padelThisYear.length} padel`}
          />
          <StatCard label="Per week" value={perWeek.toFixed(1)} sub={`days active, last ${MUSCLE_WEEKS} wks`} />
          <StatCard
            label={`Volume · ${year}`}
            value={`${fmt(volumeThisYear / 1000)} t`}
            sub={`${setsThisYear.toLocaleString()} sets`}
          />
          <StatCard
            label="Last workout"
            value={daysSince === null ? "—" : daysSince === 0 ? "Today" : `${daysSince}d ago`}
            sub={lastWorkout ? shortDate(lastWorkout) : undefined}
          />
        </div>

        {/* Consistency */}
        <ConsistencyHeatmap days={heatDays} weeks={HEATMAP_WEEKS} />

        {/* Key lifts */}
        {keyLifts.length > 0 && (
          <section>
            <SectionTitle title="Key lifts" sub="Heaviest set per month, last 2 years" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
              {keyLifts.map((l) => (
                <div key={l.name} className="bg-[var(--surface)] rounded-[20px] border border-[var(--border)] p-5">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-widest">{l.short}</p>
                      <p className="font-mono text-xl font-semibold text-[var(--text)] mt-1.5">
                        {fmt(l.latest.value)}
                        <span className="text-sm font-normal text-[var(--text-muted)]"> kg × {fmt(l.latest.reps)}</span>
                      </p>
                      <p className="text-xs text-[var(--text-muted)] mt-0.5">
                        Latest · {shortDate(l.latest.date, !l.latest.date.startsWith(year))}
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-widest">Best</p>
                      <p className="font-mono text-sm text-[var(--text)] mt-1.5">
                        {fmt(l.best.value)} × {fmt(l.best.reps)}
                      </p>
                      <p className="text-xs text-[var(--text-muted)] mt-0.5">{shortDate(l.best.date, true)}</p>
                    </div>
                  </div>
                  <Sparkline points={l.spark} />
                </div>
              ))}
            </div>
          </section>
        )}

        {/* Volume */}
        <section className="bg-[var(--surface)] rounded-[20px] border border-[var(--border)] p-5 sm:p-6">
          <SectionTitle title="Weekly volume" sub={`Load × reps, last ${HEATMAP_WEEKS} weeks`} />
          <WeeklyVolumeChart data={weeks} />

          <div className="mt-6 pt-5 border-t border-[var(--border)]">
            <div className="flex items-baseline justify-between mb-3">
              <h3 className="font-heading font-bold text-sm text-[var(--text)] tracking-tight">Sets per week by muscle</h3>
              <span className="text-[11px] text-[var(--text-muted)]">avg, last {MUSCLE_WEEKS} weeks</span>
            </div>
            <ul className="flex flex-col gap-2">
              {muscles.map((m) => (
                <li key={m.group} className="grid grid-cols-[5.5rem_1fr_auto] items-center gap-3">
                  <span className="text-xs text-[var(--text)] truncate">{m.group}</span>
                  <span className="h-2.5 rounded-full bg-[var(--surface-alt)] overflow-hidden">
                    <span
                      className="block h-full rounded-full bg-[var(--accent)]"
                      style={{ width: `${(m.perWeek / maxMuscle) * 100}%` }}
                    />
                  </span>
                  <span className="font-mono text-xs text-[var(--text)] w-24 text-right">
                    {m.perWeek.toFixed(1)}
                    <span className="text-[var(--text-muted)]">{m.tonnes >= 0.1 ? ` · ${fmt(m.tonnes)} t` : ""}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* Workouts */}
        <WorkoutViewer workouts={viewerWorkouts} />

        {/* Exercise explorer */}
        <ExerciseExplorer exercises={explorerExercises} />
      </div>
    </div>
  );
}

function SectionTitle({ title, sub }: { title: string; sub?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 mb-4 flex-wrap">
      <h2 className="font-heading font-bold text-sm text-[var(--text)] tracking-tight">{title}</h2>
      {sub && <span className="text-[11px] text-[var(--text-muted)]">{sub}</span>}
    </div>
  );
}

function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="bg-[var(--surface)] rounded-[20px] border border-[var(--border)] p-4 sm:p-5">
      <p className="text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-widest mb-2">{label}</p>
      <p className="font-heading font-bold text-2xl text-[var(--text)] leading-none tracking-tight">{value}</p>
      {sub && <p className="text-xs text-[var(--text-muted)] mt-1.5">{sub}</p>}
    </div>
  );
}

/** Tiny static trend line; the latest point is marked. */
function Sparkline({ points }: { points: number[] }) {
  if (points.length < 2) {
    return <p className="text-xs text-[var(--text-muted)] mt-4 h-12 flex items-end">Not enough recent sessions for a trend.</p>;
  }
  const W = 300;
  const H = 48;
  const pad = 4;
  const min = Math.min(...points);
  const max = Math.max(...points);
  const span = max - min || 1;
  const xy = points.map((p, i) => [
    pad + (i / (points.length - 1)) * (W - pad * 2),
    H - pad - ((p - min) / span) * (H - pad * 2),
  ]);
  const [lx, ly] = xy[xy.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-12 mt-4" preserveAspectRatio="none" aria-hidden>
      <polyline
        points={xy.map(([x, y]) => `${x},${y}`).join(" ")}
        fill="none"
        stroke="var(--accent)"
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
        vectorEffect="non-scaling-stroke"
      />
      <circle cx={lx} cy={ly} r={3.5} fill="var(--accent)" stroke="var(--surface)" strokeWidth={2} vectorEffect="non-scaling-stroke" />
    </svg>
  );
}
