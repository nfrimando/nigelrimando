"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowLeftRight,
  BatteryCharging,
  Bike,
  Bus,
  BusFront,
  Car,
  CarTaxiFront,
  Footprints,
  HardHat,
  Motorbike,
  Plane,
  Plus,
  Sailboat,
  Scooter,
  TrainFront,
  Undo2,
  Zap,
  type LucideIcon,
} from "lucide-react";
import type { Person, Transport } from "@/lib/schema";
import type { TransportSuggestions } from "@/app/api/admin/transports/places/route";
import type { ChargeListRow } from "@/app/api/admin/charges/route";
import { MY_PERSON_ID } from "@/lib/padel-core";
import {
  CHARGE_ITEMS,
  MODE_META,
  TRANSPORT_MODES,
  formatMinutes,
  isMode,
  modeLabel,
  tripDuration,
  tripMinutes,
  type ChargeItem,
  type TransportMode,
} from "@/lib/transports";
import { Sheet, Spinner, formatDay, inputClass, labelClass, primaryBtn, secondaryBtn, todayPH } from "./ui";

// ── Shared bits ─────────────────────────────────────────────────────────────

const MODE_ICONS: Record<TransportMode, LucideIcon> = {
  walk: Footprints,
  ebike: Scooter,
  bicycle: Bike,
  motorcycle: Motorbike,
  car: Car,
  taxi: CarTaxiFront,
  tricycle: Motorbike,
  jeepney: BusFront,
  bus: Bus,
  train: TrainFront,
  boat: Sailboat,
  plane: Plane,
};

function ModeIcon({ mode, size = 16 }: { mode: string | null; size?: number }) {
  const Icon = mode && isMode(mode) ? MODE_ICONS[mode] : Car;
  return <Icon size={size} strokeWidth={1.75} aria-hidden />;
}

function nowPH(): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "Asia/Manila",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(new Date());
}

const chip = (on: boolean) =>
  `inline-flex items-center gap-1.5 min-h-9 px-3 rounded-full text-xs font-medium border transition-colors duration-200 ${
    on
      ? "bg-[var(--accent)] border-[var(--accent)] text-white"
      : "bg-[var(--surface)] border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]"
  }`;

function Field({ label, children, aside }: { label: string; children: React.ReactNode; aside?: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className={labelClass}>{label}</span>
        {aside}
      </div>
      {children}
    </div>
  );
}

function Pager({ page, totalPages, go }: { page: number; totalPages: number; go: (p: number) => void }) {
  if (totalPages <= 1) return null;
  return (
    <div className="flex items-center justify-between gap-4 mt-4">
      <button onClick={() => go(page - 1)} disabled={page <= 1} className="text-sm text-[var(--text-muted)] hover:text-[var(--text)] disabled:opacity-40">
        ← Newer
      </button>
      <span className="text-xs text-[var(--text-muted)] font-mono">
        {page} / {totalPages}
      </span>
      <button onClick={() => go(page + 1)} disabled={page >= totalPages} className="text-sm text-[var(--text-muted)] hover:text-[var(--text)] disabled:opacity-40">
        Older →
      </button>
    </div>
  );
}

function DayHeader({ date }: { date: string }) {
  return (
    <div className="pt-4 pb-1.5 first:pt-0">
      <span className="text-[11px] font-semibold text-[var(--accent)] tracking-wide uppercase">{formatDay(date)}</span>
      <span className="text-[11px] text-[var(--text-muted)] font-mono ml-2">{date}</span>
    </div>
  );
}

function groupByDate<T extends { date: string }>(rows: T[]): [string, T[]][] {
  const out: [string, T[]][] = [];
  for (const r of rows) {
    const last = out[out.length - 1];
    if (last && last[0] === r.date) last[1].push(r);
    else out.push([r.date, [r]]);
  }
  return out;
}

const YT_PATH =
  "M23.498 6.186a3.016 3.016 0 0 0-2.122-2.136C19.505 3.545 12 3.545 12 3.545s-7.505 0-9.377.505A3.017 3.017 0 0 0 .502 6.186C0 8.07 0 12 0 12s0 3.93.502 5.814a3.016 3.016 0 0 0 2.122 2.136c1.871.505 9.376.505 9.376.505s7.505 0 9.377-.505a3.015 3.015 0 0 0 2.122-2.136C24 15.93 24 12 24 12s0-3.93-.502-5.814zM9.545 15.568V8.432L15.818 12l-6.273 3.568z";

// ── Section ─────────────────────────────────────────────────────────────────

type View = "trips" | "charging";

export default function TransportsSection() {
  const [view, setView] = useState<View>("trips");
  return (
    <div className="flex flex-col gap-4">
      <div className="inline-flex self-start rounded-[14px] bg-[var(--surface-alt)] p-1" role="group" aria-label="Transports view">
        {(["trips", "charging"] as const).map((v) => (
          <button
            key={v}
            onClick={() => setView(v)}
            aria-pressed={view === v}
            className={`px-4 min-h-9 rounded-[11px] text-sm font-medium transition-colors duration-200 ${
              view === v ? "bg-[var(--surface)] text-[var(--text)] shadow-sm" : "text-[var(--text-muted)] hover:text-[var(--text)]"
            }`}
          >
            {v === "trips" ? "Trips" : "Charging"}
          </button>
        ))}
      </div>
      {view === "trips" ? <TripsView /> : <ChargesView />}
    </div>
  );
}

// ── Trips ───────────────────────────────────────────────────────────────────

type TripRow = Transport & { driverName: string | null };

type TripForm = {
  date: string;
  mode: TransportMode;
  provider: string;
  driverPersonId: number | null;
  /** UI only: who drove, for car/motorcycle. */
  driver: "me" | "hired" | "person";
  origin: string;
  destination: string;
  startTime: string;
  endTime: string;
  cost: string;
  notes: string;
  videoUrl: string;
};

const PAGE_SIZE = 30;

function emptyTrip(mode: TransportMode): TripForm {
  return {
    date: todayPH(),
    mode,
    provider: "",
    driverPersonId: null,
    driver: "hired",
    origin: "",
    destination: "",
    startTime: "",
    endTime: "",
    cost: "",
    notes: "",
    videoUrl: "",
  };
}

function driverKind(id: number | null): TripForm["driver"] {
  return id == null ? "hired" : id === MY_PERSON_ID ? "me" : "person";
}

function tripToForm(t: Transport): TripForm {
  return {
    date: t.date,
    mode: isMode(t.mode) ? t.mode : "ebike",
    provider: t.provider ?? "",
    driverPersonId: t.driverPersonId,
    driver: driverKind(t.driverPersonId),
    origin: t.origin ?? "",
    destination: t.destination ?? "",
    startTime: t.startTime ?? "",
    endTime: t.endTime ?? "",
    cost: t.cost != null ? String(t.cost) : "",
    notes: t.notes ?? "",
    videoUrl: t.videoUrl ?? "",
  };
}

function TripsView() {
  const [rows, setRows] = useState<TripRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [fetching, setFetching] = useState(false);
  const [search, setSearch] = useState("");
  const [query, setQuery] = useState("");
  const [modeFilter, setModeFilter] = useState("");
  const [sugg, setSugg] = useState<TransportSuggestions | null>(null);
  const [sheet, setSheet] = useState<{ id: number | null; form: TripForm; title: string } | null>(null);

  const load = useCallback(async (p: number, q: string, mode: string) => {
    setFetching(true);
    try {
      const params = new URLSearchParams({ page: String(p), limit: String(PAGE_SIZE) });
      if (q) params.set("q", q);
      if (mode) params.set("mode", mode);
      const res = await fetch(`/api/admin/transports?${params}`);
      if (res.ok) {
        const json = await res.json();
        setRows(json.data ?? []);
        setTotal(json.total ?? 0);
        setPage(json.page ?? p);
        setTotalPages(json.totalPages || 1);
      }
    } finally {
      setFetching(false);
    }
  }, []);

  const loadSuggestions = useCallback(async () => {
    const res = await fetch("/api/admin/transports/places");
    if (res.ok) setSugg(await res.json());
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-mount; state is set after the await
    load(1, "", "");
    loadSuggestions();
  }, [load, loadSuggestions]);

  const topMode: TransportMode = useMemo(() => {
    const m = sugg?.modes[0]?.mode;
    return m && isMode(m) ? m : "ebike";
  }, [sugg]);

  function openNew() {
    const form = emptyTrip(topMode);
    // If I already moved today, I'm probably starting where the last trip ended.
    if (sugg?.latest && sugg.latest.date === form.date && sugg.latest.destination) form.origin = sugg.latest.destination;
    setSheet({ id: null, form, title: "New trip" });
  }

  function openReturn() {
    const last = sugg?.latest;
    if (!last) return openNew();
    const base = tripToForm(last);
    setSheet({
      id: null,
      title: "Return trip",
      form: {
        ...emptyTrip(base.mode),
        mode: base.mode,
        provider: base.provider,
        driverPersonId: base.driverPersonId,
        driver: base.driver,
        origin: base.destination,
        destination: base.origin,
        startTime: nowPH(),
      },
    });
  }

  function commitSearch(v: string) {
    const q = v.trim();
    if (q === query || (q.length > 0 && q.length < 2)) return;
    setQuery(q);
    load(1, q, modeFilter);
  }

  function pickMode(m: string) {
    const next = modeFilter === m ? "" : m;
    setModeFilter(next);
    load(1, query, next);
  }

  function afterSave() {
    setSheet(null);
    load(page, query, modeFilter);
    loadSuggestions();
  }

  const lastLabel = sugg?.latest
    ? `${sugg.latest.destination ?? "?"} → ${sugg.latest.origin ?? "?"}`
    : null;

  return (
    <section className="bg-[var(--surface)] rounded-[20px] border border-[var(--border)] p-4 sm:p-6">
      <div className="flex items-center justify-between gap-3 mb-4">
        <h2 className="font-heading font-bold text-base text-[var(--text)] flex items-center gap-2">
          Trips <span className="font-normal text-[var(--text-muted)] text-sm">({total})</span>
          {fetching && <Spinner />}
        </h2>
      </div>

      <div className="grid grid-cols-2 gap-2 mb-4">
        <button onClick={openNew} className={primaryBtn}>
          <Plus size={16} /> Trip
        </button>
        <button onClick={openReturn} className={`${secondaryBtn} min-w-0`} disabled={!sugg?.latest} title={lastLabel ?? undefined}>
          <Undo2 size={16} className="shrink-0" />
          <span className="truncate">Return{lastLabel ? <span className="hidden sm:inline">: {lastLabel}</span> : null}</span>
        </button>
      </div>

      <div className="flex flex-col gap-2 mb-4">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          onBlur={(e) => commitSearch(e.target.value)}
          onKeyDown={(e) => e.key === "Enter" && commitSearch(search)}
          placeholder="Search place, provider, notes, date…"
          className={inputClass}
        />
        {sugg && sugg.modes.length > 1 && (
          <div className="flex gap-1.5 overflow-x-auto scrollbar-none -mx-4 px-4 sm:mx-0 sm:px-0">
            {sugg.modes.map(({ mode, trips }) => (
              <button key={mode} onClick={() => pickMode(mode)} className={`${chip(modeFilter === mode)} shrink-0`}>
                <ModeIcon mode={mode} size={14} />
                {modeLabel(mode)}
                <span className="opacity-60 font-mono">{trips}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {rows.length === 0 ? (
        <p className="text-sm text-[var(--text-muted)] py-6 text-center">{fetching ? "Loading…" : "No trips found."}</p>
      ) : (
        <div className="flex flex-col">
          {groupByDate(rows).map(([date, dayRows]) => (
            <div key={date}>
              <DayHeader date={date} />
              <div className="flex flex-col divide-y divide-[var(--border)]">
                {dayRows.map((r) => (
                  <TripListRow key={r.id} row={r} onOpen={() => setSheet({ id: r.id, form: tripToForm(r), title: "Edit trip" })} />
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
      <Pager page={page} totalPages={totalPages} go={(p) => load(p, query, modeFilter)} />

      {sheet && (
        <TripSheet
          key={sheet.id ?? sheet.title}
          id={sheet.id}
          title={sheet.title}
          initial={sheet.form}
          sugg={sugg}
          onClose={() => setSheet(null)}
          onSaved={afterSave}
        />
      )}
    </section>
  );
}

function TripListRow({ row, onOpen }: { row: TripRow; onOpen: () => void }) {
  const dur = tripDuration(row.startTime, row.endTime);
  const who =
    row.driverPersonId === MY_PERSON_ID ? "I drove" : row.driverName ? `${row.driverName} drove` : null;
  const tags = [row.provider, who].filter(Boolean);
  return (
    <button onClick={onOpen} className="w-full text-left py-3 flex gap-3 items-start hover:bg-[var(--surface-alt)] -mx-2 px-2 rounded-[12px] transition-colors duration-200">
      <span className="mt-0.5 w-8 h-8 shrink-0 rounded-full bg-[var(--surface-alt)] text-[var(--accent)] flex items-center justify-center" title={modeLabel(row.mode)}>
        <ModeIcon mode={row.mode} />
      </span>
      <span className="flex-1 min-w-0 flex flex-col gap-0.5">
        <span className="text-sm text-[var(--text)] truncate">
          {row.origin || row.destination ? (
            <>
              {row.origin ?? "?"} <span className="text-[var(--text-muted)]">→</span> {row.destination ?? "?"}
            </>
          ) : (
            <span className="text-[var(--text-muted)]">{modeLabel(row.mode)}</span>
          )}
        </span>
        <span className="flex flex-wrap gap-x-2.5 gap-y-0.5 text-xs text-[var(--text-muted)]">
          {row.startTime && (
            <span className="font-mono">
              {row.startTime}
              {row.endTime ? `–${row.endTime}` : ""}
            </span>
          )}
          {tags.length > 0 && <span>{tags.join(" · ")}</span>}
          {row.cost != null && <span className="font-mono">₱{row.cost.toLocaleString()}</span>}
          {row.notes && <span className="italic truncate max-w-[16rem]">{row.notes}</span>}
        </span>
      </span>
      <span className="flex items-center gap-2 shrink-0">
        {row.videoUrl && (
          <svg width="14" height="14" viewBox="0 0 24 24" fill="#FF0000" aria-label="Has video">
            <path d={YT_PATH} />
          </svg>
        )}
        {dur && <span className="text-[11px] font-mono font-semibold px-2 py-0.5 rounded-full bg-[var(--surface-alt)] text-[var(--accent)]">{dur}</span>}
      </span>
    </button>
  );
}

function PlaceField({
  label,
  value,
  onChange,
  options,
  exclude,
  listId,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
  exclude: string;
  listId: string;
}) {
  const quick = options.filter((o) => o !== exclude && o !== value).slice(0, 5);
  return (
    <Field label={label}>
      <input list={listId} value={value} onChange={(e) => onChange(e.target.value)} className={inputClass} autoComplete="off" placeholder="Place" />
      <datalist id={listId}>
        {options.map((o) => (
          <option key={o} value={o} />
        ))}
      </datalist>
      {quick.length > 0 && (
        <div className="flex gap-1.5 overflow-x-auto scrollbar-none">
          {quick.map((o) => (
            <button key={o} type="button" onClick={() => onChange(o)} className={`${chip(false)} shrink-0 min-h-8`}>
              {o}
            </button>
          ))}
        </div>
      )}
    </Field>
  );
}

function TimeField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return (
    <Field
      label={label}
      aside={
        <button type="button" onClick={() => onChange(nowPH())} className="text-[11px] font-medium text-[var(--accent)] hover:underline">
          Now
        </button>
      }
    >
      <input type="time" value={value} onChange={(e) => onChange(e.target.value)} className={inputClass} />
    </Field>
  );
}

function DriverPicker({
  form,
  set,
}: {
  form: TripForm;
  set: (patch: Partial<TripForm>) => void;
}) {
  const [people, setPeople] = useState<Person[] | null>(null);
  const [q, setQ] = useState("");

  useEffect(() => {
    if (form.driver !== "person" || people) return;
    fetch("/api/admin/persons")
      .then((r) => (r.ok ? r.json() : []))
      .then(setPeople);
  }, [form.driver, people]);

  const chosen = people?.find((p) => p.id === form.driverPersonId);
  const matches = useMemo(() => {
    const s = q.trim().toLowerCase();
    if (!people || !s) return [];
    return people
      .filter((p) => p.id !== MY_PERSON_ID && `${p.name} ${p.nickname ?? ""}`.toLowerCase().includes(s))
      .slice(0, 6);
  }, [people, q]);

  return (
    <Field label="Who drove?">
      <div className="flex gap-1.5">
        {(
          [
            ["me", "Me"],
            ["hired", "Hired / app"],
            ["person", "Someone I know"],
          ] as const
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => set({ driver: k, driverPersonId: k === "me" ? MY_PERSON_ID : k === "hired" ? null : form.driver === "person" ? form.driverPersonId : null })}
            className={chip(form.driver === k)}
          >
            {label}
          </button>
        ))}
      </div>
      {form.driver === "person" && (
        <div className="flex flex-col gap-1.5">
          {chosen && form.driverPersonId != null ? (
            <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-[14px] bg-[var(--surface-alt)] text-sm">
              <span>{chosen.nickname ? `${chosen.nickname} (${chosen.name})` : chosen.name}</span>
              <button type="button" onClick={() => set({ driverPersonId: null })} className="text-xs text-[var(--text-muted)] hover:text-[var(--text)]">
                Change
              </button>
            </div>
          ) : (
            <>
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder={people ? "Search people…" : "Loading people…"} className={inputClass} />
              {matches.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => {
                    set({ driverPersonId: p.id });
                    setQ("");
                  }}
                  className="text-left px-3 py-2 rounded-[12px] text-sm hover:bg-[var(--surface-alt)]"
                >
                  {p.nickname ? `${p.nickname} · ` : ""}
                  <span className="text-[var(--text-muted)]">{p.name}</span>
                </button>
              ))}
            </>
          )}
        </div>
      )}
    </Field>
  );
}

function TripSheet({
  id,
  title,
  initial,
  sugg,
  onClose,
  onSaved,
}: {
  id: number | null;
  title: string;
  initial: TripForm;
  sugg: TransportSuggestions | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<TripForm>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [more, setMore] = useState(!!(initial.notes || initial.videoUrl));
  const set = (patch: Partial<TripForm>) => setForm((f) => ({ ...f, ...patch }));
  const meta = MODE_META[form.mode];

  // Used modes first (most-used first), then the rest in their natural order.
  const modes = useMemo(() => {
    const used = (sugg?.modes ?? []).map((m) => m.mode).filter(isMode);
    return [...used, ...TRANSPORT_MODES.filter((m) => !used.includes(m))];
  }, [sugg]);
  const places = useMemo(() => (sugg?.places ?? []).map((p) => p.name), [sugg]);
  const providers = useMemo(
    () => [...new Set([...meta.providers, ...(sugg?.providers ?? [])])],
    [meta, sugg],
  );

  const mins = tripMinutes(form.startTime || null, form.endTime || null);
  const badTimes = !!(form.startTime && form.endTime && mins == null);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const res = await fetch(id ? `/api/admin/transports/${id}` : "/api/admin/transports", {
        method: id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...form, driverPersonId: form.driver === "me" ? MY_PERSON_ID : form.driverPersonId }),
      });
      if (res.ok) onSaved();
      else setError((await res.json().catch(() => ({}))).error || "Couldn’t save.");
    } catch {
      setError("Couldn’t save. Check connection.");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!id || !confirm("Delete this trip?")) return;
    setSaving(true);
    const res = await fetch(`/api/admin/transports/${id}`, { method: "DELETE" });
    setSaving(false);
    if (res.ok) onSaved();
    else setError("Couldn’t delete.");
  }

  return (
    <Sheet title={title} onClose={onClose}>
      <form onSubmit={save} className="flex flex-col gap-5">
        <Field label="Mode">
          <div className="grid grid-cols-4 gap-1.5">
            {modes.map((m) => {
              const Icon = MODE_ICONS[m];
              const on = form.mode === m;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => set({ mode: m, driver: m === form.mode ? form.driver : "hired", driverPersonId: m === form.mode ? form.driverPersonId : null })}
                  aria-pressed={on}
                  className={`flex flex-col items-center justify-center gap-1 min-h-14 rounded-[14px] border text-[11px] font-medium transition-colors duration-200 ${
                    on
                      ? "bg-[var(--accent)] border-[var(--accent)] text-white"
                      : "bg-[var(--surface)] border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]"
                  }`}
                >
                  <Icon size={18} strokeWidth={1.75} aria-hidden />
                  {MODE_META[m].label}
                </button>
              );
            })}
          </div>
        </Field>

        {meta.asksDriver && <DriverPicker form={form} set={set} />}

        {meta.asksProvider && !(meta.asksDriver && form.driver !== "hired") && (
          <Field label={form.mode === "train" || form.mode === "bus" ? "Line / operator" : "App / provider"}>
            <input list="trip-providers" value={form.provider} onChange={(e) => set({ provider: e.target.value })} className={inputClass} autoComplete="off" placeholder="Optional" />
            <datalist id="trip-providers">
              {providers.map((p) => (
                <option key={p} value={p} />
              ))}
            </datalist>
            {meta.providers.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {meta.providers.map((p) => (
                  <button key={p} type="button" onClick={() => set({ provider: form.provider === p ? "" : p })} className={`${chip(form.provider === p)} min-h-8`}>
                    {p}
                  </button>
                ))}
              </div>
            )}
          </Field>
        )}

        <div className="flex flex-col gap-3">
          <PlaceField label="From" value={form.origin} onChange={(v) => set({ origin: v })} options={places} exclude={form.destination} listId="trip-from" />
          <div className="flex justify-center -my-1">
            <button
              type="button"
              onClick={() => set({ origin: form.destination, destination: form.origin })}
              className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text)] px-3 min-h-8 rounded-full hover:bg-[var(--surface-alt)]"
            >
              <ArrowLeftRight size={14} className="rotate-90" /> Swap
            </button>
          </div>
          <PlaceField label="To" value={form.destination} onChange={(v) => set({ destination: v })} options={places} exclude={form.origin} listId="trip-to" />
        </div>

        <Field label="Date">
          <input type="date" value={form.date} onChange={(e) => set({ date: e.target.value })} required className={inputClass} />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <TimeField label="Start" value={form.startTime} onChange={(v) => set({ startTime: v })} />
          <TimeField label="End" value={form.endTime} onChange={(v) => set({ endTime: v })} />
        </div>
        {(mins != null || badTimes) && (
          <p className={`-mt-3 text-xs font-mono ${badTimes ? "text-red-500" : "text-[var(--text-muted)]"}`}>
            {badTimes ? "End must be after start." : `${formatMinutes(mins)} trip`}
          </p>
        )}

        <Field label="Cost (₱, optional)">
          <input type="number" inputMode="decimal" min="0" step="any" value={form.cost} onChange={(e) => set({ cost: e.target.value })} className={inputClass} placeholder="0" />
        </Field>

        {more ? (
          <>
            <Field label="Notes">
              <textarea value={form.notes} onChange={(e) => set({ notes: e.target.value })} rows={2} className={`${inputClass} resize-y`} />
            </Field>
            <Field label="Video URL">
              <input type="url" value={form.videoUrl} onChange={(e) => set({ videoUrl: e.target.value })} placeholder="https://youtube.com/watch?v=…" className={inputClass} />
            </Field>
          </>
        ) : (
          <button type="button" onClick={() => setMore(true)} className="self-start text-xs font-medium text-[var(--accent)] hover:underline -mt-2">
            + Notes / video
          </button>
        )}

        {error && <p className="text-sm text-red-500">{error}</p>}
        <div className="flex gap-2 pt-1 sticky bottom-0 bg-[var(--surface)] pb-1">
          <button type="submit" disabled={saving || badTimes} className={`${primaryBtn} flex-1`}>
            {saving && <Spinner light />}
            {id ? "Save" : "Add trip"}
          </button>
          {id && (
            <button type="button" onClick={remove} disabled={saving} className={`${secondaryBtn} text-[var(--warm)]`}>
              Delete
            </button>
          )}
        </div>
      </form>
    </Sheet>
  );
}

// ── Charging ────────────────────────────────────────────────────────────────

type ChargeForm = { date: string; time: string; item: ChargeItem; barsBefore: number | null; notes: string };

const ITEM_ICON: Record<ChargeItem, LucideIcon> = { ebike: Zap, helmet: HardHat };
const ITEM_LABEL: Record<ChargeItem, string> = { ebike: "E-bike", helmet: "Helmet" };

function Bars({ value }: { value: number | null }) {
  if (value == null) return <span className="text-xs text-[var(--text-muted)]">—</span>;
  return (
    <span className="inline-flex items-end gap-0.5" aria-label={`${value} of 5 bars`} title={`${value} bar${value === 1 ? "" : "s"} left`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <span key={i} className={`w-1.5 rounded-[2px] ${i <= value ? "bg-[var(--accent)]" : "bg-[var(--surface-alt)] border border-[var(--border)]"}`} style={{ height: 6 + i * 2 }} />
      ))}
    </span>
  );
}

function ChargesView() {
  const [rows, setRows] = useState<ChargeListRow[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [fetching, setFetching] = useState(false);
  const [sheet, setSheet] = useState<{ id: number | null; form: ChargeForm } | null>(null);

  const load = useCallback(async (p: number) => {
    setFetching(true);
    try {
      const res = await fetch(`/api/admin/charges?page=${p}&limit=${PAGE_SIZE}`);
      if (res.ok) {
        const json = await res.json();
        setRows(json.data ?? []);
        setTotal(json.total ?? 0);
        setPage(json.page ?? p);
        setTotalPages(json.totalPages || 1);
      }
    } finally {
      setFetching(false);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-mount; state is set after the await
    load(1);
  }, [load]);

  const newForm = (item: ChargeItem): ChargeForm => ({ date: todayPH(), time: "", item, barsBefore: null, notes: "" });

  return (
    <section className="bg-[var(--surface)] rounded-[20px] border border-[var(--border)] p-4 sm:p-6">
      <h2 className="font-heading font-bold text-base text-[var(--text)] flex items-center gap-2 mb-4">
        Charging <span className="font-normal text-[var(--text-muted)] text-sm">({total})</span>
        {fetching && <Spinner />}
      </h2>
      <div className="grid grid-cols-2 gap-2 mb-4">
        {CHARGE_ITEMS.map((item) => {
          const Icon = ITEM_ICON[item];
          return (
            <button key={item} onClick={() => setSheet({ id: null, form: newForm(item) })} className={item === "ebike" ? primaryBtn : secondaryBtn}>
              <BatteryCharging size={16} /> {ITEM_LABEL[item]}
              <Icon size={14} className="opacity-70" />
            </button>
          );
        })}
      </div>

      {rows.length === 0 ? (
        <p className="text-sm text-[var(--text-muted)] py-6 text-center">{fetching ? "Loading…" : "No charges yet."}</p>
      ) : (
        <div className="flex flex-col">
          {groupByDate(rows).map(([date, dayRows]) => (
            <div key={date}>
              <DayHeader date={date} />
              <div className="flex flex-col divide-y divide-[var(--border)]">
                {dayRows.map((c) => {
                  const Icon = ITEM_ICON[c.item];
                  return (
                    <button
                      key={c.id}
                      onClick={() =>
                        setSheet({ id: c.id, form: { date: c.date, time: c.time ?? "", item: c.item, barsBefore: c.barsBefore, notes: c.notes ?? "" } })
                      }
                      className="w-full text-left py-3 flex items-center gap-3 hover:bg-[var(--surface-alt)] -mx-2 px-2 rounded-[12px] transition-colors duration-200"
                    >
                      <span className="w-8 h-8 shrink-0 rounded-full bg-[var(--surface-alt)] text-[var(--accent)] flex items-center justify-center">
                        <Icon size={16} strokeWidth={1.75} />
                      </span>
                      <span className="flex-1 min-w-0 flex flex-col gap-0.5">
                        <span className="text-sm text-[var(--text)]">
                          {ITEM_LABEL[c.item]}
                          {c.time && <span className="text-xs text-[var(--text-muted)] font-mono ml-2">{c.time}</span>}
                        </span>
                        <span className="text-xs text-[var(--text-muted)] flex flex-wrap gap-x-2.5">
                          {c.ridesSince != null && (
                            <span>
                              {c.ridesSince} ride{c.ridesSince === 1 ? "" : "s"}
                              {c.minutesSince ? ` · ${formatMinutes(c.minutesSince)}` : ""} since last charge
                            </span>
                          )}
                          {c.notes && <span className="italic">{c.notes}</span>}
                        </span>
                      </span>
                      {c.item === "ebike" && <Bars value={c.barsBefore} />}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
      <Pager page={page} totalPages={totalPages} go={load} />

      {sheet && (
        <ChargeSheet
          key={sheet.id ?? "new"}
          id={sheet.id}
          initial={sheet.form}
          onClose={() => setSheet(null)}
          onSaved={() => {
            setSheet(null);
            load(page);
          }}
        />
      )}
    </section>
  );
}

function ChargeSheet({
  id,
  initial,
  onClose,
  onSaved,
}: {
  id: number | null;
  initial: ChargeForm;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState<ChargeForm>(initial);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const set = (patch: Partial<ChargeForm>) => setForm((f) => ({ ...f, ...patch }));

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError("");
    try {
      const res = await fetch(id ? `/api/admin/charges/${id}` : "/api/admin/charges", {
        method: id ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      if (res.ok) onSaved();
      else setError((await res.json().catch(() => ({}))).error || "Couldn’t save.");
    } catch {
      setError("Couldn’t save. Check connection.");
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!id || !confirm("Delete this charge?")) return;
    setSaving(true);
    const res = await fetch(`/api/admin/charges/${id}`, { method: "DELETE" });
    setSaving(false);
    if (res.ok) onSaved();
    else setError("Couldn’t delete.");
  }

  return (
    <Sheet title={id ? "Edit charge" : "New charge"} onClose={onClose}>
      <form onSubmit={save} className="flex flex-col gap-5">
        <Field label="What">
          <div className="flex gap-1.5">
            {CHARGE_ITEMS.map((item) => {
              const Icon = ITEM_ICON[item];
              return (
                <button key={item} type="button" onClick={() => set({ item, barsBefore: item === "ebike" ? form.barsBefore : null })} className={chip(form.item === item)}>
                  <Icon size={14} /> {ITEM_LABEL[item]}
                </button>
              );
            })}
          </div>
        </Field>
        {form.item === "ebike" && (
          <Field label="Bars left when plugged in">
            <div className="grid grid-cols-6 gap-1.5">
              {[0, 1, 2, 3, 4, 5].map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => set({ barsBefore: form.barsBefore === b ? null : b })}
                  aria-pressed={form.barsBefore === b}
                  className={`min-h-11 rounded-[12px] border font-mono text-sm transition-colors duration-200 ${
                    form.barsBefore === b
                      ? "bg-[var(--accent)] border-[var(--accent)] text-white"
                      : "bg-[var(--surface)] border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]"
                  }`}
                >
                  {b}
                </button>
              ))}
            </div>
          </Field>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Field label="Date">
            <input type="date" value={form.date} onChange={(e) => set({ date: e.target.value })} required className={inputClass} />
          </Field>
          <TimeField label="Time" value={form.time} onChange={(v) => set({ time: v })} />
        </div>
        <Field label={form.item === "helmet" ? "Battery / notes (optional)" : "Notes (optional)"}>
          <input
            value={form.notes}
            onChange={(e) => set({ notes: e.target.value })}
            className={inputClass}
            placeholder={form.item === "helmet" ? "e.g. 4%" : undefined}
          />
        </Field>
        {error && <p className="text-sm text-red-500">{error}</p>}
        <div className="flex gap-2 pt-1">
          <button type="submit" disabled={saving} className={`${primaryBtn} flex-1`}>
            {saving && <Spinner light />}
            {id ? "Save" : "Add charge"}
          </button>
          {id && (
            <button type="button" onClick={remove} disabled={saving} className={`${secondaryBtn} text-[var(--warm)]`}>
              Delete
            </button>
          )}
        </div>
      </form>
    </Sheet>
  );
}

