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
import type { Charge, Person, Transport } from "@/lib/schema";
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
import {
  Combobox,
  DateHeading,
  EmptyState,
  List,
  PageHeader,
  Pager,
  SearchField,
  Segmented,
  Sheet,
  Skeleton,
  Spinner,
  SuggestInput,
  chip,
  ghostBtn,
  inputClass,
  labelClass,
  primaryBtn,
  secondaryBtn,
  todayPH,
  useDebounced,
  useFeedback,
} from "./ui";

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
    <section>
      <PageHeader title="Transports" subtitle="Trips and charging" />
      <Segmented
        value={view}
        onChange={setView}
        options={[
          { value: "trips", label: "Trips" },
          { value: "charging", label: "Charging" },
        ]}
        className="mb-4 sm:max-w-xs"
      />
      {view === "trips" ? <TripsView /> : <ChargesView />}
    </section>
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
  const [loaded, setLoaded] = useState(false);
  const [search, setSearch] = useState("");
  const query = useDebounced(search.trim(), 300);
  const [modeFilter, setModeFilter] = useState("");
  const [sugg, setSugg] = useState<TransportSuggestions | null>(null);
  const [sheet, setSheet] = useState<{ id: number | null; form: TripForm; title: string } | null>(null);
  const [chargeRows, setChargeRows] = useState<Charge[]>([]);
  const [showCharges, setShowCharges] = useState(true);
  const [chargeSheet, setChargeSheet] = useState<{ id: number | null; form: ChargeForm } | null>(null);
  // Charges sit in the timeline only where they make sense: no text search, and all modes or e-bike.
  const chargesApply = !query && (modeFilter === "" || modeFilter === "ebike");
  const withCharges = chargesApply && showCharges;

  const load = useCallback(async (p: number, q: string, mode: string, charges: boolean) => {
    setFetching(true);
    try {
      const params = new URLSearchParams({ page: String(p), limit: String(PAGE_SIZE) });
      if (q) params.set("q", q);
      if (mode) params.set("mode", mode);
      if (charges) params.set("charges", "1");
      const res = await fetch(`/api/admin/transports?${params}`);
      if (res.ok) {
        const json = await res.json();
        setRows(json.data ?? []);
        setChargeRows(json.charges ?? []);
        setTotal(json.total ?? 0);
        setPage(json.page ?? p);
        setTotalPages(json.totalPages || 1);
      }
    } finally {
      setFetching(false);
      setLoaded(true);
    }
  }, []);

  const loadSuggestions = useCallback(async () => {
    const res = await fetch("/api/admin/transports/places");
    if (res.ok) setSugg(await res.json());
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-mount; state is set after the await
    loadSuggestions();
  }, [loadSuggestions]);

  // Page 1 on mount and whenever the (debounced) search, mode filter or charges toggle changes.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-mount; state is set after the await
    load(1, query, modeFilter, withCharges);
  }, [load, query, modeFilter, withCharges]);

  const days = useMemo(() => timelineByDate(rows, withCharges ? chargeRows : []), [rows, chargeRows, withCharges]);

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

  function pickMode(m: string) {
    setModeFilter((cur) => (cur === m ? "" : m));
  }

  function afterSave() {
    setSheet(null);
    setChargeSheet(null);
    load(page, query, modeFilter, withCharges);
    loadSuggestions();
  }

  const lastLabel = sugg?.latest
    ? `${sugg.latest.destination ?? "?"} → ${sugg.latest.origin ?? "?"}`
    : null;

  return (
    <div>
      <div className="grid grid-cols-2 gap-2 mb-3">
        <button onClick={openNew} className={primaryBtn}>
          <Plus size={16} /> Trip
        </button>
        <button onClick={openReturn} className={`${secondaryBtn} min-w-0`} disabled={!sugg?.latest} title={lastLabel ?? undefined}>
          <Undo2 size={16} className="shrink-0" />
          <span className="truncate">Return{lastLabel ? <span className="hidden sm:inline">: {lastLabel}</span> : null}</span>
        </button>
      </div>

      <div className="flex flex-col gap-2 mb-3">
        <SearchField value={search} onChange={setSearch} placeholder="Search place, provider, notes, date…" />
        {((sugg && sugg.modes.length > 1) || chargesApply) && (
          <div className="flex gap-1.5 overflow-x-auto scrollbar-none -mx-4 px-4 sm:mx-0 sm:px-0">
            {chargesApply && (
              <button onClick={() => setShowCharges((v) => !v)} aria-pressed={showCharges} className={`${chip(showCharges)} shrink-0`} title="Show charging in the timeline">
                <BatteryCharging size={14} strokeWidth={1.75} />
                Charges
              </button>
            )}
            {sugg && sugg.modes.length > 1 && sugg.modes.map(({ mode, trips }) => (
              <button key={mode} onClick={() => pickMode(mode)} aria-pressed={modeFilter === mode} className={`${chip(modeFilter === mode)} shrink-0`}>
                <ModeIcon mode={mode} size={14} />
                {modeLabel(mode)}
                <span className="opacity-60 font-mono">{trips}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="flex items-center justify-between text-xs text-[var(--text-muted)] mb-1 px-1">
        <span className="font-mono tabular-nums">{total.toLocaleString()} trips</span>
        {fetching && loaded && <Spinner />}
      </div>

      {!loaded ? (
        <Skeleton rows={6} />
      ) : days.length === 0 ? (
        <EmptyState title={query || modeFilter ? "No trips match." : "No trips yet."} />
      ) : (
        <div className="flex flex-col gap-1">
          {days.map(({ date, items, trips, charges: nCharges }) => (
            <div key={date}>
              <DateHeading
                date={date}
                right={[trips && `${trips} ${trips === 1 ? "trip" : "trips"}`, nCharges && `${nCharges} ${nCharges === 1 ? "charge" : "charges"}`]
                  .filter(Boolean)
                  .join(" · ")}
              />
              <List>
                {items.map((it) =>
                  it.kind === "trip" ? (
                    <TripListRow key={`t${it.row.id}`} row={it.row} onOpen={() => setSheet({ id: it.row.id, form: tripToForm(it.row), title: "Edit trip" })} />
                  ) : (
                    <ChargeListItem key={`c${it.row.id}`} row={it.row} onOpen={() => setChargeSheet({ id: it.row.id, form: chargeToForm(it.row) })} />
                  ),
                )}
              </List>
            </div>
          ))}
        </div>
      )}
      <Pager page={page} totalPages={totalPages} onPage={(p) => load(p, query, modeFilter, withCharges)} busy={fetching} />

      {chargeSheet && (
        <ChargeSheet key={chargeSheet.id ?? "new"} id={chargeSheet.id} initial={chargeSheet.form} onClose={() => setChargeSheet(null)} onSaved={afterSave} />
      )}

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
    </div>
  );
}

type TimelineItem = { kind: "trip"; time: string | null; row: TripRow } | { kind: "charge"; time: string | null; row: Charge };

/** Trips and charges per day, newest first, ordered by time within the day (untimed ones last). */
function timelineByDate(trips: TripRow[], charges: Charge[]) {
  const byDate = new Map<string, TimelineItem[]>();
  const push = (date: string, it: TimelineItem) => {
    const list = byDate.get(date);
    if (list) list.push(it);
    else byDate.set(date, [it]);
  };
  for (const t of trips) push(t.date, { kind: "trip", time: t.startTime, row: t });
  for (const c of charges) push(c.date, { kind: "charge", time: c.time, row: c });
  return [...byDate.entries()]
    .sort(([a], [b]) => (a < b ? 1 : a > b ? -1 : 0))
    .map(([date, items]) => {
      // Stable sort keeps the server's order for ties and for untimed rows.
      items.sort((a, b) => (a.time && b.time ? (a.time < b.time ? 1 : a.time > b.time ? -1 : 0) : a.time ? -1 : b.time ? 1 : 0));
      const trips = items.filter((i) => i.kind === "trip").length;
      return { date, items, trips, charges: items.length - trips };
    });
}

function TripListRow({ row, onOpen }: { row: TripRow; onOpen: () => void }) {
  const dur = tripDuration(row.startTime, row.endTime);
  const who =
    row.driverPersonId === MY_PERSON_ID ? "I drove" : row.driverName ? `${row.driverName} drove` : null;
  const tags = [row.provider, who].filter(Boolean);
  return (
    <li>
    <button onClick={onOpen} className="w-full text-left px-4 py-3 min-h-[60px] flex gap-3 items-start hover:bg-[var(--surface-alt)]/50 transition-colors duration-200">
      <span className="mt-0.5 w-9 h-9 shrink-0 rounded-full bg-[var(--surface-alt)] text-[var(--accent)] flex items-center justify-center" title={modeLabel(row.mode)}>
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
    </li>
  );
}

function PlaceField({
  label,
  value,
  onChange,
  options,
  exclude,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  options: string[];
  exclude: string;
}) {
  const quick = options.filter((o) => o !== exclude && o !== value).slice(0, 5);
  return (
    <Field label={label}>
      <SuggestInput value={value} onChange={onChange} options={options.filter((o) => o !== exclude)} placeholder="Place" />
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

  useEffect(() => {
    if (form.driver !== "person" || people) return;
    fetch("/api/admin/persons")
      .then((r) => (r.ok ? r.json() : []))
      .then(setPeople);
  }, [form.driver, people]);

  const chosen = people?.find((p) => p.id === form.driverPersonId);
  const others = useMemo(() => (people ?? []).filter((p) => p.id !== MY_PERSON_ID), [people]);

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
              <button type="button" onClick={() => set({ driverPersonId: null })} className="text-xs font-medium text-[var(--accent)] min-h-8 px-2">
                Change
              </button>
            </div>
          ) : (
            <Combobox
              items={others}
              itemKey={(p) => p.id}
              itemText={(p) => `${p.name} ${p.nickname ?? ""}`}
              renderItem={(p) => (
                <span className="block px-3 py-2.5 text-sm">
                  {p.nickname ? `${p.nickname} · ` : ""}
                  <span className="text-[var(--text-muted)]">{p.name}</span>
                </span>
              )}
              onPick={(p) => set({ driverPersonId: p.id })}
              placeholder={people ? "Search people…" : "Loading people…"}
              max={6}
            />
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
  const { confirm, toast } = useFeedback();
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
    if (!id || !(await confirm({ title: "Delete this trip?", confirmLabel: "Delete", destructive: true }))) return;
    setSaving(true);
    const res = await fetch(`/api/admin/transports/${id}`, { method: "DELETE" });
    setSaving(false);
    if (res.ok) {
      toast("Trip deleted");
      onSaved();
    }
    else setError("Couldn’t delete.");
  }

  return (
    <Sheet
      title={title}
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          {id && (
            <button type="button" onClick={remove} disabled={saving} className={`${ghostBtn} !text-[var(--warm)]`}>
              Delete
            </button>
          )}
          <button type="submit" form="trip-form" disabled={saving || badTimes} className={`${primaryBtn} flex-1`}>
            {saving && <Spinner light />}
            {id ? "Save" : "Add trip"}
          </button>
        </div>
      }
    >
      <form id="trip-form" onSubmit={save} className="flex flex-col gap-5">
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
            <SuggestInput value={form.provider} onChange={(v) => set({ provider: v })} options={providers} placeholder="Optional" />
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
          <PlaceField label="From" value={form.origin} onChange={(v) => set({ origin: v })} options={places} exclude={form.destination} />
          <div className="flex justify-center -my-1">
            <button
              type="button"
              onClick={() => set({ origin: form.destination, destination: form.origin })}
              className="inline-flex items-center gap-1.5 text-xs text-[var(--text-muted)] hover:text-[var(--text)] px-3 min-h-8 rounded-full hover:bg-[var(--surface-alt)]"
            >
              <ArrowLeftRight size={14} className="rotate-90" /> Swap
            </button>
          </div>
          <PlaceField label="To" value={form.destination} onChange={(v) => set({ destination: v })} options={places} exclude={form.origin} />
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
      </form>
    </Sheet>
  );
}

// ── Charging ────────────────────────────────────────────────────────────────

type ChargeForm = { date: string; time: string; item: ChargeItem; barsBefore: number | null; notes: string };

const ITEM_ICON: Record<ChargeItem, LucideIcon> = { ebike: Zap, helmet: HardHat };
const ITEM_LABEL: Record<ChargeItem, string> = { ebike: "E-bike", helmet: "Helmet" };

function chargeToForm(c: Charge): ChargeForm {
  return { date: c.date, time: c.time ?? "", item: c.item, barsBefore: c.barsBefore, notes: c.notes ?? "" };
}

function ChargeListItem({ row: c, onOpen }: { row: Charge & { ridesSince?: number | null; minutesSince?: number | null }; onOpen: () => void }) {
  const Icon = ITEM_ICON[c.item];
  return (
    <li>
      <button onClick={onOpen} className="w-full text-left px-4 py-3 min-h-[60px] flex items-center gap-3 hover:bg-[var(--surface-alt)]/50 transition-colors duration-200">
        <span className="w-9 h-9 shrink-0 rounded-full bg-[var(--surface-alt)] text-[var(--warm)] flex items-center justify-center" title="Charging">
          <Icon size={16} strokeWidth={1.75} />
        </span>
        <span className="flex-1 min-w-0 flex flex-col gap-0.5">
          <span className="text-sm text-[var(--text)]">
            Charged {ITEM_LABEL[c.item].toLowerCase()}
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
    </li>
  );
}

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
  const [loaded, setLoaded] = useState(false);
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
      setLoaded(true);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-mount; state is set after the await
    load(1);
  }, [load]);

  const newForm = (item: ChargeItem): ChargeForm => ({ date: todayPH(), time: "", item, barsBefore: null, notes: "" });

  return (
    <div>
      <div className="grid grid-cols-2 gap-2 mb-3">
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

      <div className="flex items-center justify-between text-xs text-[var(--text-muted)] mb-1 px-1">
        <span className="font-mono tabular-nums">{total.toLocaleString()} charges</span>
        {fetching && loaded && <Spinner />}
      </div>

      {!loaded ? (
        <Skeleton rows={6} />
      ) : rows.length === 0 ? (
        <EmptyState title="No charges yet." />
      ) : (
        <div className="flex flex-col gap-1">
          {groupByDate(rows).map(([date, dayRows]) => (
            <div key={date}>
              <DateHeading date={date} />
              <List>
                {dayRows.map((c) => (
                  <ChargeListItem key={c.id} row={c} onOpen={() => setSheet({ id: c.id, form: chargeToForm(c) })} />
                ))}
              </List>
            </div>
          ))}
        </div>
      )}
      <Pager page={page} totalPages={totalPages} onPage={load} busy={fetching} />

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
    </div>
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
  const { confirm, toast } = useFeedback();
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
    if (!id || !(await confirm({ title: "Delete this charge?", confirmLabel: "Delete", destructive: true }))) return;
    setSaving(true);
    const res = await fetch(`/api/admin/charges/${id}`, { method: "DELETE" });
    setSaving(false);
    if (res.ok) {
      toast("Charge deleted");
      onSaved();
    }
    else setError("Couldn’t delete.");
  }

  return (
    <Sheet
      title={id ? "Edit charge" : "New charge"}
      onClose={onClose}
      footer={
        <div className="flex gap-2">
          {id && (
            <button type="button" onClick={remove} disabled={saving} className={`${ghostBtn} !text-[var(--warm)]`}>
              Delete
            </button>
          )}
          <button type="submit" form="charge-form" disabled={saving} className={`${primaryBtn} flex-1`}>
            {saving && <Spinner light />}
            {id ? "Save" : "Add charge"}
          </button>
        </div>
      }
    >
      <form id="charge-form" onSubmit={save} className="flex flex-col gap-5">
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
      </form>
    </Sheet>
  );
}


/** "+ Trip" from outside this tab (Today): loads suggestions, prefills like the Trips view does. */
export function NewTripSheet({ date, onClose, onSaved }: { date?: string; onClose: () => void; onSaved: () => void }) {
  const [sugg, setSugg] = useState<TransportSuggestions | null | undefined>(undefined);
  useEffect(() => {
    fetch("/api/admin/transports/places")
      .then((r) => (r.ok ? r.json() : null))
      .then(setSugg);
  }, []);
  if (sugg === undefined) return null;
  const m = sugg?.modes[0]?.mode;
  const form = emptyTrip(m && isMode(m) ? m : "ebike");
  if (date) form.date = date;
  if (sugg?.latest && sugg.latest.date === form.date && sugg.latest.destination) form.origin = sugg.latest.destination;
  return <TripSheet id={null} title="New trip" initial={form} sugg={sugg} onClose={onClose} onSaved={onSaved} />;
}
