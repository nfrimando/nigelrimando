"use client";

// App shell for every private page: desktop sidebar, phone bottom bar (Today · Log · Journal · Analysis · More).

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { Sheet, labelClass } from "./ui";

export const DAILY_TABS = ["Workouts", "Padel", "Transports", "Interactions", "Thoughts", "Expenses", "Habit Entries"] as const;
export const SETUP_TABS = ["Exercises", "Persons", "Habits", "Journal Questions"] as const;
export const ALL_TABS = ["Today", ...DAILY_TABS, ...SETUP_TABS] as const;
export type Tab = (typeof ALL_TABS)[number];
export type DailyTab = (typeof DAILY_TABS)[number];

/** Where the frame is: an /admin tab, or one of the standalone pages. */
export type FrameLocation = Tab | "Journal" | "Analysis";

const LAST_LOG_KEY = "admin:lastLogTab";

export const TAB_LABEL: Partial<Record<Tab, string>> = {
  "Habit Entries": "Habits log",
  "Journal Questions": "Journal questions",
  Persons: "People",
};
export const tabLabel = (t: Tab) => TAB_LABEL[t] ?? t;
export const tabHref = (t: Tab) => (t === "Today" ? "/admin" : `/admin?tab=${encodeURIComponent(t)}`);

export function isDailyTab(t: string): t is DailyTab {
  return (DAILY_TABS as readonly string[]).includes(t);
}

/** Remember the last daily section so the Log button returns to it. */
export function rememberLogTab(t: DailyTab) {
  try {
    localStorage.setItem(LAST_LOG_KEY, t);
  } catch {}
}

function lastLogTab(): DailyTab {
  try {
    const v = localStorage.getItem(LAST_LOG_KEY);
    if (v && isDailyTab(v)) return v;
  } catch {}
  return "Workouts";
}

// ── Icons (1.6px strokes, 20px) ─────────────────────────────────────────────

const P: Record<string, ReactNode> = {
  today: (
    <>
      <rect x="3" y="4.5" width="14" height="12.5" rx="3" />
      <path d="M3 8.5h14M7 2.75v3.5M13 2.75v3.5" />
    </>
  ),
  log: <path d="M10 4v12M4 10h12" />,
  journal: (
    <>
      <path d="M5 3.5h8.5A1.5 1.5 0 0 1 15 5v11.5H6.5A1.5 1.5 0 0 1 5 15V3.5Z" />
      <path d="M8 7.5h4M8 10.5h3" />
    </>
  ),
  analysis: <path d="M4 16V9M8.5 16V4.5M13 16v-5M17 16H3" />,
  more: (
    <>
      <circle cx="5" cy="10" r="0.6" />
      <circle cx="10" cy="10" r="0.6" />
      <circle cx="15" cy="10" r="0.6" />
    </>
  ),
  Workouts: <path d="M3 10h14M5.5 7v6M14.5 7v6M3 8.5v3M17 8.5v3" />,
  Padel: (
    <>
      <ellipse cx="8.5" cy="7.5" rx="4.5" ry="5" />
      <path d="m11.5 11.5 4.5 5" />
    </>
  ),
  Transports: (
    <>
      <circle cx="5.5" cy="13.5" r="2.5" />
      <circle cx="14.5" cy="13.5" r="2.5" />
      <path d="M5.5 13.5 8.5 7h4l2 6.5M7.5 7h3" />
    </>
  ),
  Interactions: (
    <>
      <circle cx="7.5" cy="7" r="2.75" />
      <path d="M2.75 16c.6-2.7 2.4-4 4.75-4s4.15 1.3 4.75 4" />
      <path d="M13 4.6a2.6 2.6 0 0 1 0 4.9M14.5 12.2c1.4.5 2.3 1.7 2.75 3.8" />
    </>
  ),
  Thoughts: <path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h7A2.5 2.5 0 0 1 16 5.5v5a2.5 2.5 0 0 1-2.5 2.5H9l-4 3.5V13A2.5 2.5 0 0 1 4 10.5v-5Z" />,
  Expenses: (
    <>
      <rect x="2.75" y="5" width="14.5" height="10" rx="2.5" />
      <circle cx="10" cy="10" r="2" />
    </>
  ),
  "Habit Entries": <path d="m4 10.5 3.5 3.5L16 5.5" />,
  Exercises: <path d="M4 15.5 9 5l3 6 2-3 2 7.5" />,
  Persons: (
    <>
      <circle cx="10" cy="7" r="3" />
      <path d="M4 16.5c.7-3 3-4.5 6-4.5s5.3 1.5 6 4.5" />
    </>
  ),
  Habits: (
    <>
      <rect x="3.5" y="3.5" width="13" height="13" rx="3" />
      <path d="m7 10 2 2 4-4.5" />
    </>
  ),
  "Journal Questions": (
    <>
      <circle cx="10" cy="10" r="7" />
      <path d="M8 8a2 2 0 1 1 2.8 1.8c-.5.3-.8.7-.8 1.2v.5M10 13.75v.25" />
    </>
  ),
  site: <path d="M8 4.5H5.5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h8a2 2 0 0 0 2-2V12M11 3.5h5.5V9M16.5 3.5 9 11" />,
  out: <path d="M8 4H5.5a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2H8M12 6.5 15.5 10 12 13.5M15.5 10H7.5" />,
};

export function NavIcon({ name, className = "" }: { name: string; className?: string }) {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className={`shrink-0 ${className}`}
    >
      {P[name]}
    </svg>
  );
}

// ── Frame ───────────────────────────────────────────────────────────────────

async function signOut(router: ReturnType<typeof useRouter>) {
  await fetch("/api/logout", { method: "POST" });
  router.push("/login");
}

function SideLink({ href, icon, label, active }: { href: string; icon: string; label: string; active: boolean }) {
  return (
    <Link
      href={href}
      scroll={false}
      aria-current={active ? "page" : undefined}
      className={`flex items-center gap-3 h-9 px-3 rounded-[10px] text-sm transition-colors duration-200 ${
        active ? "bg-[var(--surface)] text-[var(--text)] font-medium shadow-sm" : "text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface)]/60"
      }`}
    >
      <NavIcon name={icon} className={active ? "text-[var(--accent)]" : ""} />
      {label}
    </Link>
  );
}

function Sidebar({ at }: { at: FrameLocation }) {
  const router = useRouter();
  return (
    <aside className="hidden md:flex fixed inset-y-0 left-0 w-60 flex-col border-r border-[var(--border)] bg-[var(--surface-alt)]/40 px-3 py-5 overflow-y-auto">
      <Link href="/admin" className="flex items-center gap-2.5 px-3 mb-6">
        <span className="w-7 h-7 rounded-[9px] bg-[var(--accent)] text-white font-heading font-bold text-sm flex items-center justify-center">N</span>
        <span className="font-heading font-bold text-[15px] tracking-tight">Admin</span>
      </Link>
      <nav className="flex flex-col gap-0.5">
        <SideLink href="/admin" icon="today" label="Today" active={at === "Today"} />
        <p className={`${labelClass} px-3 mt-5 mb-1.5`}>Log</p>
        {DAILY_TABS.map((t) => (
          <SideLink key={t} href={tabHref(t)} icon={t} label={tabLabel(t)} active={at === t} />
        ))}
        <p className={`${labelClass} px-3 mt-5 mb-1.5`}>Reflect</p>
        <SideLink href="/admin/journal" icon="journal" label="Journal" active={at === "Journal"} />
        <SideLink href="/admin/analysis" icon="analysis" label="Analysis" active={at === "Analysis"} />
        <p className={`${labelClass} px-3 mt-5 mb-1.5`}>Setup</p>
        {SETUP_TABS.map((t) => (
          <SideLink key={t} href={tabHref(t)} icon={t} label={tabLabel(t)} active={at === t} />
        ))}
      </nav>
      <div className="mt-auto pt-6 flex flex-col gap-0.5">
        <SideLink href="/" icon="site" label="View site" active={false} />
        <button
          onClick={() => signOut(router)}
          className="flex items-center gap-3 h-9 px-3 rounded-[10px] text-sm text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface)]/60 transition-colors duration-200"
        >
          <NavIcon name="out" />
          Sign out
        </button>
      </div>
    </aside>
  );
}

function BottomBar({ at, onMore }: { at: FrameLocation; onMore: () => void }) {
  const [logHref, setLogHref] = useState<string>(tabHref("Workouts"));
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read localStorage after mount (not available on the server)
    setLogHref(tabHref(lastLogTab()));
  }, [at]);
  const isSetup = (SETUP_TABS as readonly string[]).includes(at);
  const items: { key: string; label: string; icon: string; href?: string; active: boolean }[] = [
    { key: "today", label: "Today", icon: "today", href: "/admin", active: at === "Today" },
    { key: "log", label: "Log", icon: "log", href: isDailyTab(at) ? tabHref(at) : logHref, active: isDailyTab(at) },
    { key: "journal", label: "Journal", icon: "journal", href: "/admin/journal", active: at === "Journal" },
    { key: "analysis", label: "Analysis", icon: "analysis", href: "/admin/analysis", active: at === "Analysis" },
    { key: "more", label: "More", icon: "more", active: isSetup },
  ];
  return (
    <nav
      aria-label="Main"
      className="md:hidden fixed inset-x-0 bottom-0 z-40 border-t border-[var(--border)] bg-[var(--surface)]/92 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-5 h-16">
        {items.map((it) => {
          const cls = `flex flex-col items-center justify-center gap-1 text-[10.5px] font-medium transition-colors duration-200 ${
            it.active ? "text-[var(--accent)]" : "text-[var(--text-muted)]"
          }`;
          const body = (
            <>
              <span className={`flex items-center justify-center w-12 h-7 rounded-full transition-colors duration-200 ${it.active ? "bg-[var(--accent)]/10" : ""}`}>
                <NavIcon name={it.icon} />
              </span>
              {it.label}
            </>
          );
          return it.href ? (
            <Link key={it.key} href={it.href} scroll={false} className={cls} aria-current={it.active ? "page" : undefined}>
              {body}
            </Link>
          ) : (
            <button key={it.key} type="button" onClick={onMore} className={cls}>
              {body}
            </button>
          );
        })}
      </div>
    </nav>
  );
}

function MoreSheet({ onClose, at }: { onClose: () => void; at: FrameLocation }) {
  const router = useRouter();
  const row = "flex items-center gap-3 min-h-12 px-3 rounded-[12px] text-sm hover:bg-[var(--surface-alt)] transition-colors duration-200";
  return (
    <Sheet title="More" onClose={onClose}>
      <p className={`${labelClass} mb-1.5`}>Setup</p>
      <div className="flex flex-col">
        {SETUP_TABS.map((t) => (
          <Link key={t} href={tabHref(t)} scroll={false} onClick={onClose} className={`${row} ${at === t ? "text-[var(--accent)] font-medium" : "text-[var(--text)]"}`}>
            <NavIcon name={t} />
            {tabLabel(t)}
          </Link>
        ))}
      </div>
      <div className="h-px bg-[var(--border)] my-3" />
      <Link href="/" className={`${row} text-[var(--text)]`}>
        <NavIcon name="site" />
        View site
      </Link>
      <button onClick={() => signOut(router)} className={`${row} w-full text-left text-[var(--warm)]`}>
        <NavIcon name="out" />
        Sign out
      </button>
    </Sheet>
  );
}

/** Scrollable underline switcher for the daily (Log) sections, shown on phones above the content. */
export function LogSwitcher({ at }: { at: DailyTab }) {
  return (
    <div className="md:hidden sticky top-0 z-20 -mx-4 px-2 bg-[var(--bg)]/92 backdrop-blur-md border-b border-[var(--border)] mb-4">
      <div className="flex overflow-x-auto scrollbar-none">
        {DAILY_TABS.map((t) => (
          <Link
            key={t}
            href={tabHref(t)}
            scroll={false}
            className={`relative shrink-0 px-3 h-11 flex items-center text-[13px] font-medium transition-colors duration-200 ${
              at === t ? "text-[var(--text)]" : "text-[var(--text-muted)]"
            }`}
          >
            {tabLabel(t)}
            {at === t && <span className="absolute left-3 right-3 bottom-0 h-0.5 rounded-full bg-[var(--accent)]" />}
          </Link>
        ))}
      </div>
    </div>
  );
}

/**
 * Wraps every private page. `width`: "app" (960px) for lists, "reading" (760px) for Journal.
 */
export default function AdminFrame({ at, children, width = "app" }: { at: FrameLocation; children: ReactNode; width?: "app" | "reading" }) {
  const [more, setMore] = useState(false);
  return (
    <div className="min-h-dvh">
      <Sidebar at={at} />
      <main className="md:pl-60">
        <div
          className={`mx-auto px-4 sm:px-6 md:px-10 pt-4 md:pt-10 pb-[calc(96px+env(safe-area-inset-bottom))] md:pb-16 ${
            width === "reading" ? "max-w-[760px]" : "max-w-[960px]"
          }`}
        >
          {isDailyTab(at) && <LogSwitcher at={at} />}
          {children}
        </div>
      </main>
      <BottomBar at={at} onMore={() => setMore(true)} />
      {more && <MoreSheet at={at} onClose={() => setMore(false)} />}
    </div>
  );
}
