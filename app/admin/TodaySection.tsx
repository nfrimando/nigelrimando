"use client";

// Today: one screen for the whole day (any day), built from existing APIs, with quick-adds that
// reuse each section's own sheets.

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import type { Habit, JournalAnswer, JournalQuestion, Thought } from "@/lib/schema";
import { NavIcon, tabHref } from "./AdminFrame";
import { JotSheet } from "./journal/JotSheet";
import { ExpenseSheet } from "./ExpensesSection";
import { HabitDaySheet, entryText, entryTone, fetchEntriesFor, fetchHabitList, type EntryRow } from "./HabitEntriesSection";
import { NewTripSheet } from "./TransportsSection";
import { LogInteractionsSheet } from "./InteractionsSection";
import { NewWorkoutSheet, type WorkoutSummary } from "./WorkoutsSection";
import { Card, Spinner, formatDay, iconBtn, isMoneyBack, labelClass, peso, relativeDay, shiftDay, signedPeso, todayPH, useFeedback } from "./ui";

type DayContext = {
  interactions: { id: number; personName: string | null; personNickname: string | null; note: string | null; sentiment: number | null; labels: string[] }[];
  gymSets: number;
  padelSets: number;
  trips: number;
  expenses: { count: number; total: number; back: number };
};
type JournalDay = { questions: JournalQuestion[]; answers: JournalAnswer[]; jots: Thought[]; context: DayContext };
type Quick = "jot" | "expense" | "trip" | "people" | "habits" | "workout" | null;

const sentimentDot = (s: number | null) =>
  s == null ? "bg-[var(--border)]" : s > 0 ? "bg-[var(--success)]" : s < 0 ? "bg-[var(--warm)]" : "bg-[var(--text-muted)]/50";

function Tile({
  icon,
  title,
  value,
  sub,
  href,
  onAdd,
  addLabel,
  children,
  empty,
}: {
  icon: string;
  title: string;
  value?: React.ReactNode;
  sub?: React.ReactNode;
  href: string;
  onAdd?: () => void;
  addLabel: string;
  children?: React.ReactNode;
  empty?: boolean;
}) {
  return (
    <Card className={`flex flex-col ${empty ? "bg-[var(--surface)]/70" : ""}`}>
      <div className="flex items-start gap-3 px-4 pt-4 pb-3">
        <span className={`w-9 h-9 rounded-[12px] flex items-center justify-center shrink-0 ${empty ? "bg-[var(--surface-alt)] text-[var(--text-muted)]" : "bg-[var(--accent)]/10 text-[var(--accent)]"}`}>
          <NavIcon name={icon} />
        </span>
        <Link href={href} className="flex-1 min-w-0 group">
          <span className={labelClass}>{title}</span>
          <span className="block font-heading font-bold text-xl tracking-tight text-[var(--text)] leading-tight mt-0.5 group-hover:underline decoration-[var(--border)] underline-offset-4">
            {value}
          </span>
          {sub && <span className="block text-xs text-[var(--text-muted)] truncate mt-0.5">{sub}</span>}
        </Link>
        {onAdd && (
          <button onClick={onAdd} className={`${iconBtn} -mr-1.5 -mt-1 border border-[var(--border)]`} aria-label={addLabel} title={addLabel}>
            <NavIcon name="log" />
          </button>
        )}
      </div>
      {children && <div className="px-4 pb-4 -mt-1">{children}</div>}
    </Card>
  );
}

export default function TodaySection() {
  const { toast } = useFeedback();
  const today = todayPH();
  const [date, setDate] = useState(today);
  const [day, setDay] = useState<JournalDay | null>(null);
  const [habits, setHabits] = useState<Habit[]>([]);
  const [entries, setEntries] = useState<EntryRow[]>([]);
  const [recentWorkouts, setRecentWorkouts] = useState<WorkoutSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [quick, setQuick] = useState<Quick>(null);

  const load = useCallback(async (d: string) => {
    setLoading(true);
    const [j, e] = await Promise.all([fetch(`/api/admin/journal/${d}`).then((r) => (r.ok ? r.json() : null)), fetchEntriesFor(d)]);
    setDay(j);
    setEntries(e);
    setLoading(false);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-mount; state is set after the await
    load(date);
  }, [date, load]);
  useEffect(() => {
    fetchHabitList().then(setHabits);
    fetch("/api/admin/workouts?page=1&limit=6")
      .then((r) => (r.ok ? r.json() : { data: [] }))
      .then((j) => setRecentWorkouts(j.data ?? []));
  }, []);

  const reload = () => load(date);
  const saved = (msg: string) => {
    setQuick(null);
    reload();
    toast(msg);
  };

  const c = day?.context;
  const jots = day?.jots ?? [];
  const activeHabits = habits.filter((h) => h.isActive);
  const habitById = new Map(habits.map((h) => [h.id, h]));

  // Journal status, same rule as the journal: complete = every active required question answered.
  const answered = new Set((day?.answers ?? []).map((a) => a.questionId));
  const required = (day?.questions ?? []).filter((q) => q.isActive && q.isRequired);
  const journalStatus = !day || answered.size === 0 ? "not started" : required.every((q) => answered.has(q.id)) ? "complete" : "partial";

  const isToday = date === today;

  return (
    <div className="flex flex-col gap-4">
      {/* Date header */}
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm text-[var(--text-muted)]">{isToday ? new Date().toLocaleDateString("en-US", { weekday: "long" }) : "Looking back"}</p>
          <h1 className="font-heading font-bold text-[28px] sm:text-[32px] leading-none tracking-tight text-[var(--text)] flex items-center gap-2 mt-1">
            {relativeDay(date)}
            {loading && <Spinner />}
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-1">{formatDay(date, true)}</p>
        </div>
        <div className="flex items-center gap-1">
          <button onClick={() => setDate(shiftDay(date, -1))} className={`${iconBtn} border border-[var(--border)] bg-[var(--surface)]`} aria-label="Previous day">
            ‹
          </button>
          {!isToday && (
            <button onClick={() => setDate(today)} className="h-10 px-3 rounded-full text-xs font-medium border border-[var(--border)] bg-[var(--surface)] text-[var(--text)]">
              Today
            </button>
          )}
          <button onClick={() => setDate(shiftDay(date, 1))} disabled={isToday} className={`${iconBtn} border border-[var(--border)] bg-[var(--surface)]`} aria-label="Next day">
            ›
          </button>
        </div>
      </div>

      {/* Journal */}
      <Link
        href={`/admin/journal?date=${date}`}
        className={`flex items-center gap-3 rounded-[20px] px-4 py-4 transition-colors duration-200 ${
          journalStatus === "complete" ? "bg-[var(--success)]/10 border border-[var(--success)]/25" : "bg-[var(--accent)] text-white shadow-sm hover:bg-[var(--accent-hover)]"
        }`}
      >
        <NavIcon name="journal" />
        <span className="flex-1 min-w-0">
          <span className={`block text-sm font-semibold ${journalStatus === "complete" ? "text-[var(--text)]" : ""}`}>
            {journalStatus === "complete" ? "Journal done" : journalStatus === "partial" ? "Finish tonight’s journal" : isToday ? "Tonight’s journal" : "Journal for this day"}
          </span>
          <span className={`block text-xs ${journalStatus === "complete" ? "text-[var(--text-muted)]" : "text-white/75"}`}>
            {answered.size} of {(day?.questions ?? []).filter((q) => q.isActive).length} answered
          </span>
        </span>
        <span aria-hidden>→</span>
      </Link>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Tile
          icon="Interactions"
          title="People"
          value={c ? (c.interactions.length ? `${c.interactions.length} ${c.interactions.length === 1 ? "person" : "people"}` : "Nobody yet") : "—"}
          sub={c && c.interactions.length ? `${c.interactions.filter((i) => (i.sentiment ?? 0) > 0).length} lifted the day` : undefined}
          href={tabHref("Interactions")}
          onAdd={() => setQuick("people")}
          addLabel="Log people"
          empty={!c?.interactions.length}
        >
          {c && c.interactions.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {c.interactions.slice(0, 12).map((i) => (
                <span key={i.id} className="inline-flex items-center gap-1.5 rounded-full bg-[var(--surface-alt)] px-2.5 py-1 text-xs text-[var(--text)]" title={i.note ?? undefined}>
                  <span className={`w-1.5 h-1.5 rounded-full ${sentimentDot(i.sentiment)}`} />
                  {i.personNickname || i.personName || "Note"}
                </span>
              ))}
            </div>
          )}
        </Tile>

        <Tile
          icon="Habit Entries"
          title="Habits"
          value={activeHabits.length ? `${entries.length} / ${activeHabits.length}` : "—"}
          sub={activeHabits.length ? (entries.length >= activeHabits.length ? "All logged" : "logged") : "No active habits"}
          href={tabHref("Habit Entries")}
          onAdd={activeHabits.length ? () => setQuick("habits") : undefined}
          addLabel="Log habits"
          empty={!entries.length}
        >
          {entries.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {entries.map((e) => {
                const h = habitById.get(e.habitId) ?? { valueType: "binary", label: e.habitLabel };
                return (
                  <span key={e.id} className={`rounded-full px-2.5 py-1 text-[11px] font-medium ${entryTone(h, e.numericValue)}`}>
                    {entryText({ ...h, label: e.habitLabel }, e.numericValue)}
                  </span>
                );
              })}
            </div>
          )}
        </Tile>

        <Tile
          icon="Workouts"
          title="Gym"
          value={c ? (c.gymSets ? `${c.gymSets} sets` : "Rest day") : "—"}
          href={tabHref("Workouts")}
          onAdd={() => setQuick("workout")}
          addLabel="New workout"
          empty={!c?.gymSets}
        />
        <Tile
          icon="Padel"
          title="Padel"
          value={c ? (c.padelSets ? `${c.padelSets} sets` : "No padel") : "—"}
          href={c?.padelSets ? `/admin/padel/${date}` : tabHref("Padel")}
          onAdd={() => (window.location.href = `/admin/padel/${date}`)}
          addLabel="Log padel for this day"
          empty={!c?.padelSets}
        />
        <Tile
          icon="Transports"
          title="Trips"
          value={c ? (c.trips ? `${c.trips} ${c.trips === 1 ? "trip" : "trips"}` : "No trips") : "—"}
          href={tabHref("Transports")}
          onAdd={() => setQuick("trip")}
          addLabel="New trip"
          empty={!c?.trips}
        />
        <Tile
          icon="Expenses"
          title="Spent"
          value={c ? (c.expenses.count ? signedPeso(c.expenses.total, 0) : "₱0") : "—"}
          sub={
            c && c.expenses.count
              ? `${c.expenses.count} ${c.expenses.count === 1 ? "item" : "items"}${c.expenses.back > 0 ? ` · ${peso(c.expenses.back, 0)} back` : ""}`
              : undefined
          }
          href={tabHref("Expenses")}
          onAdd={() => setQuick("expense")}
          addLabel="New expense"
          empty={!c?.expenses.count}
        />

        <div className="sm:col-span-2">
          <Tile
            icon="jot"
            title="Jots"
            value={day ? (jots.length ? `${jots.length} captured` : "None yet") : "—"}
            href={`/admin/journal?date=${date}`}
            onAdd={() => setQuick("jot")}
            addLabel="New jot"
            empty={!jots.length}
          >
            {jots.length > 0 && (
              <ul className="flex flex-col gap-2">
                {jots.slice(-3).map((t) => (
                  <li key={t.id} className="text-sm text-[var(--text)] leading-relaxed line-clamp-3 border-l-2 border-[var(--border)] pl-3">
                    {t.thought}
                  </li>
                ))}
              </ul>
            )}
          </Tile>
        </div>
      </div>

      {quick === "jot" && <JotSheet defaultDate={date} onClose={() => setQuick(null)} onSaved={() => saved("Jot added")} />}
      {quick === "expense" && <ExpenseSheet defaultDate={date} onClose={() => setQuick(null)} onSaved={(r) => saved(`Added ${isMoneyBack(r.amount) ? "money back " : ""}${signedPeso(r.amount)}`)} />}
      {quick === "trip" && <NewTripSheet date={date} onClose={() => setQuick(null)} onSaved={() => saved("Trip added")} />}
      {quick === "people" && <LogInteractionsSheet date={date} onClose={() => setQuick(null)} onSaved={() => saved("Logged")} />}
      {quick === "habits" && <HabitDaySheet date={date} habits={habits} onClose={() => setQuick(null)} onSaved={() => saved("Habits saved")} />}
      {quick === "workout" && <NewWorkoutSheet recent={recentWorkouts} defaultDate={date} onClose={() => setQuick(null)} />}
    </div>
  );
}
