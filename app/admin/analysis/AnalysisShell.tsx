"use client";

import { useSearchParams, useRouter } from "next/navigation";
import AdminFrame from "@/app/admin/AdminFrame";
import { PageHeader, Segmented } from "@/app/admin/ui";
import ExpensesAnalysis from "./ExpensesAnalysis";

const TABS = ["Expenses"] as const;
type Tab = (typeof TABS)[number];

function isValidTab(t: string | null): t is Tab {
  return TABS.includes(t as Tab);
}

export default function AnalysisShell() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabParam = searchParams.get("tab");
  const activeTab: Tab = isValidTab(tabParam) ? tabParam : "Expenses";

  function setTab(tab: Tab) {
    router.replace(`/admin/analysis?tab=${encodeURIComponent(tab)}`, { scroll: false });
  }

  return (
    <AdminFrame at="Analysis">
      <PageHeader title="Analysis" subtitle="Tap a bar or a table cell to see the rows behind it" />
      {/* One tab today; the switcher appears once there is a second. */}
      {TABS.length > 1 && (
        <Segmented
          value={activeTab}
          onChange={setTab}
          options={TABS.map((t) => ({ value: t, label: t }))}
          className="mb-4 sm:max-w-sm"
        />
      )}
      {activeTab === "Expenses" && <ExpensesAnalysis />}
    </AdminFrame>
  );
}
