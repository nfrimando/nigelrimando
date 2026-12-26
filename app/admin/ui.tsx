"use client";

// Admin design system: one source for every private screen. Mobile-first; follows the
// CLAUDE.md tokens (colours via CSS vars, 20px cards, 14px buttons, 180–220ms fade/slide).

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import type { Exercise } from "@/lib/schema";

export type ExerciseOption = Exercise & { setCount: number; lastUsed: string | null };

// ── Class tokens ────────────────────────────────────────────────────────────

const focusRing = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 focus-visible:ring-offset-1";

export const inputClass =
  "w-full min-h-11 px-3.5 py-2 rounded-[14px] border border-[var(--border)] bg-[var(--surface)] text-[var(--text)] text-sm placeholder:text-[var(--text-muted)]/70 transition-[border-color,box-shadow] duration-200 focus:outline-none focus:border-[var(--accent)] focus:ring-4 focus:ring-[var(--accent)]/10 disabled:opacity-60";
export const primaryBtn = `bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-medium min-h-11 px-5 rounded-[14px] shadow-sm transition-colors duration-200 disabled:opacity-50 disabled:shadow-none whitespace-nowrap inline-flex items-center justify-center gap-2 ${focusRing}`;
export const secondaryBtn = `bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] hover:bg-[var(--surface-alt)] text-sm font-medium min-h-11 px-5 rounded-[14px] transition-colors duration-200 whitespace-nowrap inline-flex items-center justify-center gap-2 disabled:opacity-50 ${focusRing}`;
export const ghostBtn = `text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-alt)] text-sm font-medium min-h-11 px-3 rounded-[14px] transition-colors duration-200 whitespace-nowrap inline-flex items-center justify-center gap-2 disabled:opacity-50 ${focusRing}`;
export const dangerBtn = `bg-[var(--warm)] hover:opacity-90 text-white text-sm font-medium min-h-11 px-5 rounded-[14px] transition-opacity duration-200 whitespace-nowrap inline-flex items-center justify-center gap-2 disabled:opacity-50 ${focusRing}`;
export const iconBtn = `w-10 h-10 rounded-full inline-flex items-center justify-center text-[var(--text-muted)] hover:text-[var(--text)] hover:bg-[var(--surface-alt)] transition-colors duration-200 disabled:opacity-40 ${focusRing}`;
export const labelClass = "text-[11px] font-semibold text-[var(--text-muted)] uppercase tracking-[0.08em]";

/** Pill toggle (filters, pickers). */
export const chip = (on: boolean) =>
  `inline-flex items-center gap-1.5 min-h-9 px-3 rounded-full text-xs font-medium border transition-colors duration-200 ${focusRing} ${
    on
      ? "bg-[var(--accent)] border-[var(--accent)] text-white"
      : "bg-[var(--surface)] border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)] hover:border-[var(--text-muted)]/40"
  }`;

// ── Dates & numbers ─────────────────────────────────────────────────────────

export function todayPH(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
}

/** "2026-12-24" → "Thu, Dec 24" (adds the year when it isn't the current one). */
export function formatDay(date: string, withYear?: boolean): string {
  const [y, m, d] = date.split("-").map(Number);
  const showYear = withYear ?? y !== Number(todayPH().slice(0, 4));
  return new Date(y, m - 1, d).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
    ...(showYear ? { year: "numeric" } : {}),
  });
}

/** 'YYYY-MM-DD' ± days, as a local date. */
export function shiftDay(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const dt = new Date(y, m - 1, d + days);
  return [dt.getFullYear(), String(dt.getMonth() + 1).padStart(2, "0"), String(dt.getDate()).padStart(2, "0")].join("-");
}

/** "Today", "Yesterday", "Tomorrow" or formatDay(). */
export function relativeDay(date: string): string {
  const today = todayPH();
  if (date === today) return "Today";
  if (date === shiftDay(today, -1)) return "Yesterday";
  if (date === shiftDay(today, 1)) return "Tomorrow";
  return formatDay(date);
}

/** ₱1,234.50 */
export function peso(v: number, decimals = 2): string {
  return `₱${v.toLocaleString("en-PH", { minimumFractionDigits: decimals, maximumFractionDigits: decimals })}`;
}

/** An expense with a negative amount is money back: someone paid me back (who goes in `notes`). */
export function isMoneyBack(amount: number): boolean {
  return amount < 0;
}

/** Expense amount as shown to a person: "₱120.00" spent, "+₱900.00" money back. */
export function signedPeso(amount: number, decimals = 2): string {
  return amount < 0 ? `+${peso(-amount, decimals)}` : peso(amount, decimals);
}

/** Net and money-back totals of a set of expenses (net = spent − back). */
export function expenseTotals(rows: { amount: number }[]): { net: number; back: number } {
  let net = 0;
  let back = 0;
  for (const r of rows) {
    net += r.amount;
    if (r.amount < 0) back -= r.amount;
  }
  return { net, back };
}

export function MoneyBackBadge() {
  return (
    <span className="inline-flex items-center rounded-full bg-[var(--success)]/12 px-2 py-0.5 text-[11px] font-medium leading-none text-[var(--success)]">
      Money back
    </span>
  );
}

/** Compact number: 72.5 → "72.5", 80 → "80". */
export function n(v: number | null | undefined): string {
  if (v == null) return "—";
  return Number.isInteger(v) ? String(v) : String(Math.round(v * 100) / 100);
}

/** One set as "80×8", "BW×10", "30s", "200m". */
export function setLabel(
  s: { value: number | null; actual: number | null; planned?: number | null },
  type: string = "reps",
): string {
  const reps = s.actual ?? s.planned ?? null;
  const unit = type === "seconds" ? "s" : type === "distance" ? "m" : "";
  if (unit) return `${s.value != null ? `${n(s.value)}×` : ""}${n(reps)}${unit}`;
  return `${s.value != null ? n(s.value) : "BW"}×${n(reps)}`;
}

// ── Small pieces ────────────────────────────────────────────────────────────

export function Spinner({ light }: { light?: boolean }) {
  return (
    <span
      role="status"
      aria-label="Loading"
      className={`inline-block w-3.5 h-3.5 rounded-full border-2 border-t-transparent animate-spin ${light ? "border-white" : "border-[var(--accent)]"}`}
    />
  );
}

export function SaveStatus({ pending, failed }: { pending: number; failed: boolean }) {
  if (pending > 0)
    return (
      <span className="text-xs text-[var(--text-muted)] inline-flex items-center gap-2">
        <Spinner /> Saving…
      </span>
    );
  if (failed) return <span className="text-xs text-red-600">Couldn’t save. Check connection.</span>;
  return <span className="text-xs text-[var(--success)]">Saved</span>;
}

/** Top bar for full-screen editors (no tab bar): back link, centred title, status on the right. */
export function EditorHeader({ back, backLabel, title, right }: { back: string; backLabel: string; title?: ReactNode; right?: ReactNode }) {
  return (
    <header className="sticky top-0 z-30 bg-[var(--bg)]/90 backdrop-blur-md border-b border-[var(--border)] pt-[env(safe-area-inset-top)]">
      <div className="max-w-[760px] mx-auto px-2 sm:px-4 h-14 grid grid-cols-[1fr_auto_1fr] items-center gap-2">
        <Link href={back} className={`${ghostBtn} !px-2 justify-self-start`}>
          <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
            <path d="M10 3.5 5.5 8 10 12.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          {backLabel}
        </Link>
        <span className="text-sm font-semibold text-[var(--text)] truncate text-center max-w-[45vw]">{title}</span>
        <span className="justify-self-end pr-2">{right}</span>
      </div>
    </header>
  );
}

export function Card({ children, className = "", as: As = "div" }: { children: ReactNode; className?: string; as?: "div" | "section" | "li" }) {
  return (
    <As className={`bg-[var(--surface)] rounded-[20px] border border-[var(--border)] shadow-[0_1px_2px_rgba(23,26,31,0.04)] ${className}`}>
      {children}
    </As>
  );
}

/** Screen title row: title + optional count/subtitle on the left, actions on the right. */
export function PageHeader({
  title,
  subtitle,
  busy,
  actions,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  busy?: boolean;
  actions?: ReactNode;
}) {
  return (
    <div className="flex items-end justify-between gap-3 mb-4">
      <div className="min-w-0">
        <h1 className="font-heading font-bold text-[22px] sm:text-2xl leading-tight tracking-tight text-[var(--text)] flex items-center gap-2">
          <span className="truncate">{title}</span>
          {busy && <Spinner />}
        </h1>
        {subtitle && <p className="text-sm text-[var(--text-muted)] mt-0.5 truncate">{subtitle}</p>}
      </div>
      {actions && <div className="flex items-center gap-2 shrink-0">{actions}</div>}
    </div>
  );
}

/** Labelled block inside a page or sheet. */
export function Section({ label, action, children, className = "" }: { label: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={`flex flex-col gap-2 ${className}`}>
      <div className="flex items-center justify-between gap-2 min-h-6">
        <span className={labelClass}>{label}</span>
        {action}
      </div>
      {children}
    </section>
  );
}

export function EmptyState({ title, hint, action }: { title: string; hint?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center text-center gap-2 py-12 px-6">
      <p className="text-sm font-medium text-[var(--text)]">{title}</p>
      {hint && <p className="text-sm text-[var(--text-muted)] max-w-xs">{hint}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/** Placeholder rows while a list loads for the first time. */
export function Skeleton({ rows = 5 }: { rows?: number }) {
  return (
    <Card className="overflow-hidden">
      <ul className="divide-y divide-[var(--border)]" aria-hidden>
        {Array.from({ length: rows }, (_, i) => (
          <li key={i} className="flex items-center gap-3 px-4 h-16">
            <span className="w-9 h-9 rounded-full bg-[var(--surface-alt)] animate-pulse" />
            <span className="flex-1 flex flex-col gap-2">
              <span className="h-3 w-2/5 rounded bg-[var(--surface-alt)] animate-pulse" />
              <span className="h-2.5 w-3/5 rounded bg-[var(--surface-alt)]/70 animate-pulse" />
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** A card holding rows separated by hairlines. */
export function List({ children, className = "" }: { children: ReactNode; className?: string }) {
  return (
    <Card className={`overflow-hidden ${className}`}>
      <ul className="divide-y divide-[var(--border)]">{children}</ul>
    </Card>
  );
}

/**
 * One tappable row: leading (avatar/icon), title, meta line, trailing value, chevron.
 * Fixed structure, so it never reflows when tapped; edits happen in a Sheet.
 */
export function ListRow({
  leading,
  title,
  meta,
  trailing,
  onClick,
  href,
  chevron = true,
  selected,
  before,
  after,
}: {
  leading?: ReactNode;
  title: ReactNode;
  meta?: ReactNode;
  trailing?: ReactNode;
  onClick?: () => void;
  href?: string;
  chevron?: boolean;
  selected?: boolean;
  /** Rendered outside the tappable area (e.g. a checkbox). */
  before?: ReactNode;
  /** Rendered after the tappable area (e.g. a switch); never inside the row's button. */
  after?: ReactNode;
}) {
  const inner = (
    <>
      {leading && <span className="shrink-0">{leading}</span>}
      <span className="flex-1 min-w-0">
        <span className="block text-sm font-medium text-[var(--text)] truncate">{title}</span>
        {meta && <span className="block text-xs text-[var(--text-muted)] truncate mt-0.5">{meta}</span>}
      </span>
      {trailing && <span className="shrink-0 text-right">{trailing}</span>}
      {chevron && (onClick || href) && (
        <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden className="shrink-0 text-[var(--text-muted)]/60">
          <path d="M6 3.5 10.5 8 6 12.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      )}
    </>
  );
  const cls = `flex flex-1 min-w-0 items-center gap-3 py-3 text-left ${focusRing} rounded-[10px]`;
  return (
    <li
      className={`flex items-center gap-3 px-4 min-h-[60px] transition-colors duration-200 ${
        selected ? "bg-[var(--accent)]/[0.06]" : onClick || href ? "hover:bg-[var(--surface-alt)]/50" : ""
      }`}
    >
      {before}
      {href ? (
        <Link href={href} className={cls}>
          {inner}
        </Link>
      ) : onClick ? (
        <button type="button" onClick={onClick} className={cls}>
          {inner}
        </button>
      ) : (
        <div className={cls}>{inner}</div>
      )}
      {after}
    </li>
  );
}

/** Sticky day heading for date-grouped lists. */
export function DateHeading({ date, right }: { date: string; right?: ReactNode }) {
  return (
    <div className="sticky top-0 md:top-0 z-10 -mx-4 px-4 sm:mx-0 sm:px-1 py-2 bg-[var(--bg)]/90 backdrop-blur flex items-baseline justify-between gap-2">
      <span className="text-[13px] font-semibold text-[var(--text)]">
        {relativeDay(date)}
        {relativeDay(date) !== formatDay(date) && <span className="font-normal text-[var(--text-muted)]"> · {formatDay(date)}</span>}
      </span>
      {right && <span className="text-xs text-[var(--text-muted)] font-mono tabular-nums">{right}</span>}
    </div>
  );
}

/** Labelled form control with optional hint/error. */
export function Field({ label, hint, error, children }: { label: ReactNode; hint?: ReactNode; error?: ReactNode; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-1.5 min-w-0">
      <span className={labelClass}>{label}</span>
      {children}
      {error ? <span className="text-xs text-red-600">{error}</span> : hint ? <span className="text-xs text-[var(--text-muted)]">{hint}</span> : null}
    </label>
  );
}

/** 2–4 way switch. */
export function Segmented<T extends string>({
  value,
  options,
  onChange,
  className = "",
}: {
  value: T;
  options: { value: T; label: ReactNode }[];
  onChange: (v: T) => void;
  className?: string;
}) {
  return (
    <div role="tablist" className={`grid gap-1 rounded-[14px] bg-[var(--surface-alt)] p-1 ${className}`} style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          role="tab"
          aria-selected={value === o.value}
          onClick={() => onChange(o.value)}
          className={`min-h-9 px-3 rounded-[10px] text-xs font-medium transition-colors duration-200 ${focusRing} ${
            value === o.value ? "bg-[var(--surface)] text-[var(--text)] shadow-sm" : "text-[var(--text-muted)] hover:text-[var(--text)]"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** On/off switch. */
export function Switch({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={(e) => {
        e.stopPropagation();
        onChange(!checked);
      }}
      className={`relative shrink-0 w-11 h-6 rounded-full transition-colors duration-200 disabled:opacity-50 ${focusRing} ${checked ? "bg-[var(--success)]" : "bg-[var(--border)]"}`}
    >
      <span className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform duration-200 ${checked ? "translate-x-5" : ""}`} />
    </button>
  );
}

/** − value + for counts. */
export function Stepper({ value, onChange, min = 0, max = 9999, step = 1 }: { value: number; onChange: (v: number) => void; min?: number; max?: number; step?: number }) {
  return (
    <div className="inline-flex items-center rounded-[14px] border border-[var(--border)] bg-[var(--surface)]">
      <button type="button" onClick={() => onChange(Math.max(min, value - step))} disabled={value <= min} className={`${iconBtn} rounded-[14px]`} aria-label="Decrease">
        −
      </button>
      <span className="w-10 text-center font-mono text-sm tabular-nums">{n(value)}</span>
      <button type="button" onClick={() => onChange(Math.min(max, value + step))} disabled={value >= max} className={`${iconBtn} rounded-[14px]`} aria-label="Increase">
        +
      </button>
    </div>
  );
}

/** Search input with a clear button; `onChange` fires on every keystroke (filter live). */
export function SearchField({
  value,
  onChange,
  placeholder = "Search…",
  className = "",
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
}) {
  return (
    <div className={`relative ${className}`}>
      <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)]">
        <circle cx="7" cy="7" r="4.75" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="m10.5 10.5 3 3" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      </svg>
      <input
        type="search"
        value={value}
        autoFocus={autoFocus}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape" && value) {
            e.stopPropagation();
            onChange("");
          }
        }}
        placeholder={placeholder}
        className={`${inputClass} pl-10 pr-10 [&::-webkit-search-cancel-button]:hidden`}
      />
      {value && (
        <button type="button" onClick={() => onChange("")} className="absolute right-1.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full text-[var(--text-muted)] hover:bg-[var(--surface-alt)]" aria-label="Clear search">
          ✕
        </button>
      )}
    </div>
  );
}

/** `value` that settles `ms` after the last change (for server-side search). */
export function useDebounced<T>(value: T, ms = 250): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

/** "Load more" button for paged lists (appends; never resets scroll). */
export function LoadMore({ onClick, loading, label = "Load more" }: { onClick: () => void; loading?: boolean; label?: string }) {
  return (
    <div className="flex justify-center pt-2">
      <button type="button" onClick={onClick} disabled={loading} className={secondaryBtn}>
        {loading && <Spinner />}
        {label}
      </button>
    </div>
  );
}

/** Page navigation for numbered pages. */
export function Pager({ page, totalPages, onPage, busy }: { page: number; totalPages: number; onPage: (p: number) => void; busy?: boolean }) {
  if (totalPages <= 1) return null;
  return (
    <div className="flex items-center justify-between gap-3 pt-2">
      <button onClick={() => onPage(page - 1)} disabled={page <= 1 || busy} className={secondaryBtn}>
        ← Newer
      </button>
      <span className="text-xs text-[var(--text-muted)] font-mono tabular-nums">
        {page} / {totalPages}
      </span>
      <button onClick={() => onPage(page + 1)} disabled={page >= totalPages || busy} className={secondaryBtn}>
        Older →
      </button>
    </div>
  );
}

/** Floating add button, phones only (desktop uses the header action). */
export function Fab({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      className="md:hidden fixed right-4 z-30 bottom-[calc(76px+env(safe-area-inset-bottom))] w-14 h-14 rounded-full bg-[var(--accent)] text-white text-2xl shadow-lg shadow-[var(--accent)]/30 active:scale-95 transition-transform duration-200 admin-pop-in"
    >
      +
    </button>
  );
}

// ── Sheet (bottom sheet on phones, dialog from sm up) ───────────────────────

// Open sheets, newest last: Escape closes only the top one, and body scroll stays locked until all close.
const sheetStack: string[] = [];

/** Bottom sheet on mobile, centered dialog from sm up. Optional sticky `footer` for primary actions. */
export function Sheet({
  title,
  onClose,
  children,
  footer,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
  wide?: boolean;
}) {
  const id = useId();
  const panel = useRef<HTMLDivElement>(null);
  const closeRef = useRef(onClose);
  // The visible area above the phone keyboard; the sheet is sized to it so nothing hides behind the keyboard.
  const [viewport, setViewport] = useState<{ top: number; height: number } | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => {
      const covered = Math.abs(window.innerHeight - vv.height) > 1 || vv.offsetTop > 0;
      setViewport(covered ? { top: vv.offsetTop, height: vv.height } : null);
      // Keep the field being typed in on screen once the keyboard has resized things.
      const el = document.activeElement as HTMLElement | null;
      if (el && panel.current?.contains(el) && el.matches("input, textarea, select")) {
        requestAnimationFrame(() => el.scrollIntoView({ block: "nearest" }));
      }
    };
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);

  useEffect(() => {
    sheetStack.push(id);
    const prevFocus = document.activeElement as HTMLElement | null;
    if (sheetStack.length === 1) document.body.style.overflow = "hidden";
    // Focus the panel (not the first input, so phones don't pop the keyboard unasked).
    if (!panel.current?.contains(document.activeElement)) panel.current?.focus({ preventScroll: true });

    const onKey = (e: KeyboardEvent) => {
      if (sheetStack[sheetStack.length - 1] !== id) return;
      if (e.key === "Escape") {
        e.preventDefault();
        closeRef.current();
      }
      // Keep Tab inside the top sheet.
      if (e.key === "Tab" && panel.current) {
        const f = panel.current.querySelectorAll<HTMLElement>(
          'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])',
        );
        if (!f.length) return;
        const first = f[0];
        const last = f[f.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      const i = sheetStack.indexOf(id);
      if (i >= 0) sheetStack.splice(i, 1);
      if (sheetStack.length === 0) document.body.style.overflow = "";
      prevFocus?.focus?.({ preventScroll: true });
    };
  }, [id]);

  // Portalled to the admin root: rendered in place, an animated ancestor (the tab fade-in) makes its own
  // stacking context, and the phone bottom bar (z-40, outside it) would cover the sheet's footer buttons.
  if (typeof document === "undefined") return null;
  const root = document.querySelector(".admin-app") ?? document.body;
  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-[#171A1F]/35 sm:p-6 admin-fade-in"
      style={viewport ? { top: viewport.top, height: viewport.height, bottom: "auto" } : undefined}
      onClick={onClose}
      role="presentation"
    >
      <div
        ref={panel}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`admin-sheet-up outline-none bg-[var(--surface)] w-full ${wide ? "sm:max-w-2xl" : "sm:max-w-lg"} rounded-t-[24px] sm:rounded-[20px] shadow-2xl max-h-[92%] sm:max-h-[86%] flex flex-col`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sm:hidden flex justify-center pt-2" aria-hidden>
          <span className="w-10 h-1 rounded-full bg-[var(--border)]" />
        </div>
        <div className="flex items-center justify-between gap-3 px-5 pt-2 sm:pt-4 pb-3">
          <h2 className="font-heading font-bold text-lg text-[var(--text)] tracking-tight truncate">{title}</h2>
          <button onClick={onClose} className={`${iconBtn} -mr-2`} aria-label="Close">
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden>
              <path d="m4 4 8 8M12 4l-8 8" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>
        <div className={`overflow-y-auto overscroll-contain px-5 pb-5 ${footer ? "" : "pb-[max(1.25rem,env(safe-area-inset-bottom))]"}`}>{children}</div>
        {footer && (
          <div className="border-t border-[var(--border)] px-5 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex items-center gap-2 bg-[var(--surface)] rounded-b-[20px]">
            {footer}
          </div>
        )}
      </div>
    </div>,
    root,
  );
}

// ── Combobox (keyboard-first searchable picker) ─────────────────────────────

/**
 * Search box + result list. ↑/↓ move, Enter picks, Esc clears/closes, mouse and touch work.
 * `inline` renders results below the input in the flow (good inside sheets); otherwise a popover.
 */
export function Combobox<T>({
  items,
  itemKey,
  itemText,
  renderItem,
  onPick,
  placeholder = "Search…",
  suggestions,
  max = 8,
  emptyText = "No matches.",
  inline,
  autoFocus,
  clearOnPick = true,
  label,
  onQueryChange,
  sticky = true,
}: {
  items: T[];
  itemKey: (item: T) => string | number;
  /** Text searched (case-insensitive, every word must match). */
  itemText: (item: T) => string;
  renderItem: (item: T, active: boolean) => ReactNode;
  onPick: (item: T) => void;
  placeholder?: string;
  /** Shown when the query is empty (e.g. recent people). */
  suggestions?: T[];
  max?: number;
  emptyText?: string;
  inline?: boolean;
  autoFocus?: boolean;
  clearOnPick?: boolean;
  label?: string;
  /** Told about every edit of the text (e.g. to offer "+ New “…”"). */
  onQueryChange?: (q: string) => void;
  /** Inline only: pin the search box to the top of the scrolling sheet so it never scrolls out of reach. */
  sticky?: boolean;
}) {
  const [query, setQueryState] = useState("");
  const setQuery = (q: string) => {
    setQueryState(q);
    onQueryChange?.(q);
  };
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = useId();
  const listRef = useRef<HTMLUListElement>(null);

  const results = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
    if (!words.length) return (suggestions ?? []).slice(0, max);
    return items.filter((it) => {
      const t = itemText(it).toLowerCase();
      return words.every((w) => t.includes(w));
    }).slice(0, max);
  }, [items, itemText, query, suggestions, max]);

  const show = (inline || open) && (query.trim() !== "" || results.length > 0);

  function pick(it: T) {
    onPick(it);
    if (clearOnPick) setQuery("");
    setActive(0);
    if (!inline) setOpen(false);
  }

  // Scroll the highlighted row into view only after ↑/↓, never on mount or typing: an automatic scroll
  // while a sheet is still sliding in used to push the search box out of sight.
  const keyNav = useRef(false);
  useEffect(() => {
    if (!keyNav.current) return;
    keyNav.current = false;
    listRef.current?.querySelector<HTMLElement>(`[data-index="${active}"]`)?.scrollIntoView({ block: "nearest" });
  }, [active]);

  // A popover list that opens near the bottom of a sheet is scrolled into view.
  useEffect(() => {
    if (!inline && open) listRef.current?.scrollIntoView({ block: "nearest" });
  }, [inline, open]);

  const pinned = inline && sticky;

  return (
    <div className="relative">
      <div className={pinned ? "sticky top-0 z-10 -mx-1 px-1 pt-1 pb-1 bg-[var(--surface)]" : undefined}>
      <input
        type="search"
        role="combobox"
        aria-expanded={show}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-activedescendant={show && results[active] ? `${listId}-${active}` : undefined}
        aria-label={label ?? placeholder}
        value={query}
        autoFocus={autoFocus}
        onChange={(e) => {
          setQuery(e.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            keyNav.current = true;
            setOpen(true);
            setActive((a) => Math.min(a + 1, results.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            keyNav.current = true;
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter") {
            if (results[active]) {
              e.preventDefault();
              pick(results[active]);
            }
          } else if (e.key === "Escape") {
            if (query || (open && !inline)) {
              e.stopPropagation();
              e.preventDefault();
              if (query) setQuery("");
              else setOpen(false);
            }
          }
        }}
        placeholder={placeholder}
        className={`${inputClass} [&::-webkit-search-cancel-button]:hidden`}
      />
      </div>
      {show && (
        <ul
          id={listId}
          ref={listRef}
          role="listbox"
          className={
            inline
              ? "mt-2 flex flex-col"
              : "absolute z-40 left-0 right-0 mt-1.5 max-h-80 overflow-y-auto rounded-[16px] border border-[var(--border)] bg-[var(--surface)] shadow-xl p-1 admin-pop-in"
          }
        >
          {results.length === 0 ? (
            <li className="px-3 py-3 text-sm text-[var(--text-muted)]">{emptyText}</li>
          ) : (
            results.map((it, i) => (
              <li
                key={itemKey(it)}
                id={`${listId}-${i}`}
                data-index={i}
                role="option"
                aria-selected={i === active}
                onMouseDown={(e) => e.preventDefault()}
                onMouseMove={() => setActive(i)}
                onClick={() => pick(it)}
                className={`cursor-pointer rounded-[12px] transition-colors duration-150 ${pinned ? "scroll-mt-16" : ""} ${i === active ? "bg-[var(--surface-alt)]" : ""}`}
              >
                {renderItem(it, i === active)}
              </li>
            ))
          )}
        </ul>
      )}
    </div>
  );
}

/**
 * Free-text input with suggestions (type anything, or pick a past value).
 * ↑/↓ move, Enter/Tab accept the highlighted suggestion, Esc closes.
 */
export function SuggestInput({
  value,
  onChange,
  options,
  placeholder,
  max = 8,
  autoFocus,
  inputMode,
}: {
  value: string;
  onChange: (v: string) => void;
  options: string[];
  placeholder?: string;
  max?: number;
  autoFocus?: boolean;
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const listId = useId();
  const term = value.trim().toLowerCase();
  const matches = useMemo(() => {
    const starts: string[] = [];
    const contains: string[] = [];
    for (const o of options) {
      const l = o.toLowerCase();
      if (term && l === term) continue;
      if (!term || l.startsWith(term)) starts.push(o);
      else if (l.includes(term)) contains.push(o);
      if (starts.length >= max) break;
    }
    return [...starts, ...contains].slice(0, max);
  }, [options, term, max]);
  const show = open && matches.length > 0;

  function accept(v: string) {
    onChange(v);
    setOpen(false);
    setActive(-1);
  }

  const suggestRef = useRef<HTMLUListElement>(null);
  useEffect(() => {
    if (show) suggestRef.current?.scrollIntoView({ block: "nearest" });
  }, [show]);

  return (
    <div className="relative">
      <input
        type="text"
        role="combobox"
        aria-expanded={show}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        autoFocus={autoFocus}
        inputMode={inputMode}
        value={value}
        placeholder={placeholder}
        className={inputClass}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
          setActive(-1);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setOpen(true);
            setActive((a) => Math.min(a + 1, matches.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, -1));
          } else if ((e.key === "Enter" || e.key === "Tab") && show && active >= 0) {
            e.preventDefault();
            accept(matches[active]);
          } else if (e.key === "Escape" && show) {
            e.stopPropagation();
            setOpen(false);
          }
        }}
      />
      {show && (
        <ul ref={suggestRef} id={listId} role="listbox" className="absolute z-40 left-0 right-0 mt-1.5 max-h-60 overflow-y-auto rounded-[14px] border border-[var(--border)] bg-[var(--surface)] shadow-xl p-1 admin-pop-in">
          {matches.map((m, i) => (
            <li
              key={m}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => e.preventDefault()}
              onMouseMove={() => setActive(i)}
              onClick={() => accept(m)}
              className={`px-3 py-2.5 text-sm rounded-[10px] cursor-pointer ${i === active ? "bg-[var(--surface-alt)] text-[var(--text)]" : "text-[var(--text)]"}`}
            >
              {m}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

// ── Toasts & confirmations ──────────────────────────────────────────────────

type Toast = { id: number; message: string; tone: "ok" | "error"; action?: { label: string; run: () => void } };
type ConfirmOpts = { title: string; body?: ReactNode; confirmLabel?: string; destructive?: boolean };

type FeedbackApi = {
  toast: (message: string, opts?: { tone?: "ok" | "error"; action?: { label: string; run: () => void } }) => void;
  confirm: (opts: ConfirmOpts) => Promise<boolean>;
};

const FeedbackContext = createContext<FeedbackApi | null>(null);

/** Toasts + confirm sheets for every admin page (mounted in app/admin/layout.tsx). */
export function FeedbackProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [pending, setPending] = useState<(ConfirmOpts & { resolve: (ok: boolean) => void }) | null>(null);
  const seq = useRef(0);

  const toast = useCallback<FeedbackApi["toast"]>((message, opts) => {
    const id = ++seq.current;
    setToasts((t) => [...t.slice(-2), { id, message, tone: opts?.tone ?? "ok", action: opts?.action }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), opts?.action ? 6000 : 3200);
  }, []);

  const confirm = useCallback<FeedbackApi["confirm"]>(
    (opts) => new Promise<boolean>((resolve) => setPending({ ...opts, resolve })),
    [],
  );

  const api = useMemo(() => ({ toast, confirm }), [toast, confirm]);

  function settle(ok: boolean) {
    pending?.resolve(ok);
    setPending(null);
  }

  return (
    <FeedbackContext.Provider value={api}>
      {children}
      <div
        aria-live="polite"
        className="fixed z-[60] inset-x-0 bottom-[calc(80px+env(safe-area-inset-bottom))] md:bottom-6 flex flex-col items-center gap-2 px-4 pointer-events-none"
      >
        {toasts.map((t) => (
          <div
            key={t.id}
            className={`pointer-events-auto admin-pop-in flex items-center gap-3 max-w-md w-full sm:w-auto rounded-[14px] px-4 py-3 shadow-xl text-sm ${
              t.tone === "error" ? "bg-[#5a2a22] text-white" : "bg-[var(--text)] text-white"
            }`}
          >
            <span className="flex-1">{t.message}</span>
            {t.action && (
              <button
                type="button"
                onClick={() => {
                  t.action!.run();
                  setToasts((all) => all.filter((x) => x.id !== t.id));
                }}
                className="font-semibold text-[#cfe0ea] hover:underline"
              >
                {t.action.label}
              </button>
            )}
          </div>
        ))}
      </div>
      {pending && (
        <Sheet
          title={pending.title}
          onClose={() => settle(false)}
          footer={
            <>
              <button type="button" onClick={() => settle(false)} className={`${secondaryBtn} flex-1`}>
                Cancel
              </button>
              <button type="button" autoFocus onClick={() => settle(true)} className={`${pending.destructive ? dangerBtn : primaryBtn} flex-1`}>
                {pending.confirmLabel ?? "Confirm"}
              </button>
            </>
          }
        >
          {pending.body ? <div className="text-sm text-[var(--text-muted)] leading-relaxed">{pending.body}</div> : null}
        </Sheet>
      )}
    </FeedbackContext.Provider>
  );
}

/** Toast + async confirm. Falls back to window.confirm when rendered outside the provider. */
export function useFeedback(): FeedbackApi {
  const ctx = useContext(FeedbackContext);
  return (
    ctx ?? {
      toast: () => {},
      confirm: async (o) => window.confirm(o.body && typeof o.body === "string" ? `${o.title}\n\n${o.body}` : o.title),
    }
  );
}

// ── Exercise picker ─────────────────────────────────────────────────────────

/** Searchable exercise list, most recently used first. ↑/↓ + Enter to pick. */
export function ExercisePicker({
  exercises,
  onPick,
  exclude = [],
}: {
  exercises: ExerciseOption[];
  onPick: (ex: ExerciseOption) => void;
  exclude?: number[];
}) {
  const sorted = useMemo(
    () =>
      exercises
        .filter((e) => !exclude.includes(e.id))
        .sort((a, b) => (b.lastUsed ?? "").localeCompare(a.lastUsed ?? "") || a.name.localeCompare(b.name)),
    [exercises, exclude],
  );
  return (
    <Combobox
      inline
      autoFocus
      items={sorted}
      suggestions={sorted}
      max={200}
      itemKey={(e) => e.id}
      itemText={(e) => `${e.name} ${e.primaryTarget}`}
      onPick={onPick}
      placeholder="Search exercise or muscle…"
      renderItem={(ex) => (
        <div className="px-2 py-3 flex items-center justify-between gap-3">
          <span className="min-w-0">
            <span className="block text-sm text-[var(--text)] truncate">{ex.name}</span>
            <span className="block text-xs text-[var(--text-muted)]">
              {ex.primaryTarget}
              {ex.type !== "reps" ? ` · ${ex.type}` : ""}
            </span>
          </span>
          <span className="text-[11px] font-mono text-[var(--text-muted)] shrink-0">{ex.lastUsed ? formatDay(ex.lastUsed) : "never"}</span>
        </div>
      )}
    />
  );
}

export async function fetchExerciseOptions(): Promise<ExerciseOption[]> {
  const res = await fetch("/api/admin/exercises");
  return res.ok ? res.json() : [];
}
