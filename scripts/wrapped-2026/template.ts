// 2026 Wrapped: HTML for the report and the Instagram cards, built from the same pieces.
// Every number comes from `Wrapped` (data.ts); nothing here is typed in by hand. Brief: docs/wrapped-2026.md
import { CATEGORY_COLOR, CATEGORY_ORDER } from "../../lib/interactions-stats";
import { CATEGORY_LABEL, type LabelCategory } from "../../lib/people";
import { MILKTEA_PRICE_EST, YEAR, YEAR_DAYS, month, parse, weekday, type GridValues, type Wrapped } from "./data";

// ── Palette (brief → Design) ────────────────────────────────────────────────

const C = {
  bg: "#F7F3EE", surface: "#FFFFFF", alt: "#EFE8DF", border: "#DDD4C9",
  text: "#171A1F", muted: "#66707A", accent: "#4E6877", warm: "#8B6C61",
  unlit: "#E6DED3", dashed: "#B3A89B", future: "#D3C9BC",
};
const mix = (a: string, b: string, t: number) => {
  const p = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const [x, y] = [p(a), p(b)];
  return "#" + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("");
};
/** unlit + 4 shades from pale to full, for one topic colour. */
const ramp = (hue: string) => [C.unlit, mix(C.bg, hue, 0.48), mix(C.bg, hue, 0.68), mix(C.bg, hue, 0.85), hue];
const LEVEL = ramp(C.accent);

/** One colour per topic, all from the site palette. */
const HUE = { tea: C.warm, bike: C.accent, padel: "#5E8365", gym: "#3A4048", people: C.accent };

// ── Icons (one per topic; 16×16, drawn in currentColor) ─────────────────────

const circ = (cx: number, cy: number, r: number) => `M${cx - r} ${cy}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0z`;
const ICONS: Record<string, string> = {
  // Boba cup: lid, straw, tapered cup with three pearls punched out.
  tea: `<rect x="2.6" y="3.6" width="10.8" height="1.9" rx=".9"/><path d="M8.4 3.8 10.2.4" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" fill="none"/><path fill-rule="evenodd" d="M3.6 6.3h8.8l-1.2 8.3a1.1 1.1 0 0 1-1.1.9H5.9a1.1 1.1 0 0 1-1.1-.9z${circ(6.3, 12.3, 0.95)}${circ(9.7, 12.3, 0.95)}${circ(8, 9.9, 0.95)}"/>`,
  // Padel racket: solid perforated face (no strings), short handle.
  padel: `<path fill-rule="evenodd" d="M3.2 6.1a4.8 5.6 0 1 0 9.6 0a4.8 5.6 0 1 0 -9.6 0z${circ(6.2, 4.4, 0.75)}${circ(9.8, 4.4, 0.75)}${circ(8, 6.2, 0.75)}${circ(6.2, 8, 0.75)}${circ(9.8, 8, 0.75)}${circ(8, 2.6, 0.75)}"/><rect x="6.9" y="11" width="2.2" height="4.8" rx=".9"/>`,
  // Dumbbell.
  gym: `<rect x="3" y="7" width="10" height="2" rx=".6"/><rect x="2.4" y="3.4" width="2.6" height="9.2" rx=".9"/><rect x="11" y="3.4" width="2.6" height="9.2" rx=".9"/><rect x=".5" y="5.4" width="1.7" height="5.2" rx=".7"/><rect x="13.8" y="5.4" width="1.7" height="5.2" rx=".7"/>`,
  // Bicycle.
  bike: `<g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"><circle cx="3.6" cy="10.9" r="3" stroke-width="1.5"/><circle cx="12.4" cy="10.9" r="3" stroke-width="1.5"/><path d="M3.6 10.9 6.3 5.2l2.4 5.7h-5.1M6.3 5.2h5l1.1 5.7M11.3 5.2 8.7 10.9M10.6 3.4h1.9M5.1 4.6h2.4" stroke-width="1.4"/></g>`,
};
/** Tall icons can grow past the cell a little; wide ones (bike, dumbbell) would touch their neighbours. */
const grow = (icon: string) => (icon === "tea" || icon === "padel" ? 1 : 0);
/** Hidden sprite with every icon + the rounded clip for striped cells. Put once in <body>. */
const SPRITE = `<svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>${Object.entries(ICONS)
  .map(([k, v]) => `<symbol id="i-${k}" viewBox="0 0 16 16" fill="currentColor">${v}</symbol>`)
  .join("")}<clipPath id="cell" clipPathUnits="objectBoundingBox"><rect width="1" height="1" rx=".22"/></clipPath></defs></svg>`;
const hueVars = (hue: string) => `--hue:${hue};--hue1:${mix(C.bg, hue, 0.4)}`;
const iconSvg = (k: string, color: string, size = 12) =>
  `<svg width="${size}" height="${size}" style="color:${color}" aria-hidden="true"><use href="#i-${k}"/></svg>`;

// ── Formatting ──────────────────────────────────────────────────────────────

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const n0 = (n: number) => Math.round(n).toLocaleString("en-US");
const pct = (x: number) => `${Math.round(x * 100)}%`;
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const WD = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const WD_LONG = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const fmtDate = (s: string) => `${MONTHS[month(s)]} ${parse(s).getDate()}`;
const range = (a: string | null, b: string | null) => (a && b ? `${fmtDate(a)}–${fmtDate(b)}` : "");
const hour12 = (h: number) => `${h % 12 || 12} ${h < 12 ? "am" : "pm"}`;
const argmax = (xs: number[]) => xs.reduce((best, v, i) => (v > xs[best] ? i : best), 0);
const title = (s: string) => s.replace(/\b\p{L}/gu, (c) => c.toUpperCase());

/** Quartile thresholds over the non-zero values, so "darker = more" is relative to that topic. */
function quantileLevels(values: GridValues) {
  const xs = Object.values(values).filter((v): v is number => v != null && v > 0).sort((a, b) => a - b);
  const q = (p: number) => xs[Math.min(xs.length - 1, Math.floor(p * xs.length))] ?? 1;
  const [a, b, c] = [q(0.25), q(0.5), q(0.75)];
  return (v: number) => (v <= 0 ? 0 : v <= a ? 1 : v <= b ? 2 : v <= c ? 3 : 4);
}

// ── The grid: 12 months × 31 days, one square per day ───────────────────────

type GridSpec = {
  values: GridValues;
  /** true when the topic logs every day, so a missing day means "not logged" (not zero). */
  dailyLog: boolean;
  level: (v: number) => number;
  tip: (date: string, v: number | null) => string;
  /** Topic icon (key of ICONS); omit for plain blocks. */
  icon?: string;
  /** Shades for levels 0–4 (defaults to the accent ramp). */
  shades?: string[];
  /** Multi-colour blocks: one equal stripe per colour (people: one per group present). */
  stripes?: (date: string) => string[];
};

function gridSvg(g: GridSpec, last: string, opts: { tips?: boolean; labels?: boolean; cls?: string } = {}) {
  const { tips = true, labels = true } = opts;
  const S = 14, G = 3, L = labels ? 34 : 0;
  const W = L + 31 * (S + G) - G, H = 12 * (S + G) - G;
  const out: string[] = [];
  if (labels)
    MONTHS.forEach((m, i) =>
      out.push(`<text x="0" y="${i * (S + G) + S - 3}" class="gl">${m}</text>`),
    );
  for (const d of YEAR_DAYS) {
    const x = L + (parse(d).getDate() - 1) * (S + G), y = month(d) * (S + G);
    const raw = g.values[d];
    const v = raw === undefined ? (g.dailyLog ? null : 0) : raw;
    const t = tips ? `<title>${esc(g.tip(d, d > last ? null : v))}</title>` : "";
    const shades = g.shades ?? LEVEL;
    const stripes = v && v > 0 && g.stripes ? g.stripes(d) : [];
    if (d > last) out.push(`<circle cx="${x + S / 2}" cy="${y + S / 2}" r="1.6" fill="${C.future}">${t}</circle>`);
    else if (v === null)
      out.push(`<rect x="${x + 0.75}" y="${y + 0.75}" width="${S - 1.5}" height="${S - 1.5}" rx="3" fill="none" stroke="${C.dashed}" stroke-width="1.2" stroke-dasharray="2.2 1.8">${t}</rect>`);
    else if (stripes.length) {
      const w = S / stripes.length;
      out.push(`<g clip-path="url(#cell)">${t}${stripes.map((c, i) => `<rect x="${(x + i * w).toFixed(2)}" y="${y}" width="${(w + 0.05).toFixed(2)}" height="${S}" fill="${c}"/>`).join("")}</g>`);
    } else if (g.icon) out.push(`<use href="#i-${g.icon}" x="${x - grow(g.icon)}" y="${y - grow(g.icon)}" width="${S + 2 * grow(g.icon)}" height="${S + 2 * grow(g.icon)}" color="${shades[v > 0 ? g.level(v) : 0]}">${t}</use>`);
    else out.push(`<rect x="${x}" y="${y}" width="${S}" height="${S}" rx="3" fill="${shades[v > 0 ? g.level(v) : 0]}">${t}</rect>`);
  }
  return `<svg class="grid ${opts.cls ?? ""}" viewBox="0 0 ${W} ${H}" role="img" aria-label="365-day calendar">${out.join("")}</svg>`;
}

type LegendItem = { kind: "lit" | "unlit" | "unlogged" | "future" | "scale"; label: string; color?: string };
/** Swatches use the grid's own icon and shades, so the legend looks like the cells. */
function legend(items: LegendItem[], spec: { icon?: string; shades?: string[] } = {}) {
  const shades = spec.shades ?? LEVEL;
  const one = (color: string) => (spec.icon ? iconSvg(spec.icon, color) : `<i style="background:${color}"></i>`);
  const sw = (k: string, color?: string) =>
    color ? one(color)
    : k === "lit" ? one(shades[4])
    : k === "unlit" ? one(C.unlit)
    : k === "unlogged" ? `<i class="dash"></i>`
    : k === "future" ? `<i class="fut"></i>`
    : shades.slice(1).map(one).join("");
  return `<div class="legend">${items.map((it) => `<span>${sw(it.kind, it.color)}${esc(it.label)}</span>`).join("")}</div>`;
}

// ── Small visuals ───────────────────────────────────────────────────────────

/** Vertical columns (months, weekdays, hours). */
function cols(values: number[], labels: string[], opts: { hi?: number[]; fmt?: (v: number) => string; every?: number } = {}) {
  const { hi = [argmax(values)], fmt = n0, every = 1 } = opts;
  const W = 320, H = 120, top = 18, bottom = 18, gap = values.length > 12 ? 2 : 5;
  const bw = (W - gap * (values.length - 1)) / values.length;
  const max = Math.max(...values, 1);
  const bars = values.map((v, i) => {
    const h = ((H - top - bottom) * v) / max, x = i * (bw + gap), y = H - bottom - h;
    const on = hi.includes(i);
    return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${bw.toFixed(1)}" height="${Math.max(h, 1).toFixed(1)}" rx="2" style="fill:var(${on ? "--hue" : "--hue1"})"/>`
      + (on ? `<text x="${(x + bw / 2).toFixed(1)}" y="${(y - 5).toFixed(1)}" class="cv">${esc(fmt(v))}</text>` : "")
      + (i % every === 0 ? `<text x="${(x + bw / 2).toFixed(1)}" y="${H - 4}" class="cl">${esc(labels[i])}</text>` : "");
  });
  return `<svg class="viz" viewBox="0 0 ${W} ${H}">${bars.join("")}</svg>`;
}

/** Horizontal bars, each against its own max (or 1 for shares). */
function bars(items: { label: string; value: number; display: string; color?: string; hi?: boolean }[], max?: number) {
  const m = max ?? Math.max(...items.map((i) => i.value), 1);
  return `<div class="bars">${items
    .map(
      (it) => `<div class="bar${it.hi ? " hi" : ""}"><span class="bl">${esc(it.label)}</span><span class="bt"><b style="width:${((100 * it.value) / m).toFixed(1)}%;${it.color ? `background:${it.color}` : ""}"></b></span><span class="bv">${esc(it.display)}</span></div>`,
    )
    .join("")}</div>`;
}

/** The year as one thin strip, with a date range lit. */
function strip(start: string | null, end: string | null) {
  const W = 365 * 2;
  const r = YEAR_DAYS.map((d, i) => {
    const on = start && end && d >= start && d <= end;
    return `<rect x="${i * 2}" y="${on ? 0 : 8}" width="2" height="${on ? 28 : 12}" style="fill:${on ? "var(--hue)" : C.unlit}"/>`;
  });
  const ticks = MONTHS.map((m, i) => {
    const x = YEAR_DAYS.findIndex((d) => month(d) === i) * 2;
    return `<text x="${x}" y="54" class="sl">${m}</text>`;
  });
  return `<svg class="viz" viewBox="0 0 ${W} 60">${r.join("")}${ticks.join("")}</svg>`;
}

/** n squares, the first `lit` filled. */
const squares = (n: number, lit = n) =>
  `<div class="squares">${Array.from({ length: n }, (_, i) => `<i${i < lit ? ' class="on"' : ""}></i>`).join("")}</div>`;

/** n dots in a field. */
function dots(n: number, perRow = 24) {
  const r = 5, s = 13, rows = Math.ceil(n / perRow);
  const c = Array.from({ length: n }, (_, i) => `<circle cx="${(i % perRow) * s + r}" cy="${Math.floor(i / perRow) * s + r}" r="${r}" style="fill:var(--hue)"/>`);
  return `<svg class="viz" viewBox="0 0 ${perRow * s} ${rows * s}">${c.join("")}</svg>`;
}

// ── Cat (the recurring small detail) ────────────────────────────────────────

const cat = (cls = "cat") =>
  `<svg class="${cls}" viewBox="0 0 40 40" aria-hidden="true"><path d="M12 37c-4 0-6-3-5-7 1-4 4-8 5-10V9l4.5 4h7L28 9v11c1 2 4 6 5 10 1 4-1 7-5 7z" fill="${C.warm}"/><path d="M30 35c5 0 8-2 8-6" fill="none" stroke="${C.warm}" stroke-width="2.6" stroke-linecap="round"/><circle cx="17" cy="18" r="1.3" fill="${C.bg}"/><circle cx="23" cy="18" r="1.3" fill="${C.bg}"/></svg>`;

// ── Topics ──────────────────────────────────────────────────────────────────

type Insight = { kicker: string; big: string; text: string; viz: string };
type Topic = {
  id: string; tab: string;
  hero: { big: string; unit: string; line: string };
  grid: GridSpec; legend: string; caption: string;
  insights: Insight[];
  logged: string; // HTML
  card: { big: string; unit: string; joke: string; small: string; grid?: GridSpec; legend?: string };
  lit: number; // days lit, for the overview
  hue: string; // the topic colour; charts in its tab use it
};

export function buildTopics(w: Wrapped): { topics: Topic[]; overview: Topic } {
  const { tea, bike, pad, ppl, g, elapsed, lastLogged } = w;
  const upTo = `Jan 1–${fmtDate(lastLogged)}`;
  const futureLegend = lastLogged < `${YEAR}-12-31` ? [{ kind: "future" as const, label: "not logged yet" }] : [];

  // Milk tea ──
  const teaMonth = argmax(tea.byMonth), teaWd = argmax(tea.wdAvg), fav = tea.shops.top[0];
  const milk: Topic = {
    id: "milk-tea", tab: "Milk tea",
    hero: { big: n0(tea.cups), unit: "cups of milk tea", line: `Milk tea on ${tea.teaDays} of the ${tea.logged} days I logged. ${tea.zeroDays} days without.` },
    grid: {
      values: tea.values, dailyLog: true,
      level: (v) => (v <= 0 ? 0 : Math.min(4, v)),
      tip: (d, v) => `${fmtDate(d)} · ${v === null ? "not logged" : `${v} cup${v === 1 ? "" : "s"}`}`,
      icon: "tea", shades: ramp(HUE.tea),
    },
    legend: legend([{ kind: "scale", label: "1 · 2 · 3 · 4+ cups" }, { kind: "unlit", label: "logged zero" }, { kind: "unlogged", label: "not logged" }, ...futureLegend], { icon: "tea", shades: ramp(HUE.tea) }),
    caption: `Record: ${tea.maxCups} cups in a day, ${tea.maxDays.length} times.`,
    insights: [
      { kicker: "estimated spend", big: `₱${n0(tea.estSpend)}`, text: `${n0(tea.cups)} cups at about ₱${MILKTEA_PRICE_EST} each (est., not receipts). Every dot below is one cup.`, viz: dots(tea.cups, 44) },
      { kicker: "longest streak", big: `${tea.streak.length} days`, text: `Milk tea every single day, ${range(tea.streak.start, tea.streak.end)}.`, viz: strip(tea.streak.start, tea.streak.end) },
      { kicker: "busiest month", big: MONTHS_LONG[teaMonth], text: `${tea.byMonth[teaMonth]} cups in ${MONTHS_LONG[teaMonth]}, the most of any month.`, viz: cols(tea.byMonth, MONTHS.map((m) => m[0])) },
      fav
        ? { kicker: "favorite shop", big: title(fav.shop), text: `${fav.cups} of the ${tea.shops.known} cups where I noted the shop. Most cups have no shop logged, so treat this as a hint.`, viz: bars(tea.shops.top.map((s, i) => ({ label: title(s.shop), value: s.cups, display: String(s.cups), hi: i === 0 }))) }
        : { kicker: "per milk-tea day", big: tea.perDrinkingDay.toFixed(1), text: "cups on an average milk-tea day.", viz: "" },
      { kicker: "thirstiest day", big: `${WD_LONG[teaWd]}s`, text: `${tea.wdAvg[teaWd].toFixed(1)} cups on an average ${WD_LONG[teaWd]}.`, viz: cols(tea.wdAvg, WD, { fmt: (v) => v.toFixed(1) }) },
    ],
    logged: `<p>Logged every night as a habit in my admin app: how many cups that day. Because every day gets an entry, a <b>dashed square</b> means I didn't log that day, and a <b>pale solid square</b> means I logged zero.</p><p>The spend is an estimate (₱${MILKTEA_PRICE_EST} a cup), not actual receipts. The shop was only noted for ${tea.shops.known} of ${n0(tea.cups)} cups.</p>`,
    card: { big: n0(tea.cups), unit: "cups of milk tea", joke: `${tea.zeroDays} days without. I don't remember them either.`, small: `≈ ₱${n0(tea.estSpend)} (est.) · ${tea.streak.length}-day streak` },
    lit: tea.teaDays, hue: HUE.tea,
  };

  // E-bike ──
  const hours = bike.minutes / 60, bikeMonth = argmax(bike.byMonth), peakHour = argmax(bike.hours), bikeWd = argmax(bike.wd);
  const firstMonth = bike.byMonth.findIndex((n) => n > 0);
  const bikeLv = quantileLevels(bike.values);
  const ebike: Topic = {
    id: "e-bike", tab: "E-bike",
    hero: { big: n0(bike.rides), unit: "e-bike rides", line: `On ${bike.rideDays} days, about ${n0(hours)} hours in the saddle.` },
    grid: { values: bike.values, dailyLog: false, level: bikeLv, tip: (d, v) => `${fmtDate(d)} · ${v === null ? "not logged yet" : `${v} ride${v === 1 ? "" : "s"}`}`, icon: "bike", shades: ramp(HUE.bike) },
    legend: legend([{ kind: "scale", label: "fewer → more rides" }, { kind: "unlit", label: "no ride logged" }, ...futureLegend], { icon: "bike", shades: ramp(HUE.bike) }),
    caption: `Most in one day: ${bike.maxRides} rides.`,
    insights: [
      { kicker: "the ramp", big: `${bike.byMonth[firstMonth]} → ${bike.byMonth[bikeMonth]}`, text: `${bike.byMonth[firstMonth]} rides in ${MONTHS_LONG[firstMonth]}, ${bike.byMonth[bikeMonth]} in ${MONTHS_LONG[bikeMonth]}. It became the default way to get anywhere.`, viz: cols(bike.byMonth, MONTHS.map((m) => m[0]), { hi: [firstMonth, bikeMonth] }) },
      { kicker: "rush hour", big: hour12(peakHour), text: `${bike.hours[peakHour]} rides started in the ${hour12(peakHour)} hour, more than any other.`, viz: cols(bike.hours, Array.from({ length: 24 }, (_, h) => String(h)), { every: 6 }) },
      { kicker: "short hops", big: `${Math.round(bike.avgRide)} min`, text: `The average ride. Short trips add up: ${n0(bike.minutes)} minutes this year.`, viz: squares(Math.min(60, Math.round(bike.avgRide * 2)), Math.round(bike.avgRide)) },
      { kicker: "to padel", big: n0(bike.padelRides), text: `rides ended at a padel court (${pct(bike.padelRides / bike.rides)} of all rides).`, viz: bars(bike.topPadelDest.map((p, i) => ({ label: p.name, value: p.n, display: String(p.n), hi: i === 0 }))) },
      { kicker: "longest streak", big: `${bike.streak.length} days`, text: `Riding every day, ${range(bike.streak.start, bike.streak.end)}. ${WD_LONG[bikeWd]} was the busiest weekday overall.`, viz: strip(bike.streak.start, bike.streak.end) },
    ],
    logged: `<p>Every ride leg is logged with start and end time and where I went. Days without a square mean no ride was logged: I can't tell "didn't ride" from "forgot to log".</p><p>${bike.rides - bike.timed} rides have no times, so hours count ${bike.timed} rides. Places other than padel courts stay private.</p>`,
    card: { big: n0(bike.rides), unit: "e-bike rides", joke: `Average ride: ${Math.round(bike.avgRide)} minutes. I commute like a cat: short trips, lots of them.`, small: `≈ ${n0(hours)} hours · ${bike.rideDays} days` },
    lit: bike.rideDays, hue: HUE.bike,
  };

  // Padel ──
  const winRate = pad.won / pad.sets, prevRate = pad.prev.sets ? pad.prev.won / pad.prev.sets : 0;
  const monthRate = pad.byMonth.map((n, i) => (n ? pad.winsByMonth[i] / n : 0));
  const bestMonth = argmax(monthRate), topVenue = pad.venues[0];
  const padel: Topic = {
    id: "padel", tab: "Padel",
    hero: { big: n0(pad.sets), unit: "sets of padel", line: `On ${pad.days} days. Won ${n0(pad.won)} of them (${pct(winRate)}).` },
    grid: { values: pad.values, dailyLog: false, level: quantileLevels(pad.values), tip: (d, v) => `${fmtDate(d)} · ${v === null ? "not logged yet" : `${v} set${v === 1 ? "" : "s"}`}`, icon: "padel", shades: ramp(HUE.padel) },
    legend: legend([{ kind: "scale", label: "fewer → more sets" }, { kind: "unlit", label: "no padel logged" }, ...futureLegend], { icon: "padel", shades: ramp(HUE.padel) }),
    caption: `Most in one day: ${pad.maxSets} sets, ${pad.maxSetDays} times.`,
    insights: [
      { kicker: `vs ${YEAR - 1}`, big: pct(winRate), text: `Fewer sets than ${YEAR - 1} (${n0(pad.prev.sets)} → ${n0(pad.sets)}), about the same win rate (${pct(prevRate)} → ${pct(winRate)}).`, viz: bars([{ label: String(YEAR - 1), value: pad.prev.sets, display: `${n0(pad.prev.sets)} sets` }, { label: String(YEAR), value: pad.sets, display: `${n0(pad.sets)} sets`, hi: true }]) },
      { kicker: "best month", big: MONTHS_LONG[bestMonth], text: `Won ${pct(monthRate[bestMonth])} of sets in ${MONTHS_LONG[bestMonth]}.`, viz: cols(monthRate, MONTHS.map((m) => m[0]), { fmt: pct }) },
      { kicker: "hot streak", big: `${pad.bestWinRun} sets`, text: "won in a row, my longest run this year.", viz: squares(pad.bestWinRun) },
      { kicker: "the circle", big: n0(pad.people), text: "different people across the net or on my side. One dot each.", viz: dots(pad.people, 24) },
      { kicker: "home court", big: topVenue ? n0(topVenue.n) : "0", text: topVenue ? `sets at ${topVenue.name}, out of ${pad.venues.length} venues.` : "", viz: bars(pad.venues.slice(0, 5).map((v, i) => ({ label: v.name, value: v.n, display: String(v.n), hi: i === 0 }))) },
    ],
    logged: `<p>Every set is logged with its score, venue and the four players. A set counts as won when my side took more games. Only counts are shown here, never names.</p><p>A day without a square means no padel was logged.</p>`,
    card: { big: n0(pad.sets), unit: "sets of padel", joke: `Won ${pct(winRate)}. The other ${pct(1 - winRate)} were my partner's fault.`, small: `${pad.days} days · ${pad.bestWinRun} wins in a row` },
    lit: pad.days, hue: HUE.padel,
  };

  // People ──
  const work = ppl.presence.find((p) => p.category === "work");
  const family = ppl.presence.find((p) => p.category === "family");
  // Partner is left out of the streak: a "days with my partner" run sits too close to the private score.
  const longest = [...ppl.presence].filter((p) => p.category !== "partner").sort((a, b) => b.streak.length - a.streak.length)[0];
  const WITH: Record<string, string> = { hobby: "sport & hobby people", work: "work people", family: "family", school: "school friends", community: "community people", other: "people" };
  const shown = ppl.presence.filter((p) => p.days >= 5);
  const cats = (d: string): LabelCategory[] => [...(ppl.dayCats[d] ?? [])].sort((a, b) => CATEGORY_ORDER.indexOf(a) - CATEGORY_ORDER.indexOf(b));
  // New faces: padel wins the day's colour if anyone that day came through padel.
  const newFaceDays = new Map<string, boolean>();
  for (const f of ppl.newFaces) newFaceDays.set(f.date, (newFaceDays.get(f.date) ?? false) || f.padel);
  const viaPadel = ppl.newFaces.filter((f) => f.padel).length;
  const people: Topic = {
    id: "people", tab: "People",
    hero: { big: `${ppl.loggedDays}`, unit: `of ${elapsed} days with people in them`, line: "Who filled my days, by where I know them from. Groups only, never names." },
    grid: {
      values: ppl.values, dailyLog: false, level: () => 4,
      tip: (d, v) => `${fmtDate(d)} · ${v === null ? "not logged yet" : v ? cats(d).map((c) => CATEGORY_LABEL[c]).join(", ") || "people logged" : "nobody logged"}`,
      stripes: (d) => cats(d).map((c) => CATEGORY_COLOR[c]),
    },
    legend: legend([
      ...CATEGORY_ORDER.filter((c) => (ppl.presence.find((p) => p.category === c)?.days ?? 0) >= 5).map((c) => ({ kind: "lit" as const, label: CATEGORY_LABEL[c], color: CATEGORY_COLOR[c] })),
      { kind: "unlit", label: "nobody logged" }, ...futureLegend,
    ]) + `<p class="cap">One stripe per group that showed up that day. Stripes are equal: they say who was there, not how much.</p>`,
    caption: `Lit or not, never how many: the way I logged people changed on ${fmtDate(ppl.logAllSince)}.`,
    insights: [
      { kicker: "who shows up", big: `${shown.length} kinds`, text: "Share of days each kind of group showed up. A day can count for several, so these don't add up to 100%.", viz: bars(shown.map((p) => ({ label: p.label, value: p.share, display: pct(p.share), color: CATEGORY_COLOR[p.category] })), 1) },
      work
        ? { kicker: "work-life balance", big: pct(work.weekendShare), text: `of my weekends had someone from work in them (${pct(work.weekdayShare)} of weekdays). Working on it.`, viz: bars([{ label: "Weekdays", value: work.weekdayShare, display: pct(work.weekdayShare), color: CATEGORY_COLOR.work }, { label: "Weekends", value: work.weekendShare, display: pct(work.weekendShare), color: CATEGORY_COLOR.work, hi: true }], 1) }
        : { kicker: "", big: "", text: "", viz: "" },
      { kicker: "longest run", big: `${longest.streak.length} days`, text: `in a row with ${WITH[longest.category] ?? "people"}, ${range(longest.streak.start, longest.streak.end)}.`, viz: strip(longest.streak.start, longest.streak.end) },
      family
        ? { kicker: "weekend people", big: family.weekendShare > family.weekdayShare ? "Family" : "Weekdays", text: `Family showed up on ${pct(family.weekendShare)} of weekends and ${pct(family.weekdayShare)} of weekdays.`, viz: bars([{ label: "Weekdays", value: family.weekdayShare, display: pct(family.weekdayShare), color: CATEGORY_COLOR.family }, { label: "Weekends", value: family.weekendShare, display: pct(family.weekendShare), color: CATEGORY_COLOR.family, hi: true }], 1) }
        : { kicker: "", big: "", text: "", viz: "" },
      { kicker: "groups", big: String(ppl.groups), text: "different groups showed up this year: schools, teams, courts, family. One square each.", viz: squares(ppl.groups) },
    ].filter((i) => i.big),
    logged: `<p>Each day I log who I spent time with, and each person is tagged by where I know them from (a school, a team, the padel courts, family). Names stay private.</p><p>Until ${fmtDate(ppl.logAllSince)} I only logged the top five people of the day; after it, everyone. So this page never compares how many people, only whether a group showed up. A day can count for several groups.</p>`,
    card: {
      big: n0(ppl.newFaces.length), unit: "new faces in my days",
      joke: viaPadel
        ? `${viaPadel} of them I met across a padel net. Cheaper than networking events.`
        : "People I had never logged before this year.",
      small: `${n0(ppl.people)} people in my days · ${n0(newFaceDays.size)} days I met someone new`,
      grid: {
        values: Object.fromEntries([...newFaceDays].map(([d, padel]) => [d, padel ? 2 : 1])),
        dailyLog: false, level: (v) => (v >= 2 ? 4 : v > 0 ? 2 : 0), tip: () => "", shades: ramp(HUE.people),
      },
      legend: legend([
        { kind: "lit", label: "met someone new at padel", color: ramp(HUE.people)[4] },
        { kind: "lit", label: "met someone new elsewhere", color: ramp(HUE.people)[2] },
        { kind: "unlit", label: "no new faces" }, ...futureLegend,
      ]),
    },
    lit: ppl.loggedDays, hue: HUE.people,
  };

  // Gym ──
  const gymWd = argmax(g.wd), top = g.topExercises[0];
  const doubles = new Set(Object.keys(g.values).filter((d) => pad.values[d] != null));
  const gymLv = quantileLevels(g.values);
  const gym: Topic = {
    id: "gym", tab: "Gym",
    hero: { big: n0(g.workouts), unit: "workouts", line: `${n0(g.sets)} sets. About one workout every ${Math.round(elapsed / Math.max(g.days, 1))} days.` },
    grid: { values: g.values, dailyLog: false, level: gymLv, tip: (d, v) => `${fmtDate(d)} · ${v === null ? "not logged yet" : v ? `${v} sets` : "no workout"}`, icon: "gym", shades: ramp(HUE.gym) },
    legend: legend([{ kind: "scale", label: "fewer → more sets" }, { kind: "unlit", label: "no workout" }, ...futureLegend], { icon: "gym", shades: ramp(HUE.gym) }),
    caption: g.longestBreak ? `Longest break: ${g.longestBreak.length} days (${range(g.longestBreak.start, g.longestBreak.end)}).` : "",
    insights: [
      { kicker: `vs ${YEAR - 1}`, big: `${g.workouts} vs ${g.prevWorkouts}`, text: `${YEAR - 1} had ${g.prevWorkouts} workouts. Boring? Consistent.`, viz: bars([{ label: String(YEAR - 1), value: g.prevWorkouts, display: String(g.prevWorkouts) }, { label: String(YEAR), value: g.workouts, display: String(g.workouts), hi: true }]) },
      top ? { kicker: "most trained", big: top.name, text: `${top.n} sets. Not the flashiest pick, but the most sets.`, viz: bars(g.topExercises.map((e, i) => ({ label: e.name, value: e.n, display: String(e.n), hi: i === 0 }))) } : { kicker: "", big: "", text: "", viz: "" },
      g.records.length
        ? { kicker: "new records", big: `${g.records.length} lift${g.records.length === 1 ? "" : "s"}`, text: `went heavier than ${YEAR - 1}${g.heaviest ? `. Heaviest lift of the year: ${g.heaviest.name}, ${g.heaviest.kg} kg` : ""}.`, viz: bars(g.records.map((r) => ({ label: r.name, value: r.now, display: `${r.before} → ${r.now} kg`, hi: true }))) }
        : { kicker: "", big: "", text: "", viz: "" },
      { kicker: "gym day", big: `${WD_LONG[gymWd]}s`, text: `${g.wd[gymWd]} workouts landed on a ${WD_LONG[gymWd]}.`, viz: cols(g.wd, WD) },
      { kicker: "double days", big: String(g.doubleDays), text: "days with both a workout and padel. Lit below, on the same grid.", viz: gridSvg({ values: Object.fromEntries([...doubles].map((d) => [d, 1])), dailyLog: false, level: () => 4, tip: () => "", icon: "gym", shades: ramp(HUE.gym) }, lastLogged, { tips: false, labels: false, cls: "mini" }) },
    ].filter((i) => i.big),
    logged: `<p>Each workout is a list of planned sets that I tick off as I go. Only completed sets count. A square is a workout; darker means more sets.</p><p>${g.allKg ? "Every weighted set this year was in kg, so records compare like with like." : "Weights mix kg and lbs, so only kg sets are compared."} Bodyweight sets don't count toward records.</p>`,
    card: { big: n0(g.workouts), unit: "workouts", joke: `Last year: ${g.prevWorkouts}. Consistency is a personality.`, small: `${n0(g.sets)} sets · ${WD_LONG[gymWd]}s are gym day` },
    lit: g.days, hue: HUE.gym,
  };

  const topics = [milk, ebike, padel, people, gym];

  // Overview: how many topics lit each day ──
  const count: GridValues = {};
  for (const d of YEAR_DAYS) {
    if (d > lastLogged) continue;
    const n = topics.filter((t) => (t.grid.values[d] ?? 0) > 0).length;
    count[d] = n;
  }
  const allFive = Object.values(count).filter((n) => n === topics.length).length;
  const ranked = [...topics].sort((a, b) => b.lit - a.lit);
  const overview: Topic = {
    id: "overview", tab: "Overview",
    hero: { big: String(allFive), unit: `days everything lit up`, line: `Milk tea, a ride, padel, the gym and people, all on the same day. Each square below counts how many of the ${topics.length} lit up.` },
    grid: { values: count, dailyLog: false, level: (v) => (v <= 0 ? 0 : v <= 2 ? 1 : v === 3 ? 2 : v === 4 ? 3 : 4), tip: (d, v) => `${fmtDate(d)} · ${v === null ? "not logged yet" : `${v} of ${topics.length} lit`}` },
    legend: legend([{ kind: "scale", label: `1–2 · 3 · 4 · all ${topics.length}` }, { kind: "unlit", label: "none" }, ...futureLegend]),
    caption: `${upTo}. Same grid in every tab, lit differently.`,
    insights: ranked.map((t) => ({
      kicker: t.tab.toLowerCase(), big: `${t.lit} days`, text: `${pct(t.lit / elapsed)} of the year so far.`,
      viz: gridSvg(t.grid, lastLogged, { tips: false, labels: false, cls: "mini" }),
    })),
    logged: `<p>Everything here comes from my own tracker, logged by hand on my phone through the year. Each tab explains how its topic was logged.</p>`,
    card: { big: String(allFive), unit: "days everything lit up", joke: "One square per day. Here's how full each one got.", small: "" },
    lit: Object.values(count).filter((n) => (n ?? 0) > 0).length, hue: C.accent,
  };

  return { topics, overview };
}

// ── Shared CSS ──────────────────────────────────────────────────────────────

const FONTS = `<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600&family=Inter+Tight:wght@600;700&family=JetBrains+Mono:wght@400;500;600&display=swap" rel="stylesheet">`;

const BASE_CSS = `
*{box-sizing:border-box;margin:0;padding:0}
:root{--hue:${C.accent};--hue1:${LEVEL[1]}}
.legend svg{flex:none}
.ig .legend svg{width:22px;height:22px}
body{background:${C.bg};color:${C.text};font:16px/1.6 Inter,system-ui,sans-serif;-webkit-font-smoothing:antialiased}
h1,h2,h3,.big,.tab{font-family:"Inter Tight",Inter,sans-serif;letter-spacing:-.02em}
.mono,.kicker,.legend,.bv,.gl,.cl,.cv{font-family:"JetBrains Mono",ui-monospace,monospace}
.grid{width:100%;height:auto;display:block}
.grid .gl{font-size:10px;fill:${C.muted}}
.legend{display:flex;flex-wrap:wrap;gap:6px 16px;font-size:12px;color:${C.muted};margin-top:12px}
.legend span{display:inline-flex;align-items:center;gap:6px}
.legend i{display:inline-block;width:11px;height:11px;border-radius:3px}
.legend span i+i{margin-left:-4px}
.legend i.dash{border:1.2px dashed ${C.dashed}}
.legend i.fut{width:4px;height:4px;border-radius:50%;background:${C.future};margin:0 3px}
.viz{width:100%;height:auto;display:block}
.viz .cl{font-size:10px;fill:${C.muted};text-anchor:middle}
.viz .sl{font-size:17px;fill:${C.muted};font-family:"JetBrains Mono",monospace}
.viz .cv{font-size:11px;fill:${C.text};text-anchor:middle;font-weight:600}
.bars{display:grid;gap:8px}
.bar{display:grid;grid-template-columns:minmax(0,9.5em) 1fr auto;gap:10px;align-items:center;font-size:13px}
.bar .bl{color:${C.muted};overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.bar .bt{height:10px;background:${C.alt};border-radius:5px;overflow:hidden}
.bar .bt b{display:block;height:100%;background:var(--hue1);border-radius:5px}
.bar.hi .bt b{background:var(--hue)}
.bar.hi .bl{color:${C.text}}
.bar .bv{font-size:12px;color:${C.text};white-space:nowrap}
.squares{display:flex;flex-wrap:wrap;gap:4px}
.squares i{width:16px;height:16px;border-radius:4px;background:${C.unlit}}
.squares i.on{background:var(--hue)}
.cat{width:28px;height:28px;flex:none}
`;

// ── Report ──────────────────────────────────────────────────────────────────

/** The pills on /reports (keys from DATASET_LABELS in lib/reports.ts). */
const REPORT_DATASETS = ["gym", "padel", "milktea", "transpo", "interactions"];

export function reportHtml(w: Wrapped) {
  const { topics, overview } = buildTopics(w);
  const all = [overview, ...topics];
  const { tea, pad } = w;
  const pageTitle = `${YEAR} Wrapped`;
  const desc = `${YEAR} Wrapped from my own tracker: milk tea, e-bike rides, padel, the people in my days and the gym, each on the same 365-day grid. Data through ${fmtDate(w.lastLogged)}.`;

  const panel = (t: Topic, i: number) => `
<section id="${t.id}" class="panel" style="${hueVars(t.hue)}" role="tabpanel" aria-labelledby="tab-${t.id}"${i ? " hidden" : ""}>
  <div class="hero"><div><p class="big">${esc(t.hero.big)}</p><p class="unit">${esc(t.hero.unit)}</p></div><p class="line">${esc(t.hero.line)}</p></div>
  <div class="card gridcard">${cat("cat perch")}${gridSvg(t.grid, w.lastLogged)}${t.legend}<p class="cap">${esc(t.caption)}</p></div>
  <div class="insights">${t.insights
    .map((s, k) => `<article class="card ins"><p class="kicker">${String(k + 1).padStart(2, "0")} · ${esc(s.kicker)}</p><p class="big">${esc(s.big)}</p><p class="txt">${esc(s.text)}</p>${s.viz}</article>`)
    .join("")}</div>
  <details class="logged"><summary>How this was logged</summary>${t.logged}</details>
</section>`;

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(pageTitle)} · Nigel Rimando</title>
<meta name="description" content="${esc(desc)}">
<meta name="report:datasets" content="${REPORT_DATASETS.join(", ")}">
${FONTS}
<style>${BASE_CSS}
.wrap{max-width:960px;margin:0 auto;padding:48px 16px 72px}
header .kicker{font-size:13px;color:${C.muted};display:flex;align-items:center;gap:8px}
header h1{font-size:clamp(34px,6.5vw,60px);line-height:1.02;font-weight:700;margin:14px 0 14px}
header h1 em{font-style:normal;color:${C.accent}}
header p.sub{color:${C.muted};max-width:620px}
.tabs{position:sticky;top:0;z-index:5;background:${C.bg};display:flex;gap:4px;overflow-x:auto;margin:32px -16px 24px;padding:10px 16px;border-bottom:1px solid ${C.border};scrollbar-width:none}
.tab{flex:none;border:1px solid transparent;background:none;font-size:15px;font-weight:600;color:${C.muted};padding:9px 14px;border-radius:14px;cursor:pointer;transition:background .2s,color .2s}
.tab:hover{color:${C.text}}
.tab[aria-selected=true]{background:${C.surface};border-color:${C.border};color:${C.text}}
.panel{animation:fade .2s ease;scroll-margin-top:76px}
@keyframes fade{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}
.hero{display:grid;grid-template-columns:auto 1fr;gap:8px 28px;align-items:end;margin:8px 0 20px}
.hero .big{font-size:clamp(52px,10vw,88px);font-weight:700;line-height:.95;font-family:"JetBrains Mono",monospace;letter-spacing:-.04em}
.hero .unit{color:${C.muted};font-size:15px;margin-top:6px}
.hero .line{max-width:420px;padding-bottom:4px}
.card{background:${C.surface};border:1px solid ${C.border};border-radius:20px;padding:22px;box-shadow:0 1px 2px rgba(23,26,31,.04)}
.gridcard{position:relative;padding-top:30px}
.gridcard .perch{position:absolute;right:22px;top:2px}
.cap{font-size:13px;color:${C.muted};margin-top:8px}
.insights{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:16px;margin-top:16px}
.ins{display:flex;flex-direction:column;gap:6px}
.ins .kicker{font-size:12px;color:${C.muted}}
.ins .big{font-size:32px;font-weight:700;line-height:1.1}
.ins .txt{color:${C.muted};font-size:14px;margin-bottom:12px}
.ins>:last-child{margin-top:auto}
.grid.mini .gl{display:none}
.logged{margin-top:16px;border-top:1px solid ${C.border};padding-top:14px;font-size:14px;color:${C.muted}}
.logged summary{cursor:pointer;color:${C.accent};font-weight:500}
.logged p{margin-top:8px;max-width:680px}
.built{margin-top:64px;padding-top:32px;border-top:1px solid ${C.border}}
.built h2{font-size:28px;margin-bottom:12px}
.built p,.built li{color:${C.muted};max-width:680px;margin-bottom:10px}
.built ol{padding-left:20px}
footer{margin-top:48px;display:flex;align-items:center;gap:10px;font-size:13px;color:${C.muted}}
@media (max-width:640px){.insights{grid-template-columns:1fr}.hero{grid-template-columns:1fr}.card{padding:16px}.gridcard{padding-top:28px}}
</style>
</head>
<body>
${SPRITE}
<div class="wrap">
<header>
  <p class="kicker">${cat()}${YEAR} wrapped · data through ${fmtDate(w.lastLogged)}</p>
  <h1>${n0(tea.cups)} cups of milk tea, ${n0(pad.sets)} sets of padel. <em>My ${YEAR}, one square a day.</em></h1>
  <p class="sub">Every topic below uses the same calendar: 365 squares, one per day, lit by something different. Pick a tab.</p>
</header>
<nav class="tabs" role="tablist">${all.map((t, i) => `<button class="tab" role="tab" id="tab-${t.id}" aria-controls="${t.id}" aria-selected="${i === 0}">${esc(t.tab)}</button>`).join("")}</nav>
${all.map(panel).join("")}
<section class="built">
  <h2>How I built it</h2>
  <p>I track my days in a small app I built for myself (Next.js on Vercel, a Turso SQLite database). Most of it is logged on my phone in under a minute a day: milk tea and habits at night, rides and padel sets as they happen, workouts ticked off set by set.</p>
  <ol>
    <li>A script reads the database (read-only) and computes every number on this page. Nothing is typed in by hand.</li>
    <li>It writes this page as one static HTML file, plus the Instagram cards from the same grid and charts.</li>
    <li>Before saving, a privacy check fails the run if any person's name or private place shows up in the output. Only counts and groups make it here.</li>
  </ol>
  <p>The calendar idea: if every topic sits on the same 365 squares, you can see the year's shape at a glance, and the contrast between them (milk tea almost full, gym about a third) says more than any total.</p>
</section>
<footer>${cat()}<span>Built by Nigel Rimando · the cat approves of the milk tea grid.</span></footer>
</div>
<script>
(function(){
  var tabs=[].slice.call(document.querySelectorAll('.tab'));
  function show(id,push){
    tabs.forEach(function(t){var on=t.getAttribute('aria-controls')===id;t.setAttribute('aria-selected',on);document.getElementById(t.getAttribute('aria-controls')).hidden=!on;});
    if(push&&history.replaceState)history.replaceState(null,'','#'+id);
  }
  tabs.forEach(function(t){t.addEventListener('click',function(){show(t.getAttribute('aria-controls'),true);});});
  var h=location.hash.slice(1);if(h&&document.getElementById(h))show(h,false);
})();
</script>
</body>
</html>
`;
}

// ── Instagram: post cards 1080×1350 (4:5 carousel), stories 1080×1920 (9:16) ──
// Posts: cover, one card per topic, end. Stories: cover, one frame per insight, end.

/** Story overrides. Top ~250px and bottom ~260px stay clear: Instagram covers them with the profile bar and reply box. */
const STORY_CSS = `
.ig{height:1920px;padding:250px 88px 260px}
.ig .joke{font-size:42px;margin-top:36px}
.ig .foot{font-size:27px}
.ig .cat{width:64px;height:64px}
.ig .cat.big{width:140px;height:140px}
.ig h1{font-size:140px;margin-top:48px}
.cover h1{font-size:108px}
.cover .minis{grid-template-columns:repeat(2,1fr);gap:28px 40px;margin:52px 0 auto}
.cover .minis p{font-size:24px}
.end .url{font-size:52px}
.steps{display:flex;gap:8px;margin-top:40px}
.steps i{flex:1;height:8px;border-radius:4px;background:${C.unlit}}
.steps i.on{background:var(--hue)}
.ins .ik{font-family:"JetBrains Mono",monospace;font-size:34px;font-weight:600;color:var(--hue);margin-top:72px;text-transform:lowercase}
.ins .ib{font-family:"Inter Tight",sans-serif;font-weight:700;line-height:.95;letter-spacing:-.04em;margin-top:24px;color:${C.text}}
.ins .iv{margin:auto 0}
.ins .bars{gap:24px}
.ins .bar{font-size:30px;gap:20px;grid-template-columns:minmax(0,8.5em) 1fr auto}
.ins .bar .bt{height:24px;border-radius:12px}
.ins .bar .bt b{border-radius:12px}
.ins .bar .bv{font-size:28px}
.ins .squares{gap:12px}
.ins .squares i{width:44px;height:44px;border-radius:10px}`;

/** The big line shrinks as it gets longer, so a word fits as well as a number. */
const bigSize = (t: string) => (t.length <= 4 ? 260 : t.length <= 7 ? 200 : t.length <= 11 ? 140 : 104);

export function cardsHtml(w: Wrapped, format: "post" | "story" = "post") {
  const story = format === "story";
  const { topics, overview } = buildTopics(w);
  const card = (i: number, t: Topic) => `
<section class="ig" style="${hueVars(t.hue)}" id="card-${String(i).padStart(2, "0")}-${t.id}">
  <p class="kick">${esc(t.tab)} · ${YEAR}</p>
  <div class="num"><p class="big">${esc(t.card.big)}</p><p class="unit">${esc(t.card.unit)}</p></div>
  <p class="joke">${esc(t.card.joke)}</p>
  <div class="g">${gridSvg(t.card.grid ?? t.grid, w.lastLogged, { tips: false })}${t.card.legend ?? t.legend}</div>
  <div class="foot"><span>${esc(t.card.small)}</span>${cat()}</div>
</section>`;

  const cover = `
<section class="ig cover" id="card-00-cover">
  <div class="top"><p class="kick">${YEAR} wrapped</p><span class="cue">${story ? "tap" : "swipe"} →</span></div>
  <h1>My ${YEAR},<br>one square<br>a day.</h1>
  <p class="joke">${esc(`${topics.length} things I tracked, ${YEAR_DAYS.length} squares each. ${story ? "Tap through for the best bits." : "Swipe to see which ones filled up."}`)}</p>
  <div class="minis">${[...topics].sort((a, b) => b.lit - a.lit).map((t) => `<div><p>${esc(t.tab)}</p>${gridSvg(t.grid, w.lastLogged, { tips: false, labels: false })}</div>`).join("")}<div><p>All ${topics.length} at once</p>${gridSvg(overview.grid, w.lastLogged, { tips: false, labels: false })}</div></div>
  <div class="foot"><span>${esc(overview.hero.big)} days everything lit up</span>${cat()}</div>
</section>`;

  // Stories: one frame per insight, numbered across the whole set so the files sort in order.
  const frames = topics.flatMap((t) => t.insights.map((ins, k) => ({ t, ins, k })));
  const frame = (n: number, { t, ins, k }: (typeof frames)[number]) => `
<section class="ig ins" style="${hueVars(t.hue)}" id="card-${String(n).padStart(2, "0")}-${t.id}-${k + 1}">
  <p class="kick">${esc(t.tab)} · ${k + 1} of ${t.insights.length}</p>
  <div class="steps">${t.insights.map((_, j) => `<i${j <= k ? ' class="on"' : ""}></i>`).join("")}</div>
  <p class="ik">${esc(ins.kicker)}</p>
  <p class="ib" style="font-size:${bigSize(ins.big)}px">${esc(ins.big)}</p>
  <p class="joke">${esc(ins.text)}</p>
  <div class="iv">${ins.viz}</div>
  <div class="foot"><span>${esc(t.tab.toLowerCase())} · ${YEAR}</span>${cat()}</div>
</section>`;
  const middle = story ? frames.map((f, i) => frame(i + 1, f)).join("") : topics.map((t, i) => card(i + 1, t)).join("");
  const endN = story ? frames.length + 1 : topics.length + 1;

  const end = `
<section class="ig end" id="card-${String(endN).padStart(2, "0")}-end">
  <p class="kick">the full thing</p>
  <h1>Every square,<br>with the details.</h1>
  <p class="joke">Five tabs, five insights each. All computed from my own tracker.</p>
  <p class="url">nigelrimando.com/reports</p>
  <div class="foot"><span>Logged by hand, every day of ${YEAR}.</span>${cat("cat big")}</div>
</section>`;

  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${YEAR} Wrapped ${story ? "stories" : "cards"}</title>${FONTS}
<style>${BASE_CSS}
body{padding:40px;display:grid;gap:40px;justify-content:center;background:#ddd}
.ig{width:1080px;height:1350px;background:${C.bg};padding:84px 88px 72px;display:flex;flex-direction:column;position:relative;overflow:hidden}
.ig .kick{font-family:"JetBrains Mono",monospace;font-size:26px;color:${C.muted};text-transform:lowercase}
.ig .num{margin-top:40px}
.ig .big{font-family:"JetBrains Mono",monospace;font-weight:600;font-size:200px;line-height:.9;letter-spacing:-.05em;color:${C.text}}
.ig .unit{font-family:"Inter Tight",sans-serif;font-weight:700;font-size:54px;letter-spacing:-.02em;margin-top:18px;line-height:1.05}
.ig .joke{font-size:34px;line-height:1.35;color:${C.muted};margin-top:28px;max-width:860px}
.ig .g{margin:auto 0}
.ig .g .gl{font-size:11px}
.ig .legend{font-size:20px;gap:10px 26px;margin-top:20px}
.ig .legend i{width:18px;height:18px;border-radius:4px}
.ig .legend i.fut{width:6px;height:6px}
.ig .foot{display:flex;justify-content:space-between;align-items:center;font-family:"JetBrains Mono",monospace;font-size:24px;color:${C.muted}}
.ig .cat{width:56px;height:56px}
.ig .cat.big{width:120px;height:120px}
.ig h1{font-size:118px;line-height:.98;font-weight:700;margin-top:36px;letter-spacing:-.035em}
.cover .minis{margin:auto 0;display:grid;grid-template-columns:repeat(3,1fr);gap:26px 30px}
.cover .minis p{font-family:"JetBrains Mono",monospace;font-size:20px;color:${C.muted};margin-bottom:8px}
.end .url{margin-top:auto;font-family:"JetBrains Mono",monospace;font-size:44px;color:${C.accent}}
.ig .top{display:flex;justify-content:space-between;align-items:center}
.ig .cue{font-family:"JetBrains Mono",monospace;font-size:30px;font-weight:600;color:${C.bg};background:${C.accent};padding:12px 28px;border-radius:999px}
${story ? STORY_CSS : ""}
</style></head>
<body>
${SPRITE}
${cover}
${middle}
${end}
</body></html>
`;
}
