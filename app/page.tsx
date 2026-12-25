import Image from "next/image";
import Nav from "@/components/Nav";
import ProjectCard from "@/components/ProjectCard";
import { db } from "@/lib/db";
import { sets, padelSets, transports, habitEntries } from "@/lib/schema";
import { count, desc, eq, sql } from "drizzle-orm";

export const revalidate = 3600;
import { Dumbbell, Users } from "lucide-react";
import { getContentStream } from "@/lib/content-stream";
import type { ContentItem } from "@/lib/content-stream";
import StreamScroller from "@/components/StreamScroller";
import { PeopleDotsLegend, PeopleDotsStrip, type DotDay } from "@/components/PeopleDots";
import type { LabelCategory } from "@/lib/people";

// ── Components ────────────────────────────────────────────────────────────────

function SectionLabel({ children }: { children: React.ReactNode }) {
  return (
    <span className="text-xs font-semibold uppercase tracking-widest text-muted font-mono block mb-3">
      {children}
    </span>
  );
}

function Divider() {
  return <div className="border-t border-border" />;
}

function MediumCard({
  title,
  url,
  date,
  excerpt,
  thumbnailUrl,
  readingTime,
}: Extract<ContentItem, { type: "medium" }>) {
  const formatted = new Date(date).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
  return (
    <div className="w-72 shrink-0 rounded-[20px] bg-surface border border-border overflow-hidden flex flex-col">
      {thumbnailUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={thumbnailUrl}
          alt=""
          className="w-full h-44 object-cover shrink-0"
          loading="lazy"
        />
      )}
      <div className="p-6 flex flex-col gap-3 flex-1">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-mono text-muted uppercase tracking-widest shrink-0">
            Medium
          </span>
          <span className="text-[10px] font-mono text-muted text-right">
            {readingTime} min read · {formatted}
          </span>
        </div>
        <p className="text-base font-bold font-heading text-text leading-tight">
          {title}
        </p>
        <p className="text-sm text-muted leading-relaxed flex-1">{excerpt}</p>
        <div>
          <a
            href={url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-block px-4 py-2 rounded-[14px] bg-accent hover:bg-accent-hover text-white text-sm font-medium transition-colors duration-[180ms]"
          >
            Read on Medium →
          </a>
        </div>
      </div>
    </div>
  );
}

function ThoughtCard({
  text,
  date,
  imageUrl,
}: Extract<ContentItem, { type: "thought" }>) {
  const formatted = new Date(date).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
  return (
    <div className="rounded-[20px] bg-surface border border-border p-7 flex flex-col gap-3">
      <span className="text-xs font-mono text-muted">{formatted}</span>
      <p className="text-sm text-text leading-relaxed">{text}</p>
      {imageUrl && (
        <div className="relative w-full aspect-[4/3] rounded-[14px] overflow-hidden mt-1">
          <Image src={imageUrl} alt="" fill className="object-cover" />
        </div>
      )}
    </div>
  );
}

function daysSince(dateStr: string | null): string {
  if (!dateStr) return "—";
  const today = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Manila",
  }).format(new Date());
  const [ty, tm, td] = today.split("-").map(Number);
  const [ry, rm, rd] = dateStr.split("-").map(Number);
  const todayMs = new Date(ty, tm - 1, td).getTime();
  const recordMs = new Date(ry, rm - 1, rd).getTime();
  const diff = Math.round((todayMs - recordMs) / 86400000);
  return diff === 0 ? "today" : `${diff}d`;
}

// ── Page ─────────────────────────────────────────────────────────────────────

export default async function Home() {
  const todayPH = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date());
  const [py, pm, pd] = todayPH.split("-").map(Number);
  const d90 = new Date(py, pm - 1, pd - 90);
  const since90 = `${d90.getFullYear()}-${String(d90.getMonth() + 1).padStart(2, "0")}-${String(d90.getDate()).padStart(2, "0")}`;
  const dotDates = Array.from({ length: 21 }, (_, i) => {
    const d = new Date(py, pm - 1, pd - (20 - i));
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  });

  const [stream, [gymStats], [padelStats], [ebikeStats], milkTeaEntries, dotRows, [topGroup]] =
    await Promise.all([
      getContentStream(),
      db
        .select({
          totalSets: count(),
          latestDate: sql<
            string | null
          >`MAX(CASE WHEN ${sets.actual} IS NOT NULL THEN ${sets.date} END)`,
        })
        .from(sets),
      db
        .select({
          totalSets: count(),
          latestDate: sql<string | null>`MAX(${padelSets.date})`,
          totalWins: sql<number>`SUM(CASE WHEN ${padelSets.gamesWon} > ${padelSets.gamesLost} THEN 1 ELSE 0 END)`,
        })
        .from(padelSets),
      db
        .select({
          totalTrips: count(),
          latestDate: sql<string | null>`MAX(${transports.date})`,
        })
        .from(transports)
        .where(eq(transports.mode, "ebike")),
      db
        .select({ date: habitEntries.date, count: habitEntries.numericValue })
        .from(habitEntries)
        .where(eq(habitEntries.habitId, 14))
        .orderBy(desc(habitEntries.date))
        .limit(21),
      // Groups only on public pages: never select person names.
      db.all<{ date: string; cats: string | null }>(sql`
        SELECT i.entry_date AS date, GROUP_CONCAT(DISTINCT il.category) AS cats
        FROM interactions i
        LEFT JOIN interaction_labels il ON il.interaction_id = i.id
        WHERE i.entry_date >= ${dotDates[0]} AND i.entry_date <= ${todayPH}
        GROUP BY i.id`),
      db.all<{ name: string }>(sql`
        SELECT r.name, COUNT(DISTINCT il.interaction_id) AS n
        FROM interaction_labels il
        JOIN label_ancestors a ON a.label_id = il.label_id
        JOIN relationship_labels r ON r.id = a.ancestor_id AND r.parent_id IS NULL
        WHERE il.entry_date >= ${since90}
        GROUP BY r.id ORDER BY n DESC LIMIT 1`),
    ]);

  // A person in several groups gets one dot, coloured by the closest tie.
  const DOT_PRIORITY: LabelCategory[] = ["partner", "family", "school", "work", "community", "hobby", "other"];
  const dotsByDate = new Map<string, (LabelCategory | null)[]>(dotDates.map((d) => [d, []]));
  for (const r of dotRows) {
    const cats = (r.cats?.split(",") ?? []) as LabelCategory[];
    dotsByDate.get(r.date)?.push(DOT_PRIORITY.find((c) => cats.includes(c)) ?? null);
  }
  const dotDays: DotDay[] = dotDates.map((date) => ({ date, categories: dotsByDate.get(date)! }));
  const loggedDotDays = dotDays.filter((d) => d.categories.length);
  const peoplePerDay = loggedDotDays.length
    ? loggedDotDays.reduce((s, d) => s + d.categories.length, 0) / loggedDotDays.length
    : null;

  const milkTeaMap = new Map(
    milkTeaEntries.map((e) => [e.date, Math.round(e.count ?? 0)]),
  );
  const milkTeaDays = Array.from({ length: 21 }, (_, i) => {
    const d = new Date(py, pm - 1, pd - (20 - i));
    const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    return { date: dateStr, count: milkTeaMap.get(dateStr) ?? 0 };
  });
  const milkTeaCups = milkTeaDays.reduce((s, d) => s + d.count, 0);
  const milkTeaFreeDays = milkTeaDays.filter((d) => d.count === 0).length;

  return (
    <>
      <Nav />

      <main className="max-w-[1200px] mx-auto px-6">
        {/* ── Hero ──────────────────────────────────────────────────────── */}
        <section
          id="hero"
          className="min-h-screen flex flex-col justify-center pt-24 pb-20"
        >
          <div className="flex flex-col-reverse lg:flex-row lg:items-center lg:gap-16">
            {/* Text */}
            <div className="flex-1">
              <p className="text-sm font-mono text-muted mb-5 tracking-wide">
                nigel rimando
              </p>
              <h1 className="text-5xl sm:text-6xl lg:text-7xl font-bold font-heading tracking-tight leading-[1.05] text-text mb-6">
                Data, Stats, Fitness,
                <br className="hidden sm:block" />
                Padel, and Milk Tea
              </h1>
              <p className="text-lg text-muted leading-relaxed max-w-[600px] mb-10">
                This is my corner of the internet where I share what I build,
                things I learn, and random data insights that I&apos;ve been
                journaling over the years. Let&apos;s talk about how I can help
                you build something with data.
              </p>
              <div className="flex flex-wrap gap-3 mb-12">
                <a
                  href="#data"
                  className="px-5 py-2.5 rounded-[14px] bg-accent hover:bg-accent-hover text-white font-semibold text-sm transition-colors duration-[180ms]"
                >
                  Explore my data journal
                </a>
              </div>
              <div className="flex flex-wrap items-center gap-5">
                <a
                  href="mailto:nfrimando@gmail.com"
                  className="text-sm font-mono text-text hover:text-accent transition-colors duration-[180ms]"
                >
                  nfrimando@gmail.com
                </a>
                <span className="text-border">·</span>
                <a
                  href="https://www.linkedin.com/in/nigel-rimando/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-muted hover:text-text transition-colors duration-[180ms] font-medium"
                >
                  LinkedIn
                </a>
              </div>
            </div>

            {/* Photo */}
            <div className="shrink-0 mb-10 lg:mb-0">
              <div className="relative w-56 h-56 sm:w-64 sm:h-64 lg:w-72 lg:h-72 rounded-[20px] overflow-hidden border border-border shadow-sm">
                <Image
                  src="/assets/gabe.jpeg"
                  alt="Nigel Rimando"
                  fill
                  sizes="(max-width: 640px) 224px, (max-width: 1024px) 256px, 288px"
                  className="object-cover"
                  priority
                />
              </div>
            </div>
          </div>
        </section>

        <Divider />

        {/* ── Data Journal ──────────────────────────────────────────────── */}
        <section id="data" className="py-24">
          <div className="mb-10">
            <SectionLabel>Personal data journal</SectionLabel>
            <h2 className="text-3xl font-bold font-heading text-text mb-2">
              What the numbers say
            </h2>
            <p className="text-muted text-sm">
              I track what I do — sports, training, habits. Live data, updated
              as I go.
            </p>
          </div>

          <div className="flex flex-col sm:flex-row flex-wrap gap-5">
            {/* Exercise Log card */}
            <div className="rounded-[20px] bg-surface border border-border p-7 flex-1 max-w-sm">
              <p className="text-xs font-mono text-muted uppercase tracking-widest mb-4">
                Exercise Log
              </p>
              <div className="flex items-center gap-2 mb-1">
                <Dumbbell size={18} className="text-accent shrink-0" />
                <p className="text-lg font-bold font-heading text-text">
                  Gym sets
                </p>
              </div>
              <p className="text-sm text-muted mb-6">
                Strength training, logged set by set.
              </p>
              <div className="flex gap-8 mb-7">
                <div>
                  <p className="text-2xl font-bold font-heading text-text leading-none">
                    {gymStats?.totalSets.toLocaleString() ?? "—"}
                  </p>
                  <p className="text-xs text-muted mt-1">sets recorded</p>
                </div>
                <div>
                  <p className="text-2xl font-bold font-heading text-text leading-none">
                    {daysSince(gymStats?.latestDate ?? null)}
                  </p>
                  <p className="text-xs text-muted mt-1">since last gym</p>
                </div>
              </div>
              <a
                href="/journal/sets"
                className="inline-block px-4 py-2 rounded-[14px] bg-accent hover:bg-accent-hover text-white text-sm font-medium transition-colors duration-[180ms]"
              >
                View log →
              </a>
            </div>

            {/* Padel card */}
            <div className="rounded-[20px] bg-surface border border-border p-7 flex-1 max-w-sm">
              <p className="text-xs font-mono text-muted uppercase tracking-widest mb-4">
                Padel
              </p>
              <div className="flex items-center gap-2 mb-1">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  className="text-accent shrink-0"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  {/* Padel racket head (rounded rectangle) */}
                  <rect x="5" y="2" width="14" height="14" rx="4" ry="4" />
                  {/* Holes in the face */}
                  <circle
                    cx="9"
                    cy="7"
                    r="1"
                    fill="currentColor"
                    stroke="none"
                  />
                  <circle
                    cx="12"
                    cy="7"
                    r="1"
                    fill="currentColor"
                    stroke="none"
                  />
                  <circle
                    cx="15"
                    cy="7"
                    r="1"
                    fill="currentColor"
                    stroke="none"
                  />
                  <circle
                    cx="9"
                    cy="10"
                    r="1"
                    fill="currentColor"
                    stroke="none"
                  />
                  <circle
                    cx="12"
                    cy="10"
                    r="1"
                    fill="currentColor"
                    stroke="none"
                  />
                  <circle
                    cx="15"
                    cy="10"
                    r="1"
                    fill="currentColor"
                    stroke="none"
                  />
                  {/* Handle */}
                  <line x1="12" y1="16" x2="12" y2="22" strokeWidth="2.5" />
                </svg>
                <p className="text-lg font-bold font-heading text-text">
                  Match tracker
                </p>
              </div>
              <p className="text-sm text-muted mb-6">
                Every match, every set, tracked and analyzed.
              </p>
              <div className="flex gap-8 mb-7">
                <div>
                  <p className="text-2xl font-bold font-heading text-text leading-none">
                    {padelStats?.totalSets > 0
                      ? `${Math.round((Number(padelStats.totalWins) / padelStats.totalSets) * 100)}%`
                      : "—"}
                  </p>
                  <p className="text-xs text-muted mt-1">win rate</p>
                </div>
                <div>
                  <p className="text-2xl font-bold font-heading text-text leading-none">
                    {daysSince(padelStats?.latestDate ?? null)}
                  </p>
                  <p className="text-xs text-muted mt-1">since last match</p>
                </div>
              </div>
              <a
                href="/journal/padel"
                className="inline-block px-4 py-2 rounded-[14px] bg-accent hover:bg-accent-hover text-white text-sm font-medium transition-colors duration-[180ms]"
              >
                View log →
              </a>
            </div>

            {/* Ebike card */}
            <div className="rounded-[20px] bg-surface border border-border p-7 flex-1 max-w-sm">
              <p className="text-xs font-mono text-muted uppercase tracking-widest mb-4">
                Ebike Trips
              </p>
              <div className="flex items-center gap-2 mb-1">
                <svg
                  width="18"
                  height="18"
                  viewBox="0 0 24 24"
                  fill="none"
                  className="text-accent shrink-0"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <circle cx="5.5" cy="17.5" r="3.5" />
                  <circle cx="18.5" cy="17.5" r="3.5" />
                  <path d="M15 6h-4l-2 5.5" />
                  <path d="M5.5 17.5L9 11l3 6.5" />
                  <path d="M15 6l3.5 11.5" />
                  <path d="M12 6h4" />
                </svg>
                <p className="text-lg font-bold font-heading text-text">
                  Ride tracker
                </p>
              </div>
              <p className="text-sm text-muted mb-6">
                Daily commutes and rides, logged by trip.
              </p>
              <div className="flex gap-8 mb-7">
                <div>
                  <p className="text-2xl font-bold font-heading text-text leading-none">
                    {ebikeStats?.totalTrips.toLocaleString() ?? "—"}
                  </p>
                  <p className="text-xs text-muted mt-1">trips recorded</p>
                </div>
                <div>
                  <p className="text-2xl font-bold font-heading text-text leading-none">
                    {daysSince(ebikeStats?.latestDate ?? null)}
                  </p>
                  <p className="text-xs text-muted mt-1">since last ride</p>
                </div>
              </div>
              <a
                href="/journal/ebike"
                className="inline-block px-4 py-2 rounded-[14px] bg-accent hover:bg-accent-hover text-white text-sm font-medium transition-colors duration-[180ms]"
              >
                View log →
              </a>
            </div>
          </div>

          {/* Daily strips: interactions + milk tea side by side on desktop */}
          <div className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Interactions: one dot per person per day */}
          <div className="rounded-[20px] bg-surface border border-border px-6 py-5 flex flex-col min-w-0">
            <div className="flex items-start justify-between gap-4 mb-5">
              <div className="min-w-0">
                <p className="text-xs font-mono text-muted uppercase tracking-widest flex items-center gap-2">
                  <Users size={14} className="text-accent shrink-0" />
                  People in my days · last 21 days
                </p>
                <p className="text-sm text-muted mt-1.5">
                  One dot per person, coloured by where I know them from.
                </p>
              </div>
              <a
                href="/journal/interactions"
                className="shrink-0 inline-block px-4 py-2 rounded-[14px] bg-accent hover:bg-accent-hover text-white text-sm font-medium transition-colors duration-[180ms]"
              >
                View people →
              </a>
            </div>
            <div className="mt-auto">
              <PeopleDotsStrip days={dotDays} id="people-scroll" />
            </div>
            <div className="mt-3">
              <PeopleDotsLegend days={dotDays} />
            </div>
            <div className="flex flex-col mt-5">
              <div className="flex gap-8">
                <div>
                  <p className="text-2xl font-bold font-heading text-text leading-none">
                    {peoplePerDay != null ? peoplePerDay.toFixed(1) : "—"}
                  </p>
                  <p className="text-xs text-muted mt-1">people a day</p>
                </div>
                <div>
                  <p className="text-2xl font-bold font-heading text-text leading-none">
                    {topGroup?.name ?? "—"}
                  </p>
                  <p className="text-xs text-muted mt-1">top group, 90 days</p>
                </div>
              </div>
            </div>
          </div>

          {/* Milk Tea habit strip */}
          <div className="rounded-[20px] bg-surface border border-border px-6 py-5 flex flex-col min-w-0">
            <div className="flex items-start justify-between gap-4 mb-5">
              <div className="min-w-0">
                <p className="text-xs font-mono text-muted uppercase tracking-widest">
                  🧋 Milk Tea · last 21 days
                </p>
                <p className="text-sm text-muted mt-1.5">
                  Cups a day. Always 0% sugar, less ice.
                </p>
              </div>
              <a
                href="/journal/habits"
                className="shrink-0 inline-block px-4 py-2 rounded-[14px] bg-accent hover:bg-accent-hover text-white text-sm font-medium transition-colors duration-[180ms]"
              >
                View habits →
              </a>
            </div>
            <div id="milktea-scroll" className="overflow-x-auto scrollbar-none mt-auto">
              <div className="flex justify-between gap-1 min-w-max">
                {milkTeaDays.map(({ date, count }) => {
                  const day = date.slice(8);
                  const intensity =
                    count === 0 ? 0 : Math.min(0.35 + (count - 1) * 0.25, 1);
                  const bgColor =
                    count === 0
                      ? "#EFE8DF"
                      : `rgba(139, 108, 97, ${intensity})`;
                  const showNumber = count >= 1;
                  const lightText = intensity < 0.65;
                  return (
                    <div
                      key={date}
                      className="flex flex-col items-center gap-1.5 w-5"
                    >
                      <div
                        className="w-5 h-5 rounded-full flex items-center justify-center"
                        style={{ backgroundColor: bgColor }}
                      >
                        {showNumber && (
                          <span
                            className="text-[9px] font-bold font-mono leading-none"
                            style={{ color: lightText ? "#8B6C61" : "white" }}
                          >
                            {count}
                          </span>
                        )}
                      </div>
                      <span className="text-[10px] text-muted font-mono">
                        {day}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
            <script dangerouslySetInnerHTML={{ __html: `document.getElementById('milktea-scroll').scrollLeft=99999` }} />
            <div className="flex flex-wrap gap-x-3 gap-y-1 mt-3">
              {[
                { label: "None", color: "#EFE8DF" },
                { label: "1 cup", color: "rgba(139, 108, 97, 0.35)" },
                { label: "2+ cups", color: "rgba(139, 108, 97, 0.6)" },
              ].map((l) => (
                <span key={l.label} className="inline-flex items-center gap-1.5 text-[11px] text-muted">
                  <span className="w-2 h-2 rounded-full" style={{ backgroundColor: l.color }} />
                  {l.label}
                </span>
              ))}
            </div>
            <div className="flex gap-8 mt-5">
              <div>
                <p className="text-2xl font-bold font-heading text-text leading-none">{milkTeaCups}</p>
                <p className="text-xs text-muted mt-1">cups, 21 days</p>
              </div>
              <div>
                <p className="text-2xl font-bold font-heading text-text leading-none">{milkTeaFreeDays}</p>
                <p className="text-xs text-muted mt-1">milk-tea-free days</p>
              </div>
            </div>
          </div>
          </div>
        </section>

        <Divider />

        {/* ── Live Projects ─────────────────────────────────────────────── */}
        <section id="projects" className="py-24">
          <div className="mb-10">
            <SectionLabel>Live projects</SectionLabel>
            <h2 className="text-3xl font-bold font-heading text-text mb-2">
              Things I&apos;ve shipped
            </h2>
            <p className="text-muted text-sm">
              Applying "Data First" thinking to build useful tools and products.
            </p>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <ProjectCard
              name="Padel League PH"
              tagline="I was one of the earliest adopters of padel in the PH and we needed more people to play with. One match after another and now we run the league."
              url="https://www.padelph.org"
              images={[
                "/assets/projects/padelph-1.webp",
                "/assets/projects/padelph-2.webp",
                "/assets/projects/padelph-3.webp",
                "/assets/projects/padelph-4.webp",
              ]}
            />
            <ProjectCard
              name="PadelSense"
              tagline="We kept arguing who made more mistakes. Now we know. Log points, analyze key stats, and rewatch highlights. Request an analysis here!"
              url="https://www.padelsense.app"
              images={[
                "/assets/projects/padelsense-1.webp",
                "/assets/projects/padelsense-2.webp",
                "/assets/projects/padelsense-3.webp",
                "/assets/projects/padelsense-4.webp",
              ]}
            />
          </div>
        </section>

        <Divider />

        {/* ── Stream ────────────────────────────────────────────────────── */}
        <section id="stream" className="py-24">
          <div className="mb-10">
            <SectionLabel>Thinking out loud</SectionLabel>
            <h2 className="text-3xl font-bold font-heading text-text mb-2">
              What&apos;s on my mind
            </h2>
            <p className="text-muted text-sm">
              Things I find worth sharing. Share your thoughts and let&apos;s
              talk!
            </p>
          </div>
          <StreamScroller>
            {stream.map((item) => {
              if (item.type === "medium")
                return <MediumCard key={item.url} {...item} />;
              if (item.type === "thought")
                return <ThoughtCard key={item.id} {...item} />;
            })}
          </StreamScroller>
        </section>

        <Divider />

        {/* ── Personal Note ─────────────────────────────────────────────── */}
        <section className="py-24 pb-32">
          <SectionLabel>A bit about me</SectionLabel>
          <div className="max-w-[760px]">
            <h2 className="text-3xl font-bold font-heading text-text mb-6">
              Your math and stats guy turned coder and data nerd.
            </h2>
            <p className="text-muted leading-relaxed mb-5">
              I&apos;m a systems thinker who spent years working end-to-end with
              data and how it flows from raw information to actionable insights.
              I care about building things that are genuinely useful — not just
              technically impressive.
            </p>
            <p className="text-muted leading-relaxed mb-5">
              Outside of work, I&apos;m deep into fitness, I drink at least two
              milk teas everyday, and i&apos;m super active in our local padel
              community. I track a lot of personal data out of curiosity, and
              live with our rescued cats. Estoy tambien aprendiendo Español poco
              a poco.
            </p>
            <p className="text-sm text-muted font-mono">
              Based in the Philippines · Currently working full-time at Lhoopa
            </p>
          </div>
        </section>
      </main>

      {/* ── Footer ───────────────────────────────────────────────────────── */}
      <footer className="border-t border-border py-8">
        <div className="max-w-[1200px] mx-auto px-6 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
            <p className="text-muted font-mono">
              © {new Date().getFullYear()} Nigel Rimando
            </p>
            <a
              href="mailto:nfrimando@gmail.com"
              className="text-muted hover:text-text font-mono transition-colors duration-[180ms]"
            >
              nfrimando@gmail.com
            </a>
            <a
              href="https://www.linkedin.com/in/nigel-rimando/"
              target="_blank"
              rel="noopener noreferrer"
              className="text-muted hover:text-text transition-colors duration-[180ms]"
            >
              LinkedIn
            </a>
          </div>
          <p className="text-muted text-xs">
            Meow -- congrats, you found this one.
          </p>
        </div>
      </footer>
    </>
  );
}
