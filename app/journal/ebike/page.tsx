export const dynamic = "force-dynamic";

import Link from "next/link";
import { db } from "@/lib/db";
import { charges, transports } from "@/lib/schema";
import { asc, eq } from "drizzle-orm";
import { getYoutubeThumbnail } from "@/lib/youtube";
import {
  addDays,
  chargeStats,
  daysBetween,
  formatMinutes,
  parseDate,
  rideStats,
  toDateStr,
  weekStart,
  type DayStat,
} from "@/lib/transports";
import EbikeTrips from "./EbikeTrips";
import WeeklyChart from "./WeeklyChart";

type Range = "3m" | "1y" | "all";
const RANGES: { value: Range; label: string }[] = [
  { value: "3m", label: "3 months" },
  { value: "1y", label: "12 months" },
  { value: "all", label: "All time" },
];

function todayPH(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
}

function monthsBack(today: string, months: number): string {
  const d = parseDate(today);
  d.setMonth(d.getMonth() - months);
  return addDays(toDateStr(d), 1);
}

function shortDate(s: string, withYear = false): string {
  return parseDate(s).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(withYear ? { year: "numeric" } : {}),
  });
}

/** Sequential shade for a day's riding minutes: 0 = no ride, 1..4 = more riding. */
function level(day: DayStat | undefined): number {
  if (!day) return 0;
  if (day.minutes < 20) return 1;
  if (day.minutes < 40) return 2;
  if (day.minutes < 60) return 3;
  return 4;
}
const LEVEL_CLASS = [
  "bg-[var(--surface-alt)]",
  "bg-[var(--accent)]/25",
  "bg-[var(--accent)]/50",
  "bg-[var(--accent)]/75",
  "bg-[var(--accent)]",
];

export default async function EbikeJournalPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const { range: rangeParam } = await searchParams;
  const range: Range = rangeParam === "3m" || rangeParam === "all" ? rangeParam : "1y";
  const today = todayPH();

  const [allRides, allCharges] = await Promise.all([
    db
      .select({
        id: transports.id,
        date: transports.date,
        startTime: transports.startTime,
        endTime: transports.endTime,
        origin: transports.origin,
        destination: transports.destination,
        videoUrl: transports.videoUrl,
      })
      .from(transports)
      .where(eq(transports.mode, "ebike"))
      .orderBy(asc(transports.date), asc(transports.startTime), asc(transports.id)),
    db
      .select({ date: charges.date, item: charges.item, barsBefore: charges.barsBefore })
      .from(charges)
      .orderBy(asc(charges.date), asc(charges.id)),
  ]);

  const firstRide = allRides[0]?.date ?? today;
  const from = range === "all" ? firstRide : range === "3m" ? monthsBack(today, 3) : monthsBack(today, 12);
  const rides = allRides.filter((r) => r.date >= from && r.date <= today);
  const stats = rideStats(rides, from, today);
  const charge = chargeStats(allCharges, allRides, from, today);
  const periodDays = daysBetween(from, today) + 1;

  const lastDate = allRides[allRides.length - 1]?.date ?? null;
  const daysSinceLastRide = lastDate ? daysBetween(lastDate, today) : null;

  // ── Heatmap: Mon-start week columns across the period ──
  const weeks: string[][] = [];
  for (let w = weekStart(from); w <= today; w = addDays(w, 7)) {
    weeks.push(Array.from({ length: 7 }, (_, i) => addDays(w, i)));
  }
  const monthMarks = weeks.map((wk, i) => {
    const first = wk.find((d) => d.endsWith("-01") || (i === 0 && d === wk[0]));
    return first ? parseDate(first).toLocaleDateString("en-US", { month: "short" }) : "";
  });

  // ── Last 4 weeks with ride videos (independent of the period filter) ──
  const videoByDate = new Map<string, string>();
  for (let i = allRides.length - 1; i >= 0; i--) {
    const { date, videoUrl } = allRides[i];
    if (videoUrl && !videoByDate.has(date) && getYoutubeThumbnail(videoUrl)) videoByDate.set(date, videoUrl);
  }
  const rideDates = new Set(allRides.map((r) => r.date));
  const calStart = addDays(weekStart(today), -21);
  const calDays = Array.from({ length: 28 }, (_, i) => {
    const date = addDays(calStart, i);
    const videoUrl = videoByDate.get(date) ?? null;
    return { date, rode: rideDates.has(date), isFuture: date > today, videoUrl, thumbUrl: getYoutubeThumbnail(videoUrl) };
  });

  const maxHour = Math.max(1, ...stats.hours);
  const busiestHour = stats.hours.indexOf(Math.max(...stats.hours));
  const hourLabel = (h: number) => `${h % 12 === 0 ? 12 : h % 12}${h < 12 ? "am" : "pm"}`;
  const topPlaces = stats.places.slice(0, 8);
  const maxPlace = Math.max(1, ...topPlaces.map((p) => p.visits));
  const topRoutes = stats.routes.slice(0, 8);
  const hours = stats.minutes / 60;

  return (
    <div className="min-h-screen bg-[var(--bg)] px-4 py-8 sm:py-12">
      <div className="max-w-[760px] mx-auto flex flex-col gap-8">
        {/* Header */}
        <div className="flex flex-col gap-4">
          <div>
            <Link href="/" className="text-sm text-[var(--text-muted)] hover:text-[var(--text)] transition-colors">
              ← Home
            </Link>
            <h1 className="font-heading font-bold text-2xl text-[var(--text)] mt-3 tracking-tight">Ebike journal</h1>
            <p className="text-sm text-[var(--text-muted)] mt-1">Every ride tracked: when, how long, and where to.</p>
          </div>
          <nav className="inline-flex self-start rounded-[12px] bg-[var(--surface-alt)] p-0.5" aria-label="Period">
            {RANGES.map((r) => (
              <Link
                key={r.value}
                href={r.value === "1y" ? "/journal/ebike" : `/journal/ebike?range=${r.value}`}
                scroll={false}
                aria-current={range === r.value ? "page" : undefined}
                className={`px-3 h-8 inline-flex items-center rounded-[10px] text-xs font-medium transition-colors duration-200 ${
                  range === r.value ? "bg-[var(--surface)] text-[var(--text)] shadow-sm" : "text-[var(--text-muted)] hover:text-[var(--text)]"
                }`}
              >
                {r.label}
              </Link>
            ))}
          </nav>
        </div>

        {/* Stat cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
          <StatCard label="Rides" value={stats.rides.toLocaleString()} sub={`since ${shortDate(from, true)}`} />
          <StatCard
            label="Days ridden"
            value={stats.days.toLocaleString()}
            sub={`${Math.round((stats.days / periodDays) * 100)}% of ${periodDays.toLocaleString()} days`}
          />
          <StatCard
            label="Time riding"
            value={hours >= 10 ? `${Math.round(hours)}h` : formatMinutes(stats.minutes) ?? "0m"}
            sub={stats.days ? `${formatMinutes(stats.minutes / stats.days)} per riding day` : undefined}
          />
          <StatCard
            label="Avg ride"
            value={formatMinutes(stats.avgMinutes) ?? "—"}
            sub={stats.longestMinutes ? `longest ${formatMinutes(stats.longestMinutes)}` : undefined}
          />
          <StatCard
            label="Top place"
            value={stats.places[0]?.name ?? "—"}
            sub={stats.places[0] ? `${stats.places[0].visits} arrivals` : undefined}
          />
          <StatCard
            label="Last ride"
            value={daysSinceLastRide === null ? "—" : daysSinceLastRide === 0 ? "Today" : `${daysSinceLastRide}d ago`}
            sub={lastDate ? shortDate(lastDate) : undefined}
          />
        </div>

        {/* Heatmap */}
        <Card
          title="Ride days"
          aside={
            <div className="flex items-center gap-1.5 text-[11px] text-[var(--text-muted)]">
              <span>Less</span>
              {LEVEL_CLASS.map((c, i) => (
                <span key={i} className={`w-2.5 h-2.5 rounded-[3px] ${c} ${i === 0 ? "border border-[var(--border)]" : ""}`} />
              ))}
              <span>More</span>
            </div>
          }
        >
          {/* row-reverse with reversed columns: reads left→right, but opens scrolled to the newest week */}
          <div className="flex flex-row-reverse overflow-x-auto scrollbar-none gap-[3px] pb-1">
            {[...weeks].reverse().map((wk, ri) => {
              const i = weeks.length - 1 - ri;
              return (
                <div key={wk[0]} className="flex flex-col gap-[3px] shrink-0">
                  <span className="h-3 text-[9px] leading-3 text-[var(--text-muted)] whitespace-nowrap">{monthMarks[i]}</span>
                  {wk.map((d) => {
                    if (d < from || d > today) return <span key={d} className="w-[11px] h-[11px]" />;
                    const day = stats.byDay.get(d);
                    const lv = level(day);
                    return (
                      <span
                        key={d}
                        title={
                          day
                            ? `${shortDate(d)} · ${day.rides} ride${day.rides === 1 ? "" : "s"}${day.minutes ? ` · ${formatMinutes(day.minutes)}` : ""}`
                            : `${shortDate(d)} · no ride`
                        }
                        className={`w-[11px] h-[11px] rounded-[3px] ${LEVEL_CLASS[lv]} ${lv === 0 ? "border border-[var(--border)]" : ""}`}
                      />
                    );
                  })}
                </div>
              );
            })}
          </div>
        </Card>

        {/* Weekly minutes */}
        <Card title="Minutes per week" aside={<span className="text-[11px] text-[var(--text-muted)] font-mono">Mon–Sun</span>}>
          <WeeklyChart data={stats.weekly} />
        </Card>

        {/* When */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Card title="Which days">
            <div className="flex flex-col gap-2">
              {stats.weekdays.map((w) => {
                const share = w.daysInPeriod ? w.daysRidden / w.daysInPeriod : 0;
                return (
                  <div key={w.label} className="grid grid-cols-[2.25rem_1fr_auto] items-center gap-2" title={`${w.daysRidden} of ${w.daysInPeriod} ${w.label}s`}>
                    <span className="text-xs text-[var(--text-muted)]">{w.label}</span>
                    <span className="h-2 rounded-full bg-[var(--surface-alt)] overflow-hidden">
                      <span className="block h-full rounded-full bg-[var(--accent)]" style={{ width: `${share * 100}%` }} />
                    </span>
                    <span className="text-[11px] font-mono text-[var(--text-muted)] w-24 text-right">
                      {Math.round(share * 100)}%{w.daysRidden ? ` · ${formatMinutes(w.minutes / w.daysRidden)}` : ""}
                    </span>
                  </div>
                );
              })}
              <p className="text-[11px] text-[var(--text-muted)] mt-1">Share of those weekdays I rode · avg time on a riding day</p>
            </div>
          </Card>
          <Card title="What time I set off">
            <div className="flex items-end gap-[2px] h-28">
              {stats.hours.map((n, h) => (
                <span
                  key={h}
                  title={`${hourLabel(h)}–${hourLabel((h + 1) % 24)} · ${n} ride${n === 1 ? "" : "s"}`}
                  className="flex-1 h-full flex items-end"
                >
                  <span
                    className={`w-full rounded-t-[3px] ${n ? "bg-[var(--accent)]" : "bg-[var(--surface-alt)]"}`}
                    style={{ height: n ? `${Math.max(4, (n / maxHour) * 100)}%` : "2px" }}
                  />
                </span>
              ))}
            </div>
            <div className="flex justify-between text-[10px] font-mono text-[var(--text-muted)] mt-1.5">
              <span>12am</span>
              <span>6am</span>
              <span>12pm</span>
              <span>6pm</span>
              <span>12am</span>
            </div>
            {stats.rides > 0 && (
              <p className="text-[11px] text-[var(--text-muted)] mt-2">
                Most rides start {hourLabel(busiestHour)}–{hourLabel((busiestHour + 1) % 24)}
              </p>
            )}
          </Card>
        </div>

        {/* Where */}
        <Card title="Where I ride to">
          {topPlaces.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">No places yet.</p>
          ) : (
            <div className="flex flex-col gap-2.5">
              {topPlaces.map((p) => (
                <div key={p.name} className="grid grid-cols-[minmax(0,10rem)_1fr_2.5rem] sm:grid-cols-[14rem_1fr_3rem] items-center gap-3">
                  <span className="text-sm text-[var(--text)] truncate" title={p.name}>
                    {p.name}
                  </span>
                  <span className="h-2 rounded-full bg-[var(--surface-alt)] overflow-hidden">
                    <span className="block h-full rounded-full bg-[var(--accent)]" style={{ width: `${(p.visits / maxPlace) * 100}%` }} />
                  </span>
                  <span className="text-xs font-mono text-[var(--text-muted)] text-right">{p.visits}</span>
                </div>
              ))}
            </div>
          )}
        </Card>

        <Card title="Regular routes">
          {topRoutes.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">No routes yet.</p>
          ) : (
            <div className="overflow-x-auto -mx-1">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[10px] uppercase tracking-widest text-[var(--text-muted)]">
                    <th className="font-medium pb-2 px-1">Route (both ways)</th>
                    <th className="font-medium pb-2 px-1 text-right">Trips</th>
                    <th className="font-medium pb-2 px-1 text-right">Typical</th>
                    <th className="font-medium pb-2 px-1 text-right hidden sm:table-cell">Last</th>
                  </tr>
                </thead>
                <tbody>
                  {topRoutes.map((r) => (
                    <tr key={`${r.a}|${r.b}`} className="border-t border-[var(--border)]">
                      <td className="py-2 px-1 text-[var(--text)]">
                        {r.a} <span className="text-[var(--text-muted)]">↔</span> {r.b}
                      </td>
                      <td className="py-2 px-1 text-right font-mono text-xs">{r.trips}</td>
                      <td className="py-2 px-1 text-right font-mono text-xs text-[var(--text-muted)]">{formatMinutes(r.medianMinutes) ?? "—"}</td>
                      <td className="py-2 px-1 text-right font-mono text-xs text-[var(--text-muted)] hidden sm:table-cell whitespace-nowrap">
                        {shortDate(r.lastDate, r.lastDate.slice(0, 4) !== today.slice(0, 4))}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>

        {/* Charging */}
        <Card title="Charging" aside={<span className="text-[11px] text-[var(--text-muted)]">{charge.count} ebike charges in period</span>}>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            <Mini
              label="Last charge"
              value={charge.lastDate ? (daysBetween(charge.lastDate, today) === 0 ? "Today" : `${daysBetween(charge.lastDate, today)}d ago`) : "—"}
            />
            <Mini label="Every" value={charge.avgDaysBetween != null ? `${charge.avgDaysBetween.toFixed(1)} days` : "—"} />
            <Mini
              label="Per charge"
              value={charge.avgRidesPerCharge != null ? `${charge.avgRidesPerCharge.toFixed(1)} rides` : "—"}
              sub={charge.avgMinutesPerCharge ? formatMinutes(charge.avgMinutesPerCharge) ?? undefined : undefined}
            />
            <Mini label="Plugged in at" value={charge.typicalBars != null ? `${charge.typicalBars} of 5 bars` : "—"} />
          </div>
        </Card>

        {/* Last 4 weeks */}
        <Card
          title="Last 4 weeks"
          aside={
            <div className="flex items-center gap-3">
              <Legend swatch="bg-[var(--surface-alt)] border border-[var(--border)]" label="No ride" />
              <Legend swatch="bg-[var(--accent)]" label="Rode" />
            </div>
          }
        >
          <div className="grid grid-cols-7 gap-2">
            {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => (
              <div key={d} className="text-center text-[10px] text-[var(--text-muted)] font-medium pb-1">
                {d}
              </div>
            ))}
            {calDays.map(({ date, rode, isFuture, videoUrl, thumbUrl }) =>
              !isFuture && thumbUrl && videoUrl ? (
                <a
                  key={date}
                  href={videoUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={`Watch ride — ${date}`}
                  className="group relative aspect-square rounded-[8px] overflow-hidden ring-1 ring-[var(--accent)]"
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={thumbUrl} alt="" loading="lazy" className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105" />
                  <span className="absolute inset-0 flex items-center justify-center bg-black/25 opacity-90 transition-opacity duration-200 group-hover:opacity-60">
                    <svg width="14" height="14" viewBox="0 0 24 24" fill="#FFFFFF" className="drop-shadow">
                      <path d="M8 5v14l11-7z" />
                    </svg>
                  </span>
                </a>
              ) : (
                <div
                  key={date}
                  title={rode ? `Rode on ${date}` : date}
                  className={[
                    "aspect-square rounded-[8px] transition-colors",
                    isFuture ? "opacity-0 pointer-events-none" : rode ? "bg-[var(--accent)]" : "bg-[var(--surface-alt)] border border-[var(--border)]",
                  ].join(" ")}
                />
              ),
            )}
          </div>
        </Card>

        {/* Recent trips */}
        <EbikeTrips />
      </div>
    </div>
  );
}

function Card({ title, aside, children }: { title: string; aside?: React.ReactNode; children: React.ReactNode }) {
  return (
    <section className="bg-[var(--surface)] rounded-[20px] border border-[var(--border)] p-5 sm:p-6">
      <div className="flex items-center justify-between mb-4 flex-wrap gap-2">
        <h2 className="font-heading font-bold text-sm text-[var(--text)]">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

function Legend({ swatch, label }: { swatch: string; label: string }) {
  return (
    <div className="flex items-center gap-1.5">
      <div className={`w-3 h-3 rounded-[3px] ${swatch}`} />
      <span className="text-[11px] text-[var(--text-muted)]">{label}</span>
    </div>
  );
}

function StatCard({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="bg-[var(--surface)] rounded-[20px] border border-[var(--border)] p-4 sm:p-5 min-w-0">
      <p className="text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-widest mb-2">{label}</p>
      <p className="font-heading font-bold text-xl sm:text-2xl text-[var(--text)] leading-tight truncate" title={value}>
        {value}
      </p>
      {sub && <p className="text-xs text-[var(--text-muted)] mt-1.5 truncate">{sub}</p>}
    </div>
  );
}

function Mini({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="min-w-0">
      <p className="text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-widest mb-1">{label}</p>
      <p className="font-mono text-sm font-semibold text-[var(--text)] truncate">{value}</p>
      {sub && <p className="text-[11px] text-[var(--text-muted)] font-mono">{sub}</p>}
    </div>
  );
}
