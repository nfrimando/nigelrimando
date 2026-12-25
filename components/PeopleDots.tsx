// Homepage teaser for /journal/interactions: one dot per person I spent time with, per day, coloured by
// group category. Server component. Receives categories only, never names.
import { CATEGORY_COLOR, CATEGORY_LABEL, CATEGORY_ORDER } from "@/lib/interactions-stats";
import type { LabelCategory } from "@/lib/people";

export type DotDay = { date: string; categories: (LabelCategory | null)[] };

const UNGROUPED = "#D9D2C8";

function dayLabel(date: string): string {
  const [y, m, d] = date.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
}

/** A strip of day columns; each is a 2-wide stack of dots that grows upward, so busy days stand taller. */
export function PeopleDotsStrip({ days, id }: { days: DotDay[]; id: string }) {
  const rank = (c: LabelCategory | null) => (c ? CATEGORY_ORDER.indexOf(c) : CATEGORY_ORDER.length);
  return (
    <>
      <div id={id} className="overflow-x-auto scrollbar-none">
        <div className="flex items-end justify-between gap-2 min-w-max">
          {days.map((d) => {
            const sorted = [...d.categories].sort((a, b) => rank(a) - rank(b));
            return (
              <div
                key={d.date}
                title={`${dayLabel(d.date)} · ${d.categories.length} ${d.categories.length === 1 ? "person" : "people"}`}
                className="flex flex-col items-center gap-1.5"
              >
                <div className="flex flex-wrap-reverse gap-[3px] w-[21px]">
                  {sorted.map((c, i) => (
                    <span
                      key={i}
                      className="w-[9px] h-[9px] rounded-full"
                      style={{ backgroundColor: c ? CATEGORY_COLOR[c] : UNGROUPED }}
                    />
                  ))}
                </div>
                <span className="text-[10px] text-muted font-mono">{d.date.slice(8)}</span>
              </div>
            );
          })}
        </div>
      </div>
      <script dangerouslySetInnerHTML={{ __html: `document.getElementById(${JSON.stringify(id)}).scrollLeft=99999` }} />
    </>
  );
}

export function PeopleDotsLegend({ days }: { days: DotDay[] }) {
  const present = CATEGORY_ORDER.filter((c) => days.some((d) => d.categories.includes(c)));
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1">
      {present.map((c) => (
        <span key={c} className="inline-flex items-center gap-1.5 text-[11px] text-muted">
          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: CATEGORY_COLOR[c] }} />
          {CATEGORY_LABEL[c]}
        </span>
      ))}
    </div>
  );
}
