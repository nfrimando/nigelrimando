"use client";

import { useCallback, useEffect, useState } from "react";
import type { Expense } from "@/lib/schema";
import {
  DateHeading,
  EmptyState,
  Fab,
  Field,
  List,
  ListRow,
  LoadMore,
  MoneyBackBadge,
  PageHeader,
  Segmented,
  SearchField,
  Sheet,
  Skeleton,
  Spinner,
  SuggestInput,
  chip,
  ghostBtn,
  inputClass,
  peso,
  primaryBtn,
  expenseTotals,
  isMoneyBack,
  signedPeso,
  todayPH,
  useDebounced,
  useFeedback,
} from "./ui";

const PAGE_SIZE = 25;
/** Filter-chip value for "only money back" (shares the category slot: the two never combine). */
const MONEY_BACK = "__money_back__";

type Kind = "spent" | "back";
/** `amount` is always the positive number typed; `kind` gives the sign (money back is stored negative). */
type FormState = { kind: Kind; date: string; category: string; subcategory: string; item: string; amount: string; shop: string; notes: string };
export type ExpenseMeta = { categories: string[]; subcategories: string[]; items: string[]; shops: string[] };
const EMPTY_META: ExpenseMeta = { categories: [], subcategories: [], items: [], shops: [] };

export async function fetchExpenseMeta(): Promise<ExpenseMeta> {
  const res = await fetch("/api/admin/expenses/meta");
  if (!res.ok) return EMPTY_META;
  const j = await res.json();
  return { categories: j.categories ?? [], subcategories: j.subcategories ?? [], items: j.items ?? [], shops: j.shops ?? [] };
}

/** Add (no `expense`) or edit one expense. Used by Expenses and Today. */
export function ExpenseSheet({
  expense,
  defaultDate,
  meta,
  onClose,
  onSaved,
  onDeleted,
  onDuplicated,
}: {
  expense?: Expense;
  defaultDate?: string;
  meta?: ExpenseMeta;
  onClose: () => void;
  onSaved: (row: Expense, isNew: boolean) => void;
  onDeleted?: (row: Expense) => void;
  /** A copy dated today was created from `expense`. Falls back to onSaved(row, true). */
  onDuplicated?: (row: Expense) => void;
}) {
  const { confirm } = useFeedback();
  const [m, setM] = useState<ExpenseMeta>(meta ?? EMPTY_META);
  useEffect(() => {
    if (!meta) fetchExpenseMeta().then(setM);
  }, [meta]);
  const [form, setForm] = useState<FormState>(
    expense
      ? {
          kind: isMoneyBack(expense.amount) ? "back" : "spent",
          date: expense.date,
          category: expense.category,
          subcategory: expense.subcategory ?? "",
          item: expense.item,
          amount: String(Math.abs(expense.amount)),
          shop: expense.shop ?? "",
          notes: expense.notes ?? "",
        }
      : { kind: "spent", date: defaultDate ?? todayPH(), category: "", subcategory: "", item: "", amount: "", shop: "", notes: "" },
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const valid = form.item.trim() && form.category.trim() && form.amount.trim() && !Number.isNaN(Number(form.amount));
  const back = form.kind === "back";
  /** What the API stores: money back is a negative amount. */
  const payload = (over: Partial<FormState> = {}) => {
    const { kind, ...rest } = { ...form, ...over };
    const abs = Math.abs(Number(rest.amount));
    return { ...rest, amount: kind === "back" ? -abs : abs };
  };

  async function save() {
    if (!valid) return setError("Amount, category and item are required.");
    setBusy(true);
    setError("");
    try {
      const res = await fetch(expense ? `/api/admin/expenses/${expense.id}` : "/api/admin/expenses", {
        method: expense ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload()),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return setError(json.error || "Couldn’t save.");
      onSaved(json as Expense, !expense);
      onClose();
    } finally {
      setBusy(false);
    }
  }

  /** Recurring spend: copy this expense (as currently shown in the form) to today, leaving the original as is. */
  async function duplicate() {
    if (!valid) return setError("Amount, category and item are required.");
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/admin/expenses", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload({ date: todayPH() })),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return setError(json.error || "Couldn’t duplicate.");
      if (onDuplicated) onDuplicated(json as Expense);
      else onSaved(json as Expense, true);
      onClose();
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!expense) return;
    if (!(await confirm({ title: `Delete ${expense.item}?`, body: `${isMoneyBack(expense.amount) ? "Money back " : ""}${signedPeso(expense.amount)} on ${expense.date}. You can undo right after.`, confirmLabel: "Delete", destructive: true })))
      return;
    setBusy(true);
    const res = await fetch(`/api/admin/expenses/${expense.id}`, { method: "DELETE" });
    setBusy(false);
    if (!res.ok) return setError("Couldn’t delete.");
    onDeleted?.(expense);
    onClose();
  }

  const set = (k: keyof FormState) => (v: string) => setForm((f) => ({ ...f, [k]: v }));

  return (
    <Sheet
      title={expense ? (back ? "Edit money back" : "Edit expense") : back ? "New money back" : "New expense"}
      onClose={onClose}
      footer={
        <>
          {expense && (
            <button type="button" onClick={remove} disabled={busy} className={`${ghostBtn} text-[var(--warm)]`}>
              Delete
            </button>
          )}
          <button type="button" onClick={save} disabled={busy || !valid} className={`${primaryBtn} flex-1`}>
            {busy && <Spinner light />}
            {expense ? "Save" : back ? "Add money back" : "Add expense"}
          </button>
        </>
      }
    >
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        {expense && (
          <button
            type="button"
            onClick={duplicate}
            disabled={busy || !valid}
            className="flex items-center gap-3 min-h-11 rounded-[16px] border border-[var(--border)] px-4 py-2.5 text-left transition-colors duration-200 hover:bg-[var(--surface-alt)] disabled:opacity-50"
          >
            <span aria-hidden className="text-lg text-[var(--accent)]">↻</span>
            <span className="flex-1 min-w-0">
              <span className="block text-sm font-medium text-[var(--text)]">Duplicate for today</span>
              <span className="block text-xs text-[var(--text-muted)]">
                {expense.date === todayPH()
                  ? "Logs it again, as a second entry for today"
                  : `Logs a copy dated today; this one stays on ${expense.date}`}
              </span>
            </span>
          </button>
        )}
        <Segmented<Kind>
          value={form.kind}
          onChange={(v) => setForm((f) => ({ ...f, kind: v }))}
          options={[
            { value: "spent", label: "Spent" },
            { value: "back", label: "Money back" },
          ]}
        />
        <div
          className={`flex items-center gap-2 rounded-[16px] px-4 py-3 transition-colors duration-200 ${
            back ? "bg-[var(--success)]/10" : "bg-[var(--surface-alt)]"
          }`}
        >
          <span className={`font-mono text-2xl ${back ? "text-[var(--success)]" : "text-[var(--text-muted)]"}`}>{back ? "+₱" : "₱"}</span>
          <input
            autoFocus={!expense}
            type="text"
            inputMode="decimal"
            enterKeyHint="next"
            value={form.amount}
            onChange={(e) => set("amount")(e.target.value.replace(/[^0-9.]/g, ""))}
            placeholder="0.00"
            aria-label={back ? "Amount paid back to you, in pesos" : "Amount in pesos"}
            className={`flex-1 min-w-0 bg-transparent font-mono text-3xl tabular-nums outline-none ${back ? "text-[var(--success)]" : "text-[var(--text)]"} placeholder:text-[var(--text-muted)]/40`}
          />
        </div>
        <Field label="Item">
          <SuggestInput value={form.item} onChange={set("item")} options={m.items} placeholder="e.g. Chicken rice" />
        </Field>
        <Field label="Category">
          <SuggestInput value={form.category} onChange={set("category")} options={m.categories} placeholder="e.g. Food" />
          {!form.category && m.categories.length > 0 && (
            <div className="flex gap-1.5 overflow-x-auto scrollbar-none pt-1 -mx-1 px-1">
              {m.categories.slice(0, 10).map((c) => (
                <button key={c} type="button" onClick={() => set("category")(c)} className={`${chip(false)} shrink-0`}>
                  {c}
                </button>
              ))}
            </div>
          )}
        </Field>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Subcategory">
            <SuggestInput value={form.subcategory} onChange={set("subcategory")} options={m.subcategories} placeholder="Optional" />
          </Field>
          <Field label="Shop">
            <SuggestInput value={form.shop} onChange={set("shop")} options={m.shops} placeholder="Optional" />
          </Field>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Date">
            <input type="date" value={form.date} onChange={(e) => set("date")(e.target.value)} className={inputClass} />
          </Field>
          <Field label={back ? "From" : "Notes"}>
            <input value={form.notes} onChange={(e) => set("notes")(e.target.value)} placeholder={back ? "Who paid you back" : "Optional"} className={inputClass} />
          </Field>
        </div>
        {error && <p className="text-sm text-red-600">{error}</p>}
        <button type="submit" hidden />
      </form>
    </Sheet>
  );
}

/** Day heading total: net spend, plus "₱X back" when someone paid me back that day. */
function dayTotal(rows: Expense[]): string {
  const { net, back } = expenseTotals(rows);
  return back > 0 ? `${signedPeso(net, 0)} · ${peso(back, 0)} back` : peso(net, 0);
}

export default function ExpensesSection() {
  const { toast } = useFeedback();
  const [data, setData] = useState<Expense[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loaded, setLoaded] = useState(false);
  const [fetching, setFetching] = useState(false);
  const [search, setSearch] = useState("");
  const q = useDebounced(search.trim(), 300);
  const [category, setCategory] = useState("");
  const [meta, setMeta] = useState<ExpenseMeta>(EMPTY_META);
  const [sheet, setSheet] = useState<{ expense?: Expense } | null>(null);

  const fetchPage = useCallback(async (p: number, query: string, cat: string) => {
    setFetching(true);
    try {
      const params = new URLSearchParams({ page: String(p), limit: String(PAGE_SIZE) });
      if (query) params.set("q", query);
      if (cat === MONEY_BACK) params.set("back", "1");
      else if (cat) params.set("category", cat);
      const res = await fetch(`/api/admin/expenses?${params}`);
      if (res.ok) {
        const json = await res.json();
        setData((prev) => (p === 1 ? json.data ?? [] : [...prev, ...(json.data ?? [])]));
        setTotal(json.total ?? 0);
        setPage(json.page ?? p);
        setTotalPages(json.totalPages || 1);
      }
    } finally {
      setFetching(false);
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-mount; state is set after the await
    fetchPage(1, q, category);
  }, [fetchPage, q, category]);
  useEffect(() => {
    fetchExpenseMeta().then(setMeta);
  }, []);

  async function restore(e: Expense) {
    const res = await fetch("/api/admin/expenses", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...e, amount: String(e.amount), subcategory: e.subcategory ?? "", shop: e.shop ?? "", notes: e.notes ?? "" }),
    });
    if (res.ok) fetchPage(1, q, category);
  }

  const groups: [string, Expense[]][] = [];
  for (const e of data) {
    const last = groups[groups.length - 1];
    if (last && last[0] === e.date) last[1].push(e);
    else groups.push([e.date, [e]]);
  }

  return (
    <div className="flex flex-col gap-3">
      <PageHeader
        title="Expenses"
        subtitle={loaded ? `${total.toLocaleString()} ${q || category ? "matching" : "entries"}` : undefined}
        busy={fetching && loaded}
        actions={
          <button onClick={() => setSheet({})} className={`${primaryBtn} hidden md:inline-flex`}>
            + Expense
          </button>
        }
      />
      <SearchField value={search} onChange={setSearch} placeholder="Search item, shop, notes or date…" />
      {meta.categories.length > 0 && (
        <div className="flex gap-1.5 overflow-x-auto scrollbar-none -mx-4 px-4 sm:mx-0 sm:px-0">
          <button onClick={() => setCategory("")} className={`${chip(category === "")} shrink-0`}>
            All
          </button>
          <button onClick={() => setCategory(category === MONEY_BACK ? "" : MONEY_BACK)} className={`${chip(category === MONEY_BACK)} shrink-0`}>
            Money back
          </button>
          {meta.categories.map((c) => (
            <button key={c} onClick={() => setCategory(category === c ? "" : c)} className={`${chip(category === c)} shrink-0`}>
              {c}
            </button>
          ))}
        </div>
      )}

      {!loaded ? (
        <Skeleton />
      ) : data.length === 0 ? (
        <EmptyState title={category === MONEY_BACK && !q ? "No money back yet." : q || category ? "Nothing matches." : "No expenses yet."} action={!q && !category && <button onClick={() => setSheet({})} className={primaryBtn}>+ Expense</button>} />
      ) : (
        <div className="flex flex-col gap-1">
          {groups.map(([date, rows]) => (
            <section key={date}>
              <DateHeading date={date} right={dayTotal(rows)} />
              <List className="mb-3">
                {rows.map((r) => (
                  <ListRow
                    key={r.id}
                    onClick={() => setSheet({ expense: r })}
                    title={r.item}
                    meta={
                      isMoneyBack(r.amount) ? (
                        <>
                          <MoneyBackBadge />{" "}
                          {[r.notes && `from ${r.notes}`, r.subcategory ? `${r.category} › ${r.subcategory}` : r.category, r.shop].filter(Boolean).join(" · ")}
                        </>
                      ) : (
                        [r.subcategory ? `${r.category} › ${r.subcategory}` : r.category, r.shop, r.notes].filter(Boolean).join(" · ")
                      )
                    }
                    trailing={
                      <span className={`font-mono text-sm tabular-nums ${isMoneyBack(r.amount) ? "text-[var(--success)]" : "text-[var(--text)]"}`}>
                        {signedPeso(r.amount)}
                      </span>
                    }
                  />
                ))}
              </List>
            </section>
          ))}
          {page < totalPages && <LoadMore onClick={() => fetchPage(page + 1, q, category)} loading={fetching} />}
        </div>
      )}

      <Fab onClick={() => setSheet({})} label="New expense" />
      {sheet && (
        <ExpenseSheet
          expense={sheet.expense}
          meta={meta}
          onClose={() => setSheet(null)}
          onSaved={(row, isNew) => {
            if (isNew) fetchPage(1, q, category);
            else setData((prev) => prev.map((e) => (e.id === row.id ? row : e)));
            fetchExpenseMeta().then(setMeta);
            toast(isNew ? `Added ${isMoneyBack(row.amount) ? "money back " : ""}${signedPeso(row.amount)}` : "Saved");
          }}
          onDuplicated={(row) => {
            fetchPage(1, q, category);
            toast(`Duplicated ${row.item} to today · ${signedPeso(row.amount)}`, {
              action: {
                label: "Undo",
                run: async () => {
                  const res = await fetch(`/api/admin/expenses/${row.id}`, { method: "DELETE" });
                  if (res.ok) fetchPage(1, q, category);
                },
              },
            });
          }}
          onDeleted={(row) => {
            setData((prev) => prev.filter((e) => e.id !== row.id));
            setTotal((n) => n - 1);
            toast("Expense deleted", { action: { label: "Undo", run: () => restore(row) } });
          }}
        />
      )}
    </div>
  );
}
