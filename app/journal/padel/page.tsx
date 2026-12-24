import Link from "next/link";
import {
  bucketize,
  computeStats,
  loadPersons,
  loadRows,
  loadSessions,
  peopleIn,
  publicPerson,
  type PersonStat,
  type PersonRef,
} from "@/lib/padel";
import FormChart from "./FormChart";
import PeopleBoard, { type BoardRow } from "./PeopleBoard";
import Sessions from "./Sessions";

export const dynamic = "force-dynamic";

const RANGES = {
  "3m": { label: "3 months", months: 3 },
  "1y": { label: "12 months", months: 12 },
  all: { label: "All time", months: null },
} as const;
type Range = keyof typeof RANGES;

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

function shortDate(date: string, withYear = true): string {
  return parse(date).toLocaleDateString("en-US", { month: "short", day: "numeric", ...(withYear ? { year: "numeric" } : {}) });
}

function monthLabel(key: string): string {
  return parse(`${key}-01`).toLocaleDateString("en-US", { month: "long", year: "numeric" });
}

const pct = (v: number) => `${Math.round(v * 100)}%`;

export default async function PadelJournalPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const rangeParam = (await searchParams).range;
  const range: Range = rangeParam && rangeParam in RANGES ? (rangeParam as Range) : "1y";
  const today = todayPH();
  const year = today.slice(0, 4);
  const t = parse(today);
  const months = RANGES[range].months;
  // 3 months: a rolling window (charted by week). 12 months: whole calendar months, this one included.
  const from = !months
    ? undefined
    : range === "3m"
      ? ymd(new Date(t.getFullYear(), t.getMonth() - months, t.getDate() + 1))
      : ymd(new Date(t.getFullYear(), t.getMonth() - (months - 1), 1));

  const [allRows, sessions] = await Promise.all([loadRows(), loadSessions()]);
  const rows = from ? allRows.filter((r) => r.date >= from) : allRows;
  const people = await loadPersons(peopleIn(rows));
  const stats = computeStats(rows);

  const lastDate = allRows[allRows.length - 1]?.date ?? null;
  const daysSince = lastDate ? Math.max(0, Math.round((t.getTime() - parse(lastDate).getTime()) / 86_400_000)) : null;
  const yearRows = allRows.filter((r) => r.date.startsWith(year));
  const daysThisYear = new Set(yearRows.map((r) => r.date)).size;

  const period = range === "3m" ? "week" : "month";
  const buckets = rows.length ? bucketize(rows, period, from ?? rows[0].date, today) : [];
  const minSets = range === "3m" ? 5 : 10;

  const toBoard = (list: PersonStat[]): BoardRow[] =>
    list.map((p) => ({ ...p, ...publicPerson(people.get(p.id) as PersonRef | undefined, p.id) }));

  const streak = stats.currentStreak;

  return (
    <div className="min-h-screen bg-[var(--bg)] px-4 py-8 sm:py-12">
      <div className="max-w-[760px] mx-auto flex flex-col gap-8">
        {/* Header */}
        <div>
          <Link href="/" className="text-sm text-[var(--text-muted)] hover:text-[var(--text)] transition-colors">
            ← Home
          </Link>
          <div className="flex items-end justify-between gap-4 flex-wrap mt-3">
            <div>
              <h1 className="font-heading font-bold text-2xl text-[var(--text)] tracking-tight">Padel journal</h1>
              <p className="text-sm text-[var(--text-muted)] mt-1">
                Every set I&apos;ve played since {allRows[0] ? shortDate(allRows[0].date) : "the start"}: who with, who against, and how it went.
              </p>
            </div>
            <nav className="inline-flex rounded-[12px] bg-[var(--surface-alt)] p-0.5" aria-label="Range">
              {(Object.keys(RANGES) as Range[]).map((r) => (
                <Link
                  key={r}
                  href={r === "1y" ? "/journal/padel" : `/journal/padel?range=${r}`}
                  scroll={false}
                  aria-current={r === range ? "page" : undefined}
                  className={`px-3 py-1.5 rounded-[10px] text-xs font-medium transition-colors duration-200 ${
                    r === range ? "bg-[var(--surface)] text-[var(--text)] shadow-sm" : "text-[var(--text-muted)] hover:text-[var(--text)]"
                  }`}
                >
                  {RANGES[r].label}
                </Link>
              ))}
            </nav>
          </div>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
          <StatCard
            label={`Win rate · ${RANGES[range].label}`}
            value={rows.length ? pct(stats.overall.winRate) : "—"}
            sub={`${stats.overall.wins}W – ${stats.overall.losses}L sets`}
          />
          <StatCard label={`Days played · ${year}`} value={daysThisYear.toLocaleString()} sub={`${yearRows.length.toLocaleString()} sets`} />
          <div className="bg-[var(--surface)] rounded-[20px] border border-[var(--border)] p-4 sm:p-5">
            <p className="text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-widest mb-2">Last 10 sets</p>
            <div className="flex gap-1 flex-wrap" aria-label={stats.form.map((w) => (w ? "W" : "L")).join(" ")}>
              {stats.form.map((w, i) => (
                <span
                  key={i}
                  className={`w-[18px] h-[22px] rounded-[5px] text-[10px] font-mono font-semibold inline-flex items-center justify-center ${
                    w ? "bg-[var(--success)]/15 text-[var(--success)]" : "bg-[var(--warm)]/15 text-[var(--warm)]"
                  }`}
                >
                  {w ? "W" : "L"}
                </span>
              ))}
            </div>
            {streak && (
              <p className="text-xs text-[var(--text-muted)] mt-2">
                {streak.won ? "Won" : "Lost"} the last {streak.length === 1 ? "one" : streak.length}
              </p>
            )}
          </div>
          <StatCard
            label="Last played"
            value={daysSince === null ? "—" : daysSince === 0 ? "Today" : `${daysSince}d ago`}
            sub={lastDate ? shortDate(lastDate) : undefined}
          />
        </div>

        {/* Form over time */}
        <section className="bg-[var(--surface)] rounded-[20px] border border-[var(--border)] p-5 sm:p-6">
          <SectionTitle title="Form over time" sub={`by ${period}, ${RANGES[range].label.toLowerCase()}`} />
          {buckets.length > 1 ? (
            <FormChart data={buckets} period={period} />
          ) : (
            <p className="text-sm text-[var(--text-muted)]">Not enough sets in this range yet.</p>
          )}
          <dl className="grid grid-cols-2 gap-4 mt-5 pt-5 border-t border-[var(--border)]">
            <div>
              <dt className="text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-widest">Longest win streak</dt>
              <dd className="font-mono text-lg text-[var(--text)] mt-1">
                {stats.longestWinStreak} <span className="text-xs text-[var(--text-muted)]">sets</span>
              </dd>
            </div>
            <div>
              <dt className="text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-widest">Best month</dt>
              <dd className="mt-1">
                {stats.bestMonth ? (
                  <>
                    <span className="font-mono text-lg text-[var(--text)]">{pct(stats.bestMonth.winRate)}</span>
                    <span className="text-xs text-[var(--text-muted)]">
                      {" "}
                      {monthLabel(stats.bestMonth.month)} · {stats.bestMonth.sets} sets
                    </span>
                  </>
                ) : (
                  <span className="text-sm text-[var(--text-muted)]">Needs a 10-set month</span>
                )}
              </dd>
            </div>
          </dl>
        </section>

        {/* Partners & rivals */}
        <div>
          <SectionTitle title="Partners & rivals" sub="tap a name for the latest sets" />
          <PeopleBoard
            key={range}
            partners={toBoard(stats.partners)}
            rivals={toBoard(stats.opponents)}
            overallRate={stats.overall.winRate}
            minSets={minSets}
          />
        </div>

        {/* Sessions */}
        <Sessions initial={sessions.days} initialHasMore={sessions.hasMore} />

        {/* Where & how */}
        <section className="bg-[var(--surface)] rounded-[20px] border border-[var(--border)] p-5 sm:p-6">
          <SectionTitle title="Where & how" sub={RANGES[range].label.toLowerCase()} />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
            <div className="flex flex-col gap-5">
              <div>
                <h3 className={subhead}>Court side</h3>
                <div className="grid grid-cols-2 gap-2">
                  {(["left", "right"] as const).map((s) => (
                    <div key={s} className="rounded-[14px] bg-[var(--surface-alt)] px-3 py-2.5">
                      <p className="text-[11px] text-[var(--text-muted)] capitalize">{s}</p>
                      <p className="font-mono text-base text-[var(--text)]">
                        {stats.sides[s].sets ? pct(stats.sides[s].winRate) : "—"}
                      </p>
                      <p className="font-mono text-[11px] text-[var(--text-muted)]">{stats.sides[s].sets} sets</p>
                    </div>
                  ))}
                </div>
              </div>
              <div>
                <h3 className={subhead}>Close sets (7–5, 7–6)</h3>
                <p className="font-mono text-sm text-[var(--text)]">
                  {stats.close.sets ? pct(stats.close.winRate) : "—"}{" "}
                  <span className="text-xs text-[var(--text-muted)]">
                    {stats.close.wins}W – {stats.close.losses}L
                  </span>
                </p>
              </div>
              <div>
                <h3 className={subhead}>Most common scores</h3>
                <ul className="flex flex-wrap gap-1.5">
                  {stats.scorelines.slice(0, 10).map((s) => (
                    <li
                      key={s.score}
                      className={`font-mono text-[11px] rounded-[8px] px-2 py-1 border ${
                        s.won ? "text-[var(--success)] border-[var(--success)]/30" : "text-[var(--warm)] border-[var(--warm)]/30"
                      }`}
                    >
                      {s.score.replace("-", "–")} <span className="text-[var(--text-muted)]">×{s.count}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
            <div>
              <h3 className={subhead}>Venues</h3>
              <ul className="flex flex-col gap-2.5">
                {stats.venues.slice(0, 6).map((v) => (
                  <li key={v.name} className="flex items-baseline justify-between gap-3">
                    <span className="text-sm text-[var(--text)] truncate">{v.name}</span>
                    <span className="font-mono text-[11px] text-[var(--text-muted)] shrink-0">
                      {v.sets} sets · {pct(v.winRate)}
                    </span>
                  </li>
                ))}
                {stats.venues.length === 0 && <li className="text-sm text-[var(--text-muted)]">—</li>}
              </ul>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}

const subhead = "text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-widest mb-2";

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
