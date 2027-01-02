# Project Overview

A personal website built with Next.js (App Router), Tailwind CSS, hosted on Vercel.
It serves as a resume, journal, thought log, and daily data tracker (exercises, expenses, etc.).
Database: Turso (libSQL) via Drizzle ORM.
Auth: Clerk (for private routes).

# Current Phase

Phase 4 — Journaling system, admin dashboard, and DB are live. Homepage is still the public entry point.

# Stack

- Next.js 14+ with App Router
- TypeScript
- Tailwind CSS
- Turso + Drizzle ORM (query builder only — see "Database Changes")
- iron-session (auth for protected routes)
- Hosted on Vercel

# Database Changes

**Schema changes are applied manually as raw SQL. There is no migration tool.**

`drizzle-kit`, `drizzle.config.ts`, and the `drizzle/` migration folder have been removed
deliberately. Do not reinstall them, do not run `drizzle-kit generate` / `migrate` / `push`,
and do not create a `drizzle/` folder. Drizzle is used **only** as a typed query builder in
`lib/db.ts` — it never manages the schema.

To change the schema:

1. Run the SQL against Turso yourself (`ALTER TABLE` / `CREATE TABLE` / `CREATE INDEX`).
2. Mirror the change in `lib/schema.ts` so the TypeScript types match.

Both steps are required, in that order. `lib/schema.ts` is a *description* of the live
database, not a source of truth that generates it — editing it alone changes nothing in the
DB, and deploying an edit for a column that doesn't exist yet causes runtime errors on every
query that selects it.

Constraints that Drizzle can't express (like `CHECK`) live in the DB only; note them in a
comment above the column in `lib/schema.ts`, as done for `thoughts.source`.

# Auth

iron-session protects all `/admin/*` and `/api/admin/*` routes. Session secret is the `SESSION_SECRET` env var. No Clerk.

# Timezone

The user lives in the Philippines (Asia/Manila, UTC+8). All date-related computations must use this timezone, not UTC. Vercel servers run in UTC, so `new Date().toISOString()` returns the wrong date during the 8 hours before midnight PH time. Always derive "today" using:

```ts
new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Manila" }).format(new Date())
// returns "YYYY-MM-DD" in PH local time
```

When computing differences between two `YYYY-MM-DD` strings, parse them as local Date objects (`new Date(y, m-1, d)`) to avoid UTC offset drift.

# Code Conventions

- Use App Router conventions (no `pages/` directory)
- Prefer server components by default; use `"use client"` only when needed
- Co-locate components in `/components` if reused, otherwise inline in the route file
- Use Tailwind utility classes only — no CSS modules or styled-components
- TypeScript strict mode on

## Email Notifications

No email sender exists right now (the visitor-message form and Resend were removed). If one is added: always `await` email notification calls and chain `.catch()` for error logging — never fire-and-forget. Fire-and-forget silently drops errors and can cause missed sends.

```ts
await notifyXxx(...).catch((err) => console.error("[email] ...", err));
```

# Personal Site Design System

## Brand

Sharp technical consultant. Friendly builder. Premium execution.

Tone:
precise, calm, intelligent, understated confidence.

Avoid:
neon gradients, loud colors, playful animations, corporate blue overload.

## Colors

--bg: #F7F3EE
--surface: #FFFFFF
--surface-alt: #EFE8DF

--text: #171A1F
--text-muted: #66707A

--accent: #4E6877
--accent-hover: #3E5663
Muted steel blue for trust + technical depth.

--warm: #8B6C61
Subtle warmth for humanity.

--success: #5E8365

## Typography

Headings: Inter Tight 700
Body: Inter 400–500
Metrics/code: JetBrains Mono

Tracking:
tight headings
normal body

## Layout

Max width: 1200px
Reading width: 760px
Large whitespace
12-column grid

## Components

Radius:
cards 20px
buttons 14px

Shadow:
soft, minimal

Borders:
1px subtle neutral

## Motion

180–220ms
fade / slide only
no bounce

## Visual Style

Editorial + product-grade.
Clean cards.
Strong spacing.
Minimal chrome.

## Personality

Feels like:
“Built by a serious systems thinker who ships polished products.”

## Imagery

Natural warm portraits.
Cat allowed as subtle recurring brand element.

## Homepage

1. Hero (clear value prop)
2. Data journal (exercise insights first)
3. Live projects
4. Stream ("Thinking out loud" — horizontal scroll feed)
5. Personal note

## Stream Section ("Thinking out loud")

Live on homepage (`#stream`). A horizontally scrollable feed of mixed content, sorted by date descending.

**Architecture:**
- `lib/content-stream.ts` — `ContentItem` union type + `getContentStream()` aggregator
- `lib/sources/medium.ts` — fetches `https://medium.com/feed/@nfrimando` via RSS (ISR, revalidates daily). Extracts title, url, pubDate, excerpt (stripped HTML), and `thumbnailUrl` (first `cdn-images` src from `content:encoded`)
- `lib/sources/thoughts.ts` — stub, never wired. The `thoughts` table now holds private journal jots; don't publish them

**ContentItem type:**
```ts
| { type: "medium"; title; url; date; excerpt; thumbnailUrl? }
| { type: "thought"; id; text; date; imageUrl? }
| { type: "youtube"; url; title; date }  // future
```

**To add a new source:** create `lib/sources/<name>.ts` returning `ContentItem[]`, add one `await` call in `getContentStream()`, add a card component + branch in the stream map in `page.tsx`. No other structural changes needed.

**Card layout:** fixed `w-72 shrink-0` cards in a `flex overflow-x-auto` container. `MediumCard` shows thumbnail image at top (h-44, object-cover), then type badge, date, title, excerpt, and "Read on Medium →" link. `ThoughtCard` shows date, text body, optional image.

**Future sources to consider:** curated links/reads worth sharing from other sites, YouTube embeds.

## Reports (`/reports`)

A dump of standalone HTML reports. To publish: drop the file in `public/reports/` and push. No metadata files.

- **Filename:** `<dataset>-<YYYYMMDD>[-<anything>].html`, lowercase (e.g. `padel-20261017.html`). Dashes in the date are optional. Anything else fails the build.
- **Title** comes from the HTML `<title>` (a trailing " · Nigel Rimando" is stripped). **Summary** comes from `<meta name="description">` if present.
- **Datasets** (the pills on `/reports`) come from `<meta name="report:datasets" content="gym, padel">` when present
  (comma-separated, lowercase a–z0–9), else the filename prefix. A report can have several; it shows under each pill.
  `gym`, `padel`, `habits`, `milktea`, `ebike`, `transpo`, `interactions` and `expenses` get labels and journal links in
  `lib/reports.ts`; any other key just shows capitalized.
- **2026 Wrapped** (`wrapped-*.html`) is generated, not hand-made: `npm run wrapped` (see `docs/wrapped-2026.md`).
- **Shows up in:** the `/reports` index (search + dataset chips; last tab in the nav), the `/reports/<name>` viewer (sandboxed iframe of the raw `/reports/<name>.html`), and `sitemap.xml`. Not in the homepage stream, which stays Medium + thoughts only. Everything is built at build time, so a new report goes live on the next deploy.

**Publishing well:**
1. Name it `<dataset>-<YYYYMMDD>.html`, using the date the data runs through. Add `-<topic>` only for two reports on the same day.
2. Make `<title>` a finding, not a label ("890 sets, 70% won: my padel year" beats "Padel Year"). It becomes the card and page heading.
3. Add `<meta name="description" content="…">` with 1–2 sentences. It shows on the card, is searchable, and is used as the Google/OG description.
4. Keep it self-contained (inline CSS/JS or CDN links), and include the viewport meta so it works on phones.
5. Run `npm run build` before pushing. It's public and indexed, so check names and personal details first.

## Workouts (exercise logging)

- **Tables:** `workouts` (one session: `date`, `block`, `week`, `label`, `notes`) → `sets` (one row per set:
  `workout_id`, `exercise_id`, `exercise_order`, `set_number`, `planned`, `actual`, `value`, `measure`, `notes`).
  `sets.date` is a denormalized copy of `workouts.date` that the API keeps in sync — always change the date
  through the workout, never per set.
- **Semantics:** `planned`/`actual` count what `exercises.type` says (`reps` | `seconds` | `distance` in meters).
  `actual` NULL = not logged yet, 0 = couldn't do it. `value` is the load and `measure` its unit (`kg` | `lbs`),
  both NULL for bodyweight. `exercises.primary_target` uses `MUSCLE_GROUPS` from `lib/schema.ts`.
- **Readiness:** `workouts.readiness` = how I felt going in: `green` (fresh, heavy day) | `yellow` (tired, still have
  energy) | `red` (very sore), NULL = not marked; DB CHECK. Labels/colours in `lib/readiness.ts` (client-safe). Set
  from the editor header (tap again to clear), shown as a dot on each row in Admin → Workouts. Admin-only for now.
- **Admin flow (mobile-first):** Admin → Workouts → "New workout" copies a past workout as a plan
  (`actual` NULL), then `/admin/workouts/[id]` ticks sets off. Server helpers live in `lib/workouts.ts`;
  call `renumberWorkout()` after any structural change so ordering stays contiguous.
- **Public page:** `/journal/sets` shows consistency (gym + padel), key lifts, volume and workouts. No
  planned-vs-actual/adherence metrics there by design.

## Padel

- **Tables:** `padel_matches` (`id`, `type` = `friendly` | `competitive` with a DB CHECK, `notes`) → `padel_sets`
  (one row per set: `date`, `match_id`, `set_number`, the four players, `games_won`/`games_lost`, `format`,
  `venue`, `court_number`, `video_url`, `notes`). A match is one fixed team-up: a partner change is a new
  match. Date, venue, format, court and even sides live on each set because they can change mid-match.
- **Rules:** `(match_id, set_number)` is unique and contiguous (1..n). Call `renumberMatch()` after deleting a set.
  New match ids come only from inserting into `padel_matches`, never `max + 1`. `court_number` is always text.
  The owner is `MY_PERSON_ID` (292) and is always on the teammate side.
- **Code:** `lib/padel-core.ts` holds pure types and stats, safe in client components. `lib/padel.ts` re-exports
  it and adds the DB loaders. Import values only from `padel-core` in `"use client"` files.
- **Admin flow (mobile-first):** Admin → Padel lists days. `/admin/padel/[date]` is the "log a day" editor: day
  defaults, match cards with a lineup court (tap a slot to replace someone across the match, ⇄ there swaps sides in every set; "+ Set" and an open set
  have their own "⇄ We/They switched" for one set),
  score chips that create the set on tap (no 0–0 rows), and "+ Match" with partner-rotation shortcuts.
- **Public page:** `/journal/padel`, filtered by URL params. Period is one of `range=3m|1y|all` (default `1y`),
  `month=YYYY-MM`, or `from`/`to` (custom; collapsed in the UI). `venue` and `person` (as partner or opponent)
  combine with the period, and every stat, chart, board and the sessions feed (`GET /api/journal/padel/days`,
  same params plus `before` and `video=1`) follows them. People show as nickname, else "First L.", and photos
  only for people with a nickname.

## Transports (trips + charging)

- **Tables:** `transports` = one row per trip leg, any mode (`date`, `start_time`/`end_time` 'HH:MM', `mode`,
  `provider`, `driver_person_id`, `origin`, `destination`, `cost`, `notes`, `video_url`, `source`). `charges` = one row
  per charging session (`date`, `time`, `item` = `ebike` | `helmet` with a DB CHECK, `bars_before` 0–5 with a DB CHECK,
  ebike only: helmet levels go in `notes` as free text, `notes`). Charging used to live in `transports.event_type='charging'`; it was moved out on 2026-12-25 and
  `event_type`/`item` were dropped from `transports`.
- **Semantics:** `mode` is one of `TRANSPORT_MODES` in `lib/transports.ts` (app-level, no DB CHECK; walk, ebike,
  bicycle, motorcycle, car, taxi, tricycle, jeepney, bus, train, boat, plane). `provider` = ride-hail app, operator or
  transit line (Grab, Angkas, Move It, MRT-3). `driver_person_id` is only for car/motorcycle: `MY_PERSON_ID` (292) =
  I drove, another person = someone I know drove, NULL + `provider` = hired. `cost` is PHP and not linked to `expenses`.
  Places are free text: reuse the existing spelling (the admin suggests from full history).
- **Code:** `lib/transports.ts` holds constants, `MODE_META`, duration helpers and the ebike stats (client-safe;
  `schema.ts` imports from it, not the reverse). `lib/transport-input.ts` validates admin payloads (server only).
- **Admin (mobile-first):** Admin → Transports (right after Padel) has Trips | Charging. "+ Trip" and "Return"
  (reverses the latest trip) open a sheet with mode chips, who-drove/provider, place chips + swap, and "Now" times.
  The Trips list also shows charges in the same day, ordered by time, so the timeline reads ride → charge → ride. This
  happens when there's no search and the filter is all modes or e-bike, and a "Charges" chip turns it off.
  `GET /api/admin/transports?charges=1` returns them, with each page covering its own date range so a charge appears
  on exactly one page.
- **Public page:** `/journal/ebike` covers `mode='ebike'` only, with `range=3m|1y|all` (default `1y`): stats, ride-day
  heatmap, minutes per week, weekday/start-hour patterns, places, routes and charging cadence.
- **Telegram bot:** still writes the old shape (`event_type`, `item`) and needs updating to the above.

## Habits

- **Tables:** `habits` (`key`, `value_type` = binary | scaled | count, `is_public`) → `habit_entries` (one row per
  `date` + `habit_id`: `numeric_value`, `text_value` = free note). Logged in Admin via `HabitDaySheet`
  (`app/admin/HabitEntriesSection.tsx`); public page `/journal/habits`, stats in `lib/habits.ts` (client-safe).
- **Milk tea shops:** for `milktea` (id 14, a cup count), `text_value` is a JSON array of lowercase shops instead of a
  note. `["chatime"]` = every cup that day came from Chatime; `["coco","chatime"]` = one shop per cup (unlisted cups
  unknown). The API canonicalises it (`lib/habit-input.ts`) and `expandShops()` in `lib/habits.ts` is the only place that
  rule is applied. Pre-2025-08-14 history (counts and shops) was backfilled from milk-tea expenses, excluding treats.

## Expenses (money back)

- **Money back = negative `amount`.** When I pay for others and they pay me back, the payback is an expense row
  with a negative amount, and `notes` says who paid. There's no column for this: it comes from the sign
  (`isMoneyBack()` in `app/admin/ui.tsx`). Every negative counts, including the few income-like rows.
- **UI:** `ExpenseSheet` has a Spent | Money back toggle and always shows a positive amount (it sends the sign).
  Rows show a "Money back" badge and `+₱` (`signedPeso`, `MoneyBackBadge`). Totals are **net** (spent − back) with a
  "₱X back" split (`expenseTotals`). The day context in `GET /api/admin/journal/[date]` returns `expenses.back`, and
  `GET /api/admin/expenses?back=1` lists only money back.

## Interactions & people groups

Private: who I interacted with each day and its effect on my day. Names never appear on public pages; analysis
should go through groups/categories.

- **Groups, not closeness:** a person's labels say *where I know them from* (High school, College, a company and a
  team inside it, Padel, Family), never how close we are. No "friend" / "close friend" tiers.
- **Tables:** `interactions` (`entry_date`, `person_id`, `sentiment`, `note`, `source`; `rank` is legacy daily top-5
  ordering, kept but no longer written). `relationship_labels` = the groups (UI calls them "Groups": `name` unique,
  `category` ∈ family | partner | school | work | hobby | community | other with a DB CHECK, `parent_id` for nesting,
  `sort_order`, `is_active`). `person_labels` = a person in a group over a date span (`since` NULL = always, `until`
  NULL = still true; DB CHECK `until >= since`; partial unique index: one open span per person + group).
- **Nesting:** `parent_id` makes "Accenture › Data team". A subgroup always has its parent's category (API-enforced,
  cascades on move/recategorise; no cycles). View `label_ancestors` (`label_id`, `ancestor_id`, `depth`, self at 0)
  rolls a group up to every ancestor: join it to `interaction_labels` to analyse at company or category level.
  Display names are full paths via `groupPath()`; server loaders in `lib/people-db.ts` already return paths as `name`.
- **Semantics:** `sentiment` is −2…+2 (app-enforced; NULL = not rated, common in old rows). Spans are time-aware:
  leaving a group sets `until`, so past interactions keep the groups that were true then. View `interaction_labels`
  joins each interaction to its groups as of `entry_date`; use it for any group/category analysis.
- **Code:** `lib/people.ts` (client-safe: `LABEL_CATEGORIES`, `SENTIMENTS`, `labelsAt`, `groupPath`, `groupTree`,
  `descendantIds`). `lib/people-db.ts` (server loaders). `lib/interaction-input.ts` validates payloads. Shared UI in
  `app/admin/people-ui.tsx` (`GroupPicker` with inline "+ New group", person groups sheet, queue, group manager).
- **Admin flow:** Admin → Interactions (after Transports). "+ Log" picks people (recent chips + search) with a −2…+2
  chip each, all in one save. Someone not in `persons` yet: "+ Add “…” as a new person" under the search (or the
  "+ New person" chip) creates them inline and adds them to the log; ungrouped people get "+ Groups" on their card.
  "N people without a group" opens a one-time queue (most-seen first, "Padel" pre-selected
  for padel players). A person's Groups sheet: tap a group to add it (since always, or "from a date…"), ⋯ → "Left on…"
  or "Remove (mistake)". Groups are managed (add, subgroup, rename, move inside, recategorise, retire, delete when
  unused) from that sheet or Persons tab → "Groups"; Persons filters roll up to parent groups. Persons tab has
  checkboxes + a "Group…" bar for bulk add/remove (`POST /api/admin/person-labels/bulk`). Group edits are optimistic
  (rows patch in place, revert on error); never refetch with a loading state that unmounts the list (it resets scroll).
- **Public page:** `/journal/interactions` (`range=all|1y`, default `all`) shows group-level stats only: monthly mix by
  category, an "Eras" group × month grid, groups board, circle size, weekend split, year by year, fun facts. Never
  names and never sentiment. `loadPublicInteractionData()` (`lib/people-db.ts`) selects only ids, dates and label links;
  `lib/interactions-stats.ts` (client-safe) rolls labels up to top-level groups and counts an interaction in k groups as
  1/k toward stacked/share charts. Category colours (`CATEGORY_COLOR`, `CATEGORY_ORDER`) live there and were
  colour-blind validated in that order.
- **Logging changed on 2026-05-19** (`LOG_ALL_SINCE` in `lib/interactions-stats.ts`): before it only the day's top 5 people
  were logged (exactly 5 rows a day, `rank` 1–5); from it on, everyone. Raw counts roughly double there, so public stats
  compare eras with shares (monthly mix defaults to Share, Eras cells = share of the month, board sorted by share,
  "fastest growing" by share points) and mark the switch with a dashed line. Don't headline raw totals.
- **Homepage:** a "People in my days" strip in the data journal, side by side with the Milk Tea strip on desktop
  (`components/PeopleDots.tsx`): last 21 days,
  one dot per person coloured by category (closest tie wins: partner › family › school › work › community › hobby), plus
  people a day and the top group over 90 days.

## Journal (`/admin/journal`)

Private nightly "interview" journal. Raw material for future LLM narration/analysis — no AI in the app.

- **Tables:** `journal_questions` (question bank, managed in Admin → Setup → Journal Questions) and
  `journal_answers` (one row per `date` + `question_id`, upserted). Each answer stores `prompt_snapshot`,
  so rewording a question never changes what past answers were responding to.
- **Flags:** `is_required` = the minimum "too tired" entry (asked first); `is_default_on` = pre-selected
  on the nightly start screen (optional ones can be toggled off per night, not persisted); `is_active`
  = retired when off. Answered questions can't be deleted, only deactivated.
- **Status:** a day is *complete* when every active required question is answered, else *partial*.
  Derived on read — there's no per-day table.
- **Jots:** spontaneous, in-the-moment notes, stored in the `thoughts` table (name kept so the Telegram bot keeps
  working). A journal day = nightly answers + that day's jots. Add/edit via `JotSheet`
  (`app/admin/journal/JotSheet.tsx`) from the day view or Today. New jots have no `type`; old ones keep theirs as a tag.
  There is no Thoughts tab anymore (`/admin?tab=Thoughts` redirects to Journal → Browse).
- **History (migrated 2026-12-25):** the old `thoughts` daily rows were moved into `journal_answers`. Mood −2…+2 became the
  `mood` question (id 1) as +3 (→1–5). `note` and untyped one-liners became the retired "Today in one line" question
  (id 2). Both carry `[migrated from thoughts…]` in `prompt_snapshot`. The untouched original table is
  `thoughts_archive_20261225`.
- **Views:** `/admin/journal` has Day | Browse (`?view=browse`). Browse searches answers + jots across all days
  (`GET /api/admin/journal/entries?q&before&days`, paged by date). `GET /api/admin/journal/export?from&to` returns
  Markdown merging answers + jots + interactions by date, for pasting into an LLM.

## Admin UI

Every private page (`/admin`, the two editors, `/admin/journal`, `/admin/analysis`) is one mobile-first app.

- **Shell:** `app/admin/AdminFrame.tsx`. Phones get a bottom bar (Today · Log · Journal · Analysis · More); desktop
  gets a 240px sidebar. "Log" reopens the last daily tab (localStorage `admin:lastLogTab`) with an underline switcher
  across the daily tabs; "More" holds Setup, View site and Sign out. `/admin?tab=…` still selects a section; the
  default is **Today** and the old names "Sets" / "Padel Sets" still map. `app/admin/layout.tsx` sets the viewport
  (`viewport-fit=cover`), noindex and the feedback provider. The workout and padel editors are full-screen with
  `EditorHeader` (no bottom bar).
- **Today** (`TodaySection.tsx`): step through days; a Journal banner plus tiles for people, habits, gym, padel, trips,
  spend and jots, each with a quick-add sheet. Those sheets are exported from their sections (`JotSheet`, `ExpenseSheet`,
  `NewTripSheet`, `LogInteractionsSheet`, `HabitDaySheet`, `NewWorkoutSheet`). Reuse them; don't duplicate forms.
- **Primitives** live in `app/admin/ui.tsx` and nowhere else: `PageHeader`, `Card`, `List`/`ListRow`, `DateHeading`,
  `Field`, `Segmented`, `Switch`, `Stepper`, `SearchField` + `useDebounced`, `Skeleton`, `EmptyState`, `Pager`,
  `LoadMore`, `Fab`, `Sheet` (stacked: Esc closes the top one; sticky `footer` slot for actions), `chip()`, the button
  classes, and `useFeedback()` for `toast()` and a promise-based `confirm()`.
- **Rules:** any searched list uses `Combobox` (↑/↓, Enter, Esc; `inline` inside sheets) and free text with past
  values uses `SuggestInput`, not `<datalist>`. Never call `window.confirm`/`alert`. Edits happen in sheets, never
  inline in rows. Lists never unmount on refetch: `Skeleton` only on the first load, then a header spinner, so the
  scroll position stays. Inputs are 16px on phones (no iOS zoom) and tap targets ≥ 44px.

## TODO: Deferred homepage sections

### What I've built (Featured builds)
- PadelLens as the featured card (full-stack analytics for padel players/clubs; Next.js, TypeScript, PostgreSQL, Python; status: Live)
- Grid of smaller cards for other projects (Project Beta: Go CLI, open source; Project Gamma: React Native finance app)
- Each card: name, tagline, description, tags, status badge, GitHub/Live links

### How I can help (Consulting capability)
- 4 capability cards in a 2-col grid: Product Infrastructure, Data Systems, Full-Stack Development, Technical Strategy
- Closing paragraph: "I work best with early-stage teams that need a trusted technical partner…" with email CTA

## UI Structure

- Always make sure structure and content will adjust well in mobile view

# Folder Structure

app/
  layout.tsx, page.tsx       ← root + homepage (public)
  login/                     ← session login
  admin/                     ← protected app (see "Admin UI")
    AdminFrame.tsx           ← nav shell: bottom bar on phones, sidebar on desktop
    ui.tsx                   ← admin design system (all shared primitives)
    TodaySection.tsx         ← default home: the day at a glance + quick add
    *Section.tsx             ← one per tab; people-ui.tsx = shared people/group sheets
    workouts/[id]/           ← mobile workout editor
    padel/[date]/            ← mobile "log a day" padel editor
    journal/, analysis/      ← render inside AdminFrame
  journal/
    sets/                    ← exercise journal (consistency, lifts, volume)
    padel/                   ← padel analytics
    habits/                  ← habit tracker
    ebike/                   ← e-bike rides (mode='ebike')
    interactions/            ← who fills my days, by group (no names, no sentiment)
  api/
    admin/*                  ← CRUD routes (session-protected)
    journal/*                ← data queries
components/
  ui/                        ← reusable primitives (buttons, cards, etc.)
public/
  assets/                    ← images, icons
lib/
  db.ts                      ← Turso + Drizzle client (queries only, no migrations)
  schema.ts                  ← 18 tables (exercises, workouts, sets, padel_matches, padel_sets, transports, charges, persons, relationship_labels, person_labels, interactions, habits, thoughts, journal, etc.)
                               mirrors the live DB by hand — see "Database Changes"
  session.ts                 ← iron-session config
  auth.ts                    ← requireAuth, todayPH, num (shared by admin APIs)
  workouts.ts                ← workout/set server helpers (renumbering, last-session lookup)
  padel-core.ts              ← padel types + pure stats (client-safe)
  transports.ts              ← transport modes, durations, ebike stats (client-safe)
  transport-input.ts         ← trip/charge payload validation (server)
  people.ts                  ← label categories, sentiments, labelsAt (client-safe)
  people-db.ts               ← label loaders via the interaction_labels view (server)
  interactions-stats.ts      ← public group-level interaction stats + category colours (client-safe)
  padel.ts                   ← padel DB loaders (re-exports padel-core)
  content-stream.ts          ← Medium + thoughts aggregator
  sources/
    medium.ts                ← RSS parser (live)
    thoughts.ts              ← stub, never wired (jots are private; don't publish them)

# Environment Variables

TURSO_DATABASE_URL=
TURSO_AUTH_TOKEN=
SESSION_SECRET=

# Deployment

- Vercel, connected to GitHub repo
- Auto-deploy on push to `main`

# Phases

- [x] Phase 1: Homepage (who I am)
- [x] Phase 2: Exercise log (sets, padel, ebike)
- [x] Phase 3: Journal + habits (iron-session protected)
- [x] Phase 4: Daily log tracker (Turso DB, 13 tables)
