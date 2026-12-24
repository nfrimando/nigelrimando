// Transport constants, mode metadata and pure stats. Client-safe: no DB imports
// (lib/schema.ts imports from here, not the other way round).

// How I travelled (app-level convention; not enforced in the DB).
export const TRANSPORT_MODES = [
  "walk", "ebike", "bicycle", "motorcycle", "car", "taxi", "tricycle", "jeepney", "bus", "train", "boat", "plane",
] as const;
export type TransportMode = (typeof TRANSPORT_MODES)[number];

export const CHARGE_ITEMS = ["ebike", "helmet"] as const;
export type ChargeItem = (typeof CHARGE_ITEMS)[number];

export type ModeMeta = {
  label: string;
  /** Ask "who drove?" (me / someone I know / hired). */
  asksDriver: boolean;
  /** Ask for an app, operator or line. */
  asksProvider: boolean;
  providers: string[];
};

const RIDE_HAIL_CAR = ["Grab", "inDrive"];
const RIDE_HAIL_MOTO = ["Angkas", "JoyRide", "Move It", "Grab"];

export const MODE_META: Record<TransportMode, ModeMeta> = {
  walk: { label: "Walk", asksDriver: false, asksProvider: false, providers: [] },
  ebike: { label: "E-bike", asksDriver: false, asksProvider: false, providers: [] },
  bicycle: { label: "Bicycle", asksDriver: false, asksProvider: false, providers: [] },
  motorcycle: { label: "Motorcycle", asksDriver: true, asksProvider: true, providers: RIDE_HAIL_MOTO },
  car: { label: "Car", asksDriver: true, asksProvider: true, providers: RIDE_HAIL_CAR },
  taxi: { label: "Taxi", asksDriver: false, asksProvider: true, providers: ["Grab Taxi"] },
  tricycle: { label: "Tricycle", asksDriver: false, asksProvider: false, providers: [] },
  jeepney: { label: "Jeepney", asksDriver: false, asksProvider: true, providers: ["Modern jeep"] },
  bus: { label: "Bus", asksDriver: false, asksProvider: true, providers: ["BGC Bus", "P2P", "EDSA Carousel"] },
  train: { label: "Train", asksDriver: false, asksProvider: true, providers: ["MRT-3", "LRT-1", "LRT-2", "PNR"] },
  boat: { label: "Boat", asksDriver: false, asksProvider: true, providers: ["Pasig River Ferry"] },
  plane: { label: "Plane", asksDriver: false, asksProvider: true, providers: ["PAL", "Cebu Pacific", "AirAsia"] },
};

export function isMode(v: unknown): v is TransportMode {
  return typeof v === "string" && (TRANSPORT_MODES as readonly string[]).includes(v);
}

export function modeLabel(mode: string | null): string {
  return mode && isMode(mode) ? MODE_META[mode].label : mode ?? "—";
}

export const isTime = (v: unknown): v is string => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

/** Minutes between two 'HH:MM' times on the same day; null if missing or not positive. */
export function tripMinutes(start: string | null, end: string | null): number | null {
  if (!start || !end) return null;
  const [sh, sm] = start.split(":").map(Number);
  const [eh, em] = end.split(":").map(Number);
  const mins = eh * 60 + em - (sh * 60 + sm);
  return mins > 0 ? mins : null;
}

/** 45 → "45m", 90 → "1h 30m", 120 → "2h". */
export function formatMinutes(mins: number | null): string | null {
  if (mins == null) return null;
  const m = Math.round(mins);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  return m % 60 ? `${h}h ${m % 60}m` : `${h}h`;
}

export function tripDuration(start: string | null, end: string | null): string | null {
  return formatMinutes(tripMinutes(start, end));
}

/** "13:05" → "1:05 PM". */
export function formatTime(t: string | null): string {
  if (!t) return "";
  const [h, m] = t.split(":").map(Number);
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
}

// ── Dates (local, PH) ────────────────────────────────────────────────────────

export function parseDate(s: string): Date {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function toDateStr(d: Date): string {
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
}

export function addDays(s: string, n: number): string {
  const d = parseDate(s);
  d.setDate(d.getDate() + n);
  return toDateStr(d);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((parseDate(b).getTime() - parseDate(a).getTime()) / 86_400_000);
}

/** Monday of the week containing `s`. */
export function weekStart(s: string): string {
  const dow = parseDate(s).getDay();
  return addDays(s, dow === 0 ? -6 : 1 - dow);
}

// ── Ebike stats ──────────────────────────────────────────────────────────────

export type RideRow = {
  date: string;
  startTime: string | null;
  endTime: string | null;
  origin: string | null;
  destination: string | null;
};
export type ChargeRow = { date: string; item: string; barsBefore: number | null };

export type DayStat = { date: string; rides: number; minutes: number };
export type WeekStat = { week: string; minutes: number; rides: number; days: number };
export type PlaceStat = { name: string; visits: number };
export type RouteStat = { a: string; b: string; trips: number; medianMinutes: number | null; lastDate: string };

export type RideStats = {
  rides: number;
  days: number;
  minutes: number;
  timedRides: number;
  avgMinutes: number | null;
  longestMinutes: number | null;
  byDay: Map<string, DayStat>;
  weekly: WeekStat[];
  /** Mon..Sun: share of those weekdays I rode on, and average minutes on a riding day. */
  weekdays: { label: string; rides: number; minutes: number; daysRidden: number; daysInPeriod: number }[];
  /** 0..23 by start hour. */
  hours: number[];
  places: PlaceStat[];
  routes: RouteStat[];
};

const median = (xs: number[]): number | null => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
};

/** Stats over rides in [from, to] (inclusive dates). */
export function rideStats(rows: RideRow[], from: string, to: string): RideStats {
  const byDay = new Map<string, DayStat>();
  const hours = Array<number>(24).fill(0);
  const placeCounts = new Map<string, number>();
  const routeMap = new Map<string, { a: string; b: string; mins: number[]; trips: number; lastDate: string }>();
  let minutes = 0;
  let timedRides = 0;
  let longest: number | null = null;

  for (const r of rows) {
    const mins = tripMinutes(r.startTime, r.endTime);
    const day = byDay.get(r.date) ?? { date: r.date, rides: 0, minutes: 0 };
    day.rides += 1;
    if (mins != null) {
      day.minutes += mins;
      minutes += mins;
      timedRides += 1;
      longest = Math.max(longest ?? 0, mins);
    }
    byDay.set(r.date, day);
    if (r.startTime) hours[Number(r.startTime.slice(0, 2))] += 1;
    if (r.destination) placeCounts.set(r.destination, (placeCounts.get(r.destination) ?? 0) + 1);
    if (r.origin && r.destination && r.origin !== r.destination) {
      const [a, b] = [r.origin, r.destination].sort();
      const key = `${a}\u0000${b}`;
      const route = routeMap.get(key) ?? { a, b, mins: [], trips: 0, lastDate: r.date };
      route.trips += 1;
      if (mins != null) route.mins.push(mins);
      if (r.date > route.lastDate) route.lastDate = r.date;
      routeMap.set(key, route);
    }
  }

  // Weekly buckets across the whole period, including empty weeks.
  const weekly: WeekStat[] = [];
  const weekIndex = new Map<string, WeekStat>();
  for (let w = weekStart(from); w <= to; w = addDays(w, 7)) {
    const ws = { week: w, minutes: 0, rides: 0, days: 0 };
    weekly.push(ws);
    weekIndex.set(w, ws);
  }
  for (const d of byDay.values()) {
    const ws = weekIndex.get(weekStart(d.date));
    if (!ws) continue;
    ws.minutes += d.minutes;
    ws.rides += d.rides;
    ws.days += 1;
  }

  const labels = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
  const weekdays = labels.map((label) => ({ label, rides: 0, minutes: 0, daysRidden: 0, daysInPeriod: 0 }));
  for (let d = from; d <= to; d = addDays(d, 1)) {
    const idx = (parseDate(d).getDay() + 6) % 7;
    weekdays[idx].daysInPeriod += 1;
    const day = byDay.get(d);
    if (day) {
      weekdays[idx].daysRidden += 1;
      weekdays[idx].rides += day.rides;
      weekdays[idx].minutes += day.minutes;
    }
  }

  return {
    rides: rows.length,
    days: byDay.size,
    minutes,
    timedRides,
    avgMinutes: timedRides ? minutes / timedRides : null,
    longestMinutes: longest,
    byDay,
    weekly,
    weekdays,
    hours,
    places: [...placeCounts.entries()]
      .map(([name, visits]) => ({ name, visits }))
      .sort((a, b) => b.visits - a.visits),
    routes: [...routeMap.values()]
      .map(({ a, b, mins, trips, lastDate }) => ({ a, b, trips, lastDate, medianMinutes: median(mins) }))
      .sort((x, y) => y.trips - x.trips || y.lastDate.localeCompare(x.lastDate)),
  };
}

export type ChargeStats = {
  lastDate: string | null;
  count: number;
  avgDaysBetween: number | null;
  avgRidesPerCharge: number | null;
  avgMinutesPerCharge: number | null;
  typicalBars: number | null;
};

/** Ebike charging cadence. `rides` are all ebike rides (any period) so gaps are measured correctly. */
export function chargeStats(chargeRows: ChargeRow[], rides: RideRow[], from: string, to: string): ChargeStats {
  const all = chargeRows.filter((c) => c.item === "ebike").sort((a, b) => a.date.localeCompare(b.date));
  const inPeriod = all.filter((c) => c.date >= from && c.date <= to);

  const gaps: number[] = [];
  const ridesPer: number[] = [];
  const minsPer: number[] = [];
  for (let i = 1; i < all.length; i++) {
    const prev = all[i - 1].date;
    const cur = all[i].date;
    if (cur < from || cur > to) continue;
    gaps.push(daysBetween(prev, cur));
    // Rides after the previous charge day up to and including this charge day.
    const between = rides.filter((r) => r.date > prev && r.date <= cur);
    ridesPer.push(between.length);
    minsPer.push(between.reduce((s, r) => s + (tripMinutes(r.startTime, r.endTime) ?? 0), 0));
  }
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  const bars = inPeriod.map((c) => c.barsBefore).filter((b): b is number => b != null);

  return {
    lastDate: all[all.length - 1]?.date ?? null,
    count: inPeriod.length,
    avgDaysBetween: avg(gaps),
    avgRidesPerCharge: avg(ridesPer),
    avgMinutesPerCharge: avg(minsPer),
    typicalBars: median(bars),
  };
}
