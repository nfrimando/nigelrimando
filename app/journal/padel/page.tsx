import Link from "next/link";
import {
  bucketize,
  computeStats,
  filterQuery,
  inFilter,
  loadPersons,
  loadRows,
  loadSessions,
  peopleIn,
  publicPerson,
  type Bucket,
  type PadelFilter,
  type PersonStat,
} from "@/lib/padel";
import FilterBar, { type FilterState, type Preset } from "./FilterBar";
import FormChart from "./FormChart";
import PeopleBoard, { type BoardRow } from "./PeopleBoard";
import Sessions from "./Sessions";

export const dynamic = "force-dynamic";

const PRESET_LABEL: Record<Preset, string> = { "3m": "Last 3 months", "1y": "Last 12 months", all: "All time" };
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;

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

type Params = { range?: string; month?: string; from?: string; to?: string; venue?: string; person?: string };

/** Resolve the URL into a filter (dates + venue + person) and how to describe and chart it. */
function resolve(p: Params, today: string) {
  const t = parse(today);
  const person = p.person && /^\d+$/.test(p.person) ? Number(p.person) : null;
  const state: FilterState = { preset: null, month: null, from: null, to: null, venue: p.venue || null, person };
  let from: string | undefined;
  let to: string | undefined;
  let label: string;

  if (p.month && MONTH_RE.test(p.month)) {
    const [y, m] = p.month.split("-").map(Number);
    state.month = p.month;
    from = `${p.month}-01`;
    to = ymd(new Date(y, m, 0));
    label = monthLabel(p.month);
  } else if ((p.from && DATE_RE.test(p.from)) || (p.to && DATE_RE.test(p.to))) {
    from = p.from && DATE_RE.test(p.from) ? p.from : undefined;
    to = p.to && DATE_RE.test(p.to) ? p.to : undefined;
    if (from && to && from > to) [from, to] = [to, from];
    state.from = from ?? null;
    state.to = to ?? null;
    label = from && to ? `${shortDate(from)} – ${shortDate(to)}` : from ? `Since ${shortDate(from)}` : `Until ${shortDate(to!)}`;
  } else {
    const preset: Preset = p.range === "3m" || p.range === "all" ? p.range : "1y";
    state.preset = preset;
    label = PRESET_LABEL[preset];
    // 3 months: a rolling window. 12 months: whole calendar months, this one included.
    if (preset === "3m") from = ymd(new Date(t.getFullYear(), t.getMonth() - 3, t.getDate() + 1));
    if (preset === "1y") from = ymd(new Date(t.getFullYear(), t.getMonth() - 11, 1));
  }

  const filter: PadelFilter = { from, to, venue: state.venue ?? undefined, person: person ?? undefined };
  return { state, filter, label };
}

/** Best week/month by win rate, among buckets with enough sets to mean something. */
function bestBucket(buckets: Bucket[], min: number): Bucket | null {
  return buckets.filter((b) => b.sets >= min).sort((a, b) => (b.winRate ?? 0) - (a.winRate ?? 0) || b.sets - a.sets)[0] ?? null;
}

export default async function PadelJournalPage({ searchParams }: { searchParams: Promise<Params> }) {
  const today = todayPH();
  const t = parse(today);
  const { state, filter, label } = resolve(await searchParams, today);

  const [allRows, sessions] = await Promise.all([loadRows(), loadSessions(filter)]);
  const people = await loadPersons(peopleIn(allRows));
  const rows = allRows.filter((r) => inFilter(r, filter));
  const stats = computeStats(rows);

  // Filter options, busiest first.
  const count = <K,>(keys: K[]) => {
    const m = new Map<K, number>();
    for (const k of keys) m.set(k, (m.get(k) ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  };
  const monthOptions = [...new Set(allRows.map((r) => r.date.slice(0, 7)))]
    .sort()
    .reverse()
    .map((m) => ({ value: m, label: monthLabel(m) }));
  const venueOptions = count(allRows.map((r) => r.venue).filter((v): v is string => !!v)).map(([v, n]) => ({
    value: v,
    label: `${v} (${n})`,
  }));
  const personOptions = count(allRows.flatMap((r) => [r.teammateLeft, r.teammateRight, r.opponentLeft, r.opponentRight]))
    .filter(([id, n]) => id !== 292 && (n >= 3 || id === state.person))
    .map(([id, n]) => ({ value: id, label: `${publicPerson(people.get(id), id).name} (${n})` }))
    .sort((a, b) => a.label.localeCompare(b.label));
  const personName = state.person != null ? publicPerson(people.get(state.person), state.person).name : null;
  const scope = [label, state.venue ? `at ${state.venue}` : null, personName ? `with or against ${personName}` : null]
    .filter(Boolean)
    .join(" · ");

  const lastDate = rows[rows.length - 1]?.date ?? null;
  const daysSince = lastDate ? Math.max(0, Math.round((t.getTime() - parse(lastDate).getTime()) / 86_400_000)) : null;
  const days = new Set(rows.map((r) => r.date)).size;

  // Chart by week for short spans (a month, 3 months, a short custom range), else by month.
  const start = filter.from ?? rows[0]?.date ?? today;
  const end = filter.to && filter.to < today ? filter.to : today;
  const spanDays = (parse(end).getTime() - parse(start).getTime()) / 86_400_000;
  const period = spanDays <= 120 ? "week" : "month";
  const buckets = rows.length ? bucketize(rows, period, start, end) : [];
  const best = bestBucket(buckets, period === "week" ? 5 : 10);
  const minSets = rows.length <= 150 ? 3 : rows.length <= 400 ? 5 : 10;
  const query = filterQuery(filter).toString();

  const toBoard = (list: PersonStat[]): BoardRow[] => list.map((p) => ({ ...p, ...publicPerson(people.get(p.id), p.id) }));

  const streak = stats.currentStreak;

  return (
    <div className="min-h-screen bg-[var(--bg)] px-4 py-8 sm:py-12">
      <div className="max-w-[760px] mx-auto flex flex-col gap-8">
        {/* Header */}
        <div className="flex flex-col gap-4">
          <div>
            <Link href="/" className="text-sm text-[var(--text-muted)] hover:text-[var(--text)] transition-colors">
              ← Home
            </Link>
            <h1 className="font-heading font-bold text-2xl text-[var(--text)] tracking-tight mt-3">Padel journal</h1>
            <p className="text-sm text-[var(--text-muted)] mt-1">
              Every set I&apos;ve played since {allRows[0] ? shortDate(allRows[0].date) : "the start"}: who with, who against, and how it went.
            </p>
          </div>
          <FilterBar key={query} state={state} months={monthOptions} venues={venueOptions} people={personOptions} />
          <p className="text-xs text-[var(--text-muted)]">
            Showing <span className="text-[var(--text)]">{scope}</span>: {rows.length.toLocaleString()} sets
          </p>
        </div>

        {/* Stats */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
          <StatCard
            label="Win rate"
            value={rows.length ? pct(stats.overall.winRate) : "—"}
            sub={`${stats.overall.wins}W – ${stats.overall.losses}L sets`}
          />
          <StatCard label="Days played" value={days.toLocaleString()} sub={`${rows.length.toLocaleString()} sets`} />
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
              {stats.form.length === 0 && <span className="text-sm text-[var(--text-muted)]">—</span>}
            </div>
            {streak && (
              <p className="text-xs text-[var(--text-muted)] mt-2">
                {streak.won ? "Won" : "Lost"} the last {streak.length === 1 ? "one" : streak.length}
              </p>
            )}
          </div>
          {filter.to && filter.to < today ? (
            // A closed period (a past month or range): lead with the date, not "240d ago".
            <StatCard
              label="Last session"
              value={lastDate ? shortDate(lastDate, false) : "—"}
              sub={lastDate ? `${lastDate.slice(0, 4)} · ${daysSince}d ago` : undefined}
            />
          ) : (
            <StatCard
              label="Last played"
              value={daysSince === null ? "—" : daysSince === 0 ? "Today" : `${daysSince}d ago`}
              sub={lastDate ? shortDate(lastDate) : undefined}
            />
          )}
        </div>

        {/* Form over time */}
        <section className="bg-[var(--surface)] rounded-[20px] border border-[var(--border)] p-5 sm:p-6">
          <SectionTitle title="Form over time" sub={`by ${period}`} />
          {buckets.length > 1 ? (
            <FormChart data={buckets} period={period} />
          ) : (
            <p className="text-sm text-[var(--text-muted)]">Not enough sets to chart for this selection.</p>
          )}
          <dl className="grid grid-cols-2 gap-4 mt-5 pt-5 border-t border-[var(--border)]">
            <div>
              <dt className="text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-widest">Longest win streak</dt>
              <dd className="font-mono text-lg text-[var(--text)] mt-1">
                {stats.longestWinStreak} <span className="text-xs text-[var(--text-muted)]">sets</span>
              </dd>
            </div>
            <div>
              <dt className="text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-widest">Best {period}</dt>
              <dd className="mt-1">
                {best ? (
                  <>
                    <span className="font-mono text-lg text-[var(--text)]">{pct(best.winRate ?? 0)}</span>
                    <span className="text-xs text-[var(--text-muted)]">
                      {" "}
                      {period === "month" ? monthLabel(best.key) : `wk of ${shortDate(best.key, false)}`} · {best.sets} sets
                    </span>
                  </>
                ) : (
                  <span className="text-sm text-[var(--text-muted)]">Needs a {period === "week" ? "5" : "10"}-set {period}</span>
                )}
              </dd>
            </div>
          </dl>
        </section>

        {/* Partners & rivals */}
        <div>
          <SectionTitle title="Partners & rivals" sub="tap a name for the latest sets" />
          <PeopleBoard
            key={query}
            partners={toBoard(stats.partners)}
            rivals={toBoard(stats.opponents)}
            overallRate={stats.overall.winRate}
            minSets={minSets}
          />
        </div>

        {/* Sessions */}
        <Sessions key={query} initial={sessions.days} initialHasMore={sessions.hasMore} query={query} />

        {/* Where & how */}
        <section className="bg-[var(--surface)] rounded-[20px] border border-[var(--border)] p-5 sm:p-6">
          <SectionTitle title="Where & how" />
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
