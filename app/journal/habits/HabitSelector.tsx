"use client";

import { useRouter } from "next/navigation";
import { useTransition, useState } from "react";
import type { IconKind } from "@/lib/habits";
import { HabitGlyph } from "./icons";

export type SelectorHabit = {
  id: number;
  label: string;
  icon: IconKind;
  tint: string;
  rgb: string;
  /** Shade levels for the last 7 days, oldest first (-1 = not logged). */
  week: number[];
};

const ALPHA = [0, 0.3, 0.52, 0.76, 1];

export default function HabitSelector({ habits, selectedId }: { habits: SelectorHabit[]; selectedId: number }) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [pendingId, setPendingId] = useState<number | null>(null);
  const activeId = isPending && pendingId !== null ? pendingId : selectedId;

  function handleSelect(id: number) {
    if (id === selectedId || isPending) return;
    setPendingId(id);
    startTransition(() => {
      router.replace(`/journal/habits?habit=${id}`, { scroll: false });
    });
  }

  return (
    // Vertical padding (offset by negative margin) gives the lifted, ringed selected card room:
    // overflow-x-auto also clips the y-axis, which was cutting off its border and shadow.
    <div className="-mx-4 px-4 -mt-2 -mb-3 sm:mx-0 sm:px-0 overflow-x-auto sm:overflow-visible scrollbar-none snap-x">
      <div className="flex gap-3 sm:grid sm:grid-cols-5 w-max sm:w-auto pt-2 pb-4">
        {habits.map((h) => {
          const isSelected = h.id === activeId;
          const isLoading = isPending && h.id === pendingId;
          return (
            <button
              key={h.id}
              onClick={() => handleSelect(h.id)}
              aria-pressed={isSelected}
              className={`snap-start w-[128px] sm:w-auto shrink-0 text-left rounded-[16px] border p-3.5 transition-all duration-200 ${
                isSelected
                  ? "bg-[var(--surface)] -translate-y-0.5 shadow-[0_6px_20px_-10px_rgba(23,26,31,0.35)]"
                  : "bg-[var(--surface)]/60 border-[var(--border)] hover:bg-[var(--surface)] hover:-translate-y-0.5"
              }`}
              style={isSelected ? { borderColor: h.tint, boxShadow: `0 0 0 1px ${h.tint}, 0 6px 20px -10px rgba(${h.rgb},0.6)` } : undefined}
            >
              <div className="flex items-center justify-between">
                <span
                  className="grid place-items-center w-8 h-8 rounded-full"
                  style={{ backgroundColor: `rgba(${h.rgb},0.12)`, color: h.tint }}
                >
                  {isLoading ? (
                    <span
                      className="inline-block w-3.5 h-3.5 rounded-full border-2 border-t-transparent animate-spin"
                      style={{ borderColor: h.tint, borderTopColor: "transparent" }}
                    />
                  ) : (
                    <HabitGlyph kind={h.icon} size={18} color={h.tint} />
                  )}
                </span>
              </div>
              <p
                className={`mt-2.5 font-heading font-bold text-sm tracking-tight ${
                  isSelected ? "text-[var(--text)]" : "text-[var(--text-muted)]"
                }`}
              >
                {h.label}
              </p>
              <div className="mt-2 flex gap-[3px]" aria-label="last 7 days">
                {h.week.map((lvl, i) => (
                  <span
                    key={i}
                    className="h-1.5 flex-1 rounded-full"
                    style={{
                      backgroundColor: lvl <= 0 ? "var(--surface-alt)" : `rgba(${h.rgb},${ALPHA[lvl]})`,
                      outline: lvl < 0 ? "1px dashed #D5CBBF" : undefined,
                      outlineOffset: -1,
                    }}
                  />
                ))}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
