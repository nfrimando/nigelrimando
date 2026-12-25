"use client";

import { useEffect } from "react";
import { useSearchParams } from "next/navigation";
import AdminFrame, { ALL_TABS, isDailyTab, rememberLogTab, type Tab } from "./AdminFrame";
import TodaySection from "./TodaySection";
import ExercisesSection from "./ExercisesSection";
import WorkoutsSection from "./WorkoutsSection";
import PadelSection from "./PadelSection";
import PersonsSection from "./PersonsSection";
import ThoughtsSection from "./ThoughtsSection";
import InteractionsSection from "./InteractionsSection";
import TransportsSection from "./TransportsSection";
import ExpensesSection from "./ExpensesSection";
import HabitsSection from "./HabitsSection";
import HabitEntriesSection from "./HabitEntriesSection";
import JournalQuestionsSection from "./JournalQuestionsSection";

// Old tab names keep working.
const ALIASES: Record<string, Tab> = { Sets: "Workouts", "Padel Sets": "Padel" };

function resolveTab(t: string | null): Tab {
  if (t && (ALL_TABS as readonly string[]).includes(t)) return t as Tab;
  if (t && ALIASES[t]) return ALIASES[t];
  return "Today";
}

export default function AdminShell() {
  const searchParams = useSearchParams();
  const tab = resolveTab(searchParams.get("tab"));

  useEffect(() => {
    if (isDailyTab(tab)) rememberLogTab(tab);
  }, [tab]);

  return (
    <AdminFrame at={tab}>
      {/* key: each section mounts fresh when switching tabs. */}
      <div key={tab} className="admin-fade-in">
        {tab === "Today" && <TodaySection />}
        {tab === "Workouts" && <WorkoutsSection />}
        {tab === "Padel" && <PadelSection />}
        {tab === "Transports" && <TransportsSection />}
        {tab === "Interactions" && <InteractionsSection />}
        {tab === "Thoughts" && <ThoughtsSection />}
        {tab === "Expenses" && <ExpensesSection />}
        {tab === "Habit Entries" && <HabitEntriesSection />}
        {tab === "Exercises" && <ExercisesSection />}
        {tab === "Persons" && <PersonsSection />}
        {tab === "Habits" && <HabitsSection />}
        {tab === "Journal Questions" && <JournalQuestionsSection />}
      </div>
    </AdminFrame>
  );
}
