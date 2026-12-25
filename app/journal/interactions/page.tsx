export const dynamic = "force-dynamic";

import type { Metadata } from "next";
import Link from "next/link";
import { loadPublicInteractionData } from "@/lib/people-db";
import { todayPH, type LabelCategory } from "@/lib/people";
import {
  CATEGORY_COLOR,
  CATEGORY_LABEL,
  CATEGORY_ORDER,
  LOG_ALL_SINCE,
  TOP_N_BEFORE,
  addDays,
  circleByMonth,
  daysBetween,
  funFacts,
  groupRows,
  monthKeys,
  monthLabel,
  monthlyByCategory,
  parseDate,
  prepare,
  summary,
  weekendSplit,
  yearByYear,
  type GroupRow,
} from "@/lib/interactions-stats";
import { CircleChart, MonthlyCategoryChart } from "./Charts";

export const metadata: Metadata = {
  title: "Interactions · Nigel Rimando",
  description: "Who fills my days, by group rather than by name: thousands of logged interactions with family, work, padel and more, over time.",
};

type Range = "all" | "1y";
const RANGES: { value: Range; label: string }[] = [
  { value: "all", label: "All time" },
  { value: "1y", label: "12 months" },
];

function shortDate(s: string, withYear = true): string {
  return parseDate(s).toLocaleDateString("en-US", { month: "short", day: "numeric", ...(withYear ? { year: "numeric" } : {}) });
}

function ago(date: string, today: string): string {
  const d = daysBetween(date, today);
  if (d <= 0) return "today";
  if (d < 60) return `${d}d ago`;
  if (d < 730) return `${Math.round(d / 30.4)}mo ago`;
  return `${Math.round(d / 365)}y ago`;
}

const ALPHA = [0, 0.3, 0.55, 0.78, 1];
const WEEKEND_BASELINE = 2 / 7;

export default async function InteractionsJournalPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const { range: rangeParam } = await searchParams;
  const range: Range = rangeParam === "1y" ? "1y" : "all";
  const today = todayPH();

  const { groups, rows, links } = await loadPublicInteractionData();
  const { items: allItems, groupInfo } = prepare(rows, links, groups);

  const firstDate = allItems[0]?.date ?? today;
  const from = range === "all" ? firstDate : addDays(today, -364);
  const items = allItems.filter((it) => it.date >= from && it.date <= today);
  const months = monthKeys(from, today);
  const allMonths = monthKeys(firstDate, today);

  const sum = summary(items, from, today);
  const monthly = monthlyByCategory(items, groupInfo, months);
  const board = groupRows(items, groupInfo, months).sort((a, b) => b.share - a.share);
  const allGroups = range === "all" ? board : groupRows(allItems, groupInfo, allMonths);
  const eras = [...board].sort((a, b) => a.first.localeCompare(b.first) || b.interactions - a.interactions);
  const circle = circleByMonth(items, allItems, months);
  const weekend = weekendSplit(items, groupInfo);
  const years = yearByYear(allItems, groupInfo, today).reverse();
  const facts = funFacts(items, allItems, board, allGroups, today);
  const maxBoard = Math.max(1, ...board.map((g) => g.share));
  const switchInPeriod = from < LOG_ALL_SINCE && today >= LOG_ALL_SINCE;
  const switchMonth = switchInPeriod ? LOG_ALL_SINCE.slice(0, 7) : null;
  const switchLabel = shortDate(LOG_ALL_SINCE);

  return (
    <div className="min-h-screen bg-[var(--bg)] px-4 py-8 sm:py-12">
      <div className="max-w-[760px] mx-auto flex flex-col gap-8">
        {/* Header */}
        <div className="flex flex-col gap-4">
          <div>
            <Link href="/" className="text-sm text-[var(--text-muted)] hover:text-[var(--text)] transition-colors">
              ← Home
            </Link>
            <h1 className="font-heading font-bold text-2xl text-[var(--text)] mt-3 tracking-tight">Interactions</h1>
            <p className="text-sm text-[var(--text-muted)] mt-1">
              Who fills my days, by where I know them from. Groups only, never names.
            </p>
          </div>
          <nav className="inline-flex self-start rounded-[12px] bg-[var(--surface-alt)] p-0.5" aria-label="Period">
            {RANGES.map((r) => (
              <Link
                key={r.value}
                href={r.value === "all" ? "/journal/interactions" : `/journal/interactions?range=${r.value}`}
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

        {/* How it was logged */}
        {from < LOG_ALL_SINCE && (
          <div className="rounded-[16px] border border-[var(--border)] bg-[var(--surface-alt)]/60 px-4 py-3 flex gap-3 items-start">
            <span className="mt-1.5 w-4 shrink-0 border-t-2 border-dashed border-[var(--text-muted)]" aria-hidden />
            <p className="text-xs text-[var(--text-muted)] leading-relaxed">
              <span className="text-[var(--text)] font-medium">How this was logged:</span> until {shortDate(addDays(LOG_ALL_SINCE, -1))} I
              only wrote down the top {TOP_N_BEFORE} people of each day. Since {switchLabel} I log everyone. Raw counts jump at that
              point, so the charts compare <em>shares</em>, and the dashed line marks the switch.
            </p>
          </div>
        )}

        {/* Stat cards */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 sm:gap-4">
          <StatCard
            label="Days logged"
            value={sum.days.toLocaleString()}
            sub={`${Math.round((sum.days / sum.periodDays) * 100)}% of days since ${shortDate(from)}`}
          />
          <StatCard
            label="People per day"
            value={(sum.perDayEveryone ?? sum.avgPeoplePerDay).toFixed(1)}
            sub={sum.perDayEveryone != null ? `since ${switchLabel}` : `top ${TOP_N_BEFORE} a day`}
          />
          <StatCard label="Different people" value={sum.people.toLocaleString()} sub="logged at least once" />
          <StatCard label="Groups" value={sum.groupsActive.toLocaleString()} sub="where I know them from" />
          <StatCard
            label="Busiest day"
            value={sum.busiestDay ? `${sum.busiestDay.people} people` : "—"}
            sub={sum.busiestDay ? shortDate(sum.busiestDay.date) : undefined}
          />
          <StatCard
            label="Top group"
            value={board[0]?.name ?? "—"}
            sub={board[0] ? `in ${Math.round(board[0].share * 100)}% of interactions` : undefined}
          />
        </div>

        {/* Monthly mix */}
        <Card title="Who fills my days" aside={<span className="text-[11px] text-[var(--text-muted)] font-mono">per month</span>}>
          <MonthlyCategoryChart data={monthly} switchMonth={switchMonth} />
          <Footnote>
            Share shows each month&apos;s mix, which stays comparable across the logging switch. Count shows the raw number. Someone
            in two groups counts half to each.
            {sum.ungrouped > 0 && ` ${sum.ungrouped} not yet grouped are left out.`}
          </Footnote>
        </Card>

        {/* Eras */}
        <Card title="Eras" aside={<span className="text-[11px] text-[var(--text-muted)]">darker = bigger slice of that month</span>}>
          <Eras rows={eras} months={months} switchMonth={switchMonth} />
          <Footnote>
            Each cell is the group&apos;s share of that month&apos;s interactions, scaled to the group&apos;s own best month, so eras
            show regardless of how many people I logged. The numbers are all-time share.
          </Footnote>
        </Card>

        {/* Fun facts */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 sm:gap-4">
          {facts.longestStreak && facts.longestStreak.days > 1 && (
            <Fact
              label="Longest streak"
              color={CATEGORY_COLOR[facts.longestStreak.category]}
              value={`${facts.longestStreak.days} days in a row`}
              sub={`${facts.longestStreak.name} · ending ${shortDate(facts.longestStreak.end)}`}
            />
          )}
          {facts.logSwitch && (
            <Fact
              label="Logging everyone"
              value={`${Math.round(facts.logSwitch.before)} → ${facts.logSwitch.after.toFixed(1)} a day`}
              sub={`people logged per day, before vs since ${switchLabel}`}
            />
          )}
          {facts.mostGroupsInDay && (
            <Fact
              label="Most groups in one day"
              value={`${facts.mostGroupsInDay.groups} groups`}
              sub={shortDate(facts.mostGroupsInDay.date)}
            />
          )}
          {facts.grower && (
            <Fact
              label="Fastest growing"
              color={CATEGORY_COLOR[facts.grower.category]}
              value={facts.grower.name}
              sub={`${Math.round(facts.grower.before * 100)}% → ${Math.round(facts.grower.now * 100)}% of interactions, last 12 months vs the 12 before`}
            />
          )}
          {facts.newest && (
            <Fact
              label="Newest group"
              color={CATEGORY_COLOR[facts.newest.category]}
              value={facts.newest.name}
              sub={`first logged ${shortDate(facts.newest.first)}`}
            />
          )}
          <Fact
            label="Weekend share"
            value={`${Math.round(weekend.overall * 100)}%`}
            sub="of interactions happen on Sat–Sun (29% if spread evenly)"
          />
        </div>

        {/* Groups board */}
        <Card title="Groups" aside={<span className="text-[11px] text-[var(--text-muted)]">{board.length} with interactions</span>}>
          {board.length === 0 ? (
            <p className="text-sm text-[var(--text-muted)]">No interactions in this period.</p>
          ) : (
            <div className="overflow-x-auto -mx-1">
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-left text-[10px] uppercase tracking-widest text-[var(--text-muted)]">
                    <th className="font-medium pb-2 px-1">Group</th>
                    <th className="font-medium pb-2 px-1 text-right hidden sm:table-cell">Times</th>
                    <th className="font-medium pb-2 px-1 text-right hidden sm:table-cell">People</th>
                    <th className="font-medium pb-2 px-1 text-right hidden sm:table-cell">Days</th>
                    <th className="font-medium pb-2 px-1 w-[22%]">Share</th>
                    <th className="font-medium pb-2 px-1 text-right">Last</th>
                  </tr>
                </thead>
                <tbody>
                  {board.map((g) => (
                    <tr key={g.id} className="border-t border-[var(--border)]">
                      <td className="py-2 px-1">
                        <span className="flex items-center gap-2 min-w-0">
                          <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: CATEGORY_COLOR[g.category] }} />
                          <span className="min-w-0">
                            <span className="block text-[var(--text)] truncate">{g.name}</span>
                            <span className="block text-[10px] text-[var(--text-muted)]">{CATEGORY_LABEL[g.category]}</span>
                          </span>
                        </span>
                      </td>
                      <td className="py-2 px-1 text-right font-mono text-xs hidden sm:table-cell">{g.interactions.toLocaleString()}</td>
                      <td className="py-2 px-1 text-right font-mono text-xs text-[var(--text-muted)] hidden sm:table-cell">{g.people}</td>
                      <td className="py-2 px-1 text-right font-mono text-xs text-[var(--text-muted)] hidden sm:table-cell">{g.days}</td>
                      <td className="py-2 px-1">
                        <span className="flex items-center gap-1.5">
                          <span className="flex-1 h-1.5 rounded-full bg-[var(--surface-alt)] overflow-hidden">
                            <span
                              className="block h-full rounded-full"
                              style={{ width: `${(g.share / maxBoard) * 100}%`, backgroundColor: CATEGORY_COLOR[g.category] }}
                            />
                          </span>
                          <span className="font-mono text-[10px] text-[var(--text-muted)] w-7 text-right">
                            {g.share >= 0.01 ? `${Math.round(g.share * 100)}%` : "<1%"}
                          </span>
                        </span>
                      </td>
                      <td className="py-2 px-1 text-right font-mono text-xs text-[var(--text-muted)] whitespace-nowrap">{ago(g.last, today)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Footnote>Sorted by share of interactions. Times, people and days are raw counts, so recent groups get a boost from logging everyone.</Footnote>
        </Card>

        {/* Circle */}
        <Card title="My circle over time">
          <CircleChart data={circle} switchMonth={switchMonth} />
          {switchMonth && (
            <Footnote>
              Before the dashed line only my top {TOP_N_BEFORE} a day were logged, so the circle looks smaller than it was.
            </Footnote>
          )}
        </Card>

        {/* Weekend split */}
        <Card title="Weekdays or weekends?">
          <div className="flex flex-col gap-2.5">
            {weekend.rows.map((r) => (
              <div
                key={r.category}
                className="grid grid-cols-[6.5rem_1fr_2.5rem] items-center gap-3"
                title={`${CATEGORY_LABEL[r.category]}: ${Math.round(r.weekendShare * 100)}% on weekends`}
              >
                <span className="flex items-center gap-1.5 text-xs text-[var(--text)] min-w-0">
                  <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: CATEGORY_COLOR[r.category] }} />
                  <span className="truncate">{CATEGORY_LABEL[r.category]}</span>
                </span>
                <span className="relative h-2 rounded-full bg-[var(--surface-alt)]">
                  <span
                    className="absolute inset-y-0 left-0 rounded-full"
                    style={{ width: `${r.weekendShare * 100}%`, backgroundColor: CATEGORY_COLOR[r.category] }}
                  />
                  <span className="absolute -inset-y-1 w-px bg-[var(--text)]/40" style={{ left: `${WEEKEND_BASELINE * 100}%` }} />
                </span>
                <span className="text-xs font-mono text-[var(--text-muted)] text-right">{Math.round(r.weekendShare * 100)}%</span>
              </div>
            ))}
          </div>
          <Footnote>Share of each category&apos;s interactions on Saturday or Sunday. The line marks 29%, an even spread across the week.</Footnote>
        </Card>

        {/* Year by year */}
        <Card title="Year by year">
          <div className="flex flex-col gap-6">
            {years.map((y) => {
              const grouped = CATEGORY_ORDER.reduce((s, c) => s + (y.byCategory[c] ?? 0), 0);
              return (
                <div key={y.year} className="flex flex-col gap-2">
                  <div className="flex items-baseline justify-between gap-3 flex-wrap">
                    <p className="font-heading font-bold text-lg text-[var(--text)]">
                      {y.year}
                      {y.partial && <span className="ml-2 text-[11px] font-sans font-normal text-[var(--text-muted)]">partial year</span>}
                    </p>
                    <p className="text-xs font-mono text-[var(--text-muted)]">
                      {y.people} people ·{" "}
                      {y.logging === "top5" ? `top ${TOP_N_BEFORE} a day` : y.logging === "everyone" ? "everyone logged" : `everyone from ${switchLabel.replace(/, \d{4}$/, "")}`}
                    </p>
                  </div>
                  <div className="flex h-3 gap-[2px] rounded-full overflow-hidden">
                    {CATEGORY_ORDER.map((c) =>
                      (y.byCategory[c] ?? 0) > 0 ? (
                        <span
                          key={c}
                          title={`${CATEGORY_LABEL[c]} · ${Math.round(((y.byCategory[c] ?? 0) / grouped) * 100)}%`}
                          style={{ flexGrow: y.byCategory[c], backgroundColor: CATEGORY_COLOR[c as LabelCategory] }}
                        />
                      ) : null,
                    )}
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1">
                    {y.top.map((t, i) => (
                      <span key={t.name} className="inline-flex items-center gap-1.5 text-xs text-[var(--text)]">
                        <span className="font-mono text-[10px] text-[var(--text-muted)]">{i + 1}</span>
                        <span className="w-2 h-2 rounded-full" style={{ backgroundColor: CATEGORY_COLOR[t.category] }} />
                        {t.name}
                        <span className="font-mono text-[10px] text-[var(--text-muted)]">{Math.round((t.interactions / y.interactions) * 100)}%</span>
                      </span>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </Card>
      </div>
    </div>
  );
}

/** One row per group, one column per month. Opens scrolled to the newest month. */
function Eras({ rows, months, switchMonth }: { rows: GroupRow[]; months: string[]; switchMonth: string | null }) {
  if (rows.length === 0) return <p className="text-sm text-[var(--text-muted)]">No interactions in this period.</p>;
  const rowMax = rows.map((r) => Math.max(0.0001, ...r.shareByMonth));
  const CELL_H = "h-[14px]";
  return (
    <div className="flex gap-2">
      <div className="flex flex-col gap-[3px] shrink-0 w-28 sm:w-40">
        <span className="h-3" />
        {rows.map((r) => (
          <span key={r.id} className={`${CELL_H} flex items-center justify-between gap-1.5 text-[11px] leading-none`}>
            <span className="truncate text-[var(--text)]" title={r.name}>
              {r.name}
            </span>
            <span className="font-mono text-[9px] text-[var(--text-muted)] shrink-0">
              {r.share >= 0.01 ? `${Math.round(r.share * 100)}%` : "<1%"}
            </span>
          </span>
        ))}
      </div>
      {/* row-reverse with reversed columns: reads left→right, but opens scrolled to the newest month */}
      <div className="flex flex-row-reverse overflow-x-auto scrollbar-none gap-[3px] pb-1 min-w-0">
        {[...months].reverse().map((m) => {
          const i = months.indexOf(m);
          const mark = m.endsWith("-01") || i === 0 ? m.slice(0, 4) : "";
          return (
            <div
              key={m}
              className={`flex flex-col gap-[3px] shrink-0 ${m === switchMonth ? "pl-[3px] border-l-2 border-dashed border-[var(--text-muted)]/60" : ""}`}
              title={m === switchMonth ? "Logging everyone from here" : undefined}
            >
              <span className="relative h-3 w-[11px]">
                <span className="absolute left-0 top-0 text-[9px] leading-3 text-[var(--text-muted)] whitespace-nowrap font-mono">{mark}</span>
              </span>
              {rows.map((r, ri) => {
                const share = r.shareByMonth[i];
                const lvl = share === 0 ? 0 : Math.max(1, Math.ceil((share / rowMax[ri]) * 4));
                return (
                  <span
                    key={r.id}
                    title={`${r.name} · ${monthLabel(m)} · ${Math.round(share * 100)}% of interactions`}
                    className={`w-[11px] ${CELL_H} rounded-[3px] ${lvl === 0 ? "bg-[var(--surface-alt)]" : ""}`}
                    style={lvl ? { backgroundColor: CATEGORY_COLOR[r.category], opacity: ALPHA[lvl] } : undefined}
                  />
                );
              })}
            </div>
          );
        })}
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

function Footnote({ children }: { children: React.ReactNode }) {
  return <p className="text-[11px] text-[var(--text-muted)] mt-3">{children}</p>;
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

function Fact({ label, value, sub, color }: { label: string; value: string; sub?: string; color?: string }) {
  return (
    <div className="bg-[var(--surface)] rounded-[20px] border border-[var(--border)] p-4 sm:p-5 min-w-0">
      <p className="text-[10px] font-medium text-[var(--text-muted)] uppercase tracking-widest mb-2">{label}</p>
      <p className="flex items-center gap-2 font-heading font-bold text-lg text-[var(--text)] leading-tight">
        {color && <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: color }} />}
        <span className="truncate">{value}</span>
      </p>
      {sub && <p className="text-xs text-[var(--text-muted)] mt-1.5">{sub}</p>}
    </div>
  );
}
