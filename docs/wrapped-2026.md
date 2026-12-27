# 2026 Wrapped — brief

Read this before every task on this feature.

## Goal

"2026 Wrapped": one static report in `/reports` plus a series of Instagram cards, both generated from the same data
and components. There is no live route.

## Theme

One grid, 365 squares, one per day. Every topic uses the same grid, lit differently. The contrast between grids
(milk tea nearly full, gym about a third lit) is the main idea.

## Audience

- **Instagram:** friends. One joke or surprise per card, one big number, almost no explanation, no tech talk.
- **Website:** friends, peers and other builders. Friendly at the top of each section, with an expandable "How this
  was logged" note, and a "How I built it" section at the end.

## Topics

Overview, milk tea, e-bike, padel, people, gym.

(The "small stuff" topic, covering haircuts, bike charges, fun expenses and habits that didn't happen, was dropped on
2026-12-27.)

## Report structure

- One tab per topic. Each tab opens with that topic's 365-day calendar lit up, then the **top 5 insights**, each with
  its own small visual.
- The Instagram cards reuse the same grid and pick the single best insight per topic, plus a cover.

## Data rules

- Year is 2026-01-01 to 2026-12-31, days bucketed in Asia/Manila (every date column already stores PH-local
  `YYYY-MM-DD`).
- "Not logged" and "zero" are different states and must look different.
- All DB access is read-only. Compute every number; never hardcode one.
- Interactions: logging changed on May 19, so never compare daily volume across that date.
- Interaction groups may overlap. Don't show them as parts of a whole.
- Gym weights mix kg and lbs. No tonnage total unless units are resolved.
- Milk tea logging began Aug 2025. No comparison with 2025.

## Privacy

- Never publish: mood, journal text, people's names, peso amounts, the "time with wife" score, named e-bike
  destinations other than padel venues, or habits marked private in `habits.is_public` (stretch, meditation, reading,
  guitar, etc.).
- **Exception:** an *estimate* made from a count × a fixed price (milk tea cups × ₱120) may be shown, labeled
  "est.". Real `expenses` amounts stay private.
- Private fields must never reach the client bundle, page source or public JSON.

## Design

Background #F7F3EE, accent #4E6877, Inter Tight headings, JetBrains Mono numbers. Calm and precise, no neon. My cat
appears as a small recurring detail.

## Decisions & findings (2026-12-27)

- **Sources:**
  - Milk tea: `habit_entries` (`habit_id` 14), shops via `shopBreakdown()`/`expandShops()` in `lib/habits.ts`.
  - E-bike: `transports` where `mode='ebike'`.
  - Padel: `padel_sets` + `padel_matches`.
  - People: `interactions` + the `interaction_labels` / `label_ancestors` views.
  - Gym: `workouts` → `sets` → `exercises`.
- **Not logged vs zero:** only milk tea can tell them apart (habits get a row on every logged day). Padel, gym and
  e-bike only have a row when something happened, so their grids are lit or unlit, and the "How this was logged" note
  says so.
- **People:** a day is lit or unlit, and each group is a separate "share of days" bar that never sums to a whole. Don't
  reuse the 1/k share math in `lib/interactions-stats.ts`. No yearly totals of distinct or new people (they span May 19).
- **Gym:** every loaded set in 2026 is in kg; the rest are bodyweight (`value` NULL). The unit rule is met for 2026,
  but a tonnage total ignores bodyweight sets.
- **E-bike places:** a destination is named only if it matches a `padel_sets.venue`.
- **Unfinished year:** compute through the last logged day; later days show as "not logged yet". Rerun after Dec 31
  and delete the earlier dated file.
- **Open issue outside Wrapped:** `/journal/habits` already publishes the time-with-wife score (`habits.is_public=1`).
  Wrapped never shows it.

## How it's built

- `npm run wrapped` → `scripts/wrapped-2026/generate.ts` (SELECTs only) writes
  `public/reports/wrapped-<last logged day>.html` and `scripts/wrapped-2026/out/{cards,stories}.html`. A privacy guard
  fails the run if a person's name or a banned term appears in any of them.
- `npm run wrapped:cards` → screenshots (gitignored) for Instagram. `out/cards/*.png` = feed carousel (1080×1350, 4:5):
  cover, one card per topic, end. `out/stories/*.png` = stories (1080×1920, 9:16): cover, one frame per report insight,
  end; top ~250px and bottom ~260px stay clear for Instagram's overlays.
