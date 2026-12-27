import { index, integer, real, sqliteTable, text, uniqueIndex, type AnySQLiteColumn } from "drizzle-orm/sqlite-core";
import { sql } from "drizzle-orm";
import { CHARGE_ITEMS } from "./transports";
import { LABEL_CATEGORIES } from "./people";

// Normalized muscle groups (app-level convention; not enforced in the DB).
export const MUSCLE_GROUPS = [
  "Chest", "Back", "Shoulders", "Biceps", "Triceps", "Legs", "Core", "Full Body", "Cardio", "Mobility",
] as const;
// What planned/actual count for an exercise.
export const EXERCISE_TYPES = ["reps", "seconds", "distance"] as const;
// sets.measure is the load unit only; NULL = bodyweight / no load.
export const LOAD_UNITS = ["kg", "lbs"] as const;

export const exercises = sqliteTable("exercises", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  type: text("type").notNull(), // EXERCISE_TYPES: 'reps' | 'seconds' | 'distance' (meters)
  primaryTarget: text("primary_target").notNull(), // MUSCLE_GROUPS
  secondaryTarget: text("secondary_target"),
  createdAt: integer("created_at")
    .notNull()
    .default(sql`(unixepoch())`),
  updatedAt: integer("updated_at")
    .notNull()
    .default(sql`(unixepoch())`),
});

// One training session. Sets hang off it; block/week live here, not on sets.
export const workouts = sqliteTable(
  "workouts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    date: text("date").notNull(), // 'YYYY-MM-DD' (PH local)
    block: text("block"),
    week: integer("week"),
    label: text("label"), // e.g. 'Push A'
    notes: text("notes"),
    createdAt: integer("created_at")
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at")
      .notNull()
      .default(sql`(unixepoch())`),
    // How I felt going in: green = fresh (heavy day), yellow = tired but have energy, red = very sore.
    // DB enforces: CHECK (readiness IN ('green','yellow','red')). NULL = not marked.
    readiness: text("readiness", { enum: ["green", "yellow", "red"] }),
  },
  (t) => [index("idx_workouts_date").on(t.date)],
);

export const sets = sqliteTable(
  "sets",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    // Denormalized copy of workouts.date (kept in sync by the API) for cheap date queries.
    date: text("date").notNull(), // 'YYYY-MM-DD'
    workoutId: integer("workout_id").references(() => workouts.id),
    exerciseId: integer("exercise_id")
      .notNull()
      .references(() => exercises.id),
    exerciseOrder: integer("exercise_order"), // position of the exercise in the workout, 1-based
    setNumber: integer("set_number"), // 1-based within the exercise
    planned: real("planned"), // target reps / seconds / meters (per exercises.type)
    actual: real("actual"), // NULL = not logged yet; 0 = couldn't do it
    measure: text("measure"), // load unit: LOAD_UNITS or NULL (no load)
    value: real("value"), // load
    notes: text("notes"),
    createdAt: integer("created_at")
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at")
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    index("idx_sets_date").on(t.date),
    index("idx_sets_exercise_id").on(t.exerciseId),
    index("idx_sets_workout_id").on(t.workoutId),
  ],
);

export type Exercise = typeof exercises.$inferSelect;
export type NewExercise = typeof exercises.$inferInsert;
export type Set = typeof sets.$inferSelect;
export type NewSet = typeof sets.$inferInsert;
export type Workout = typeof workouts.$inferSelect;
export type NewWorkout = typeof workouts.$inferInsert;

export const persons = sqliteTable("persons", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull(),
  nickname: text("nickname"),
  imageUrl: text("image_url"),
});

// A match is one fixed team-up (a partner change = a new match). It only hands out
// collision-proof ids and holds the type; date, venue, format, court and lineup live
// on each set because they can change mid-match.
export const padelMatches = sqliteTable("padel_matches", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  // DB enforces: CHECK (type IN ('friendly','competitive'))
  type: text("type", { enum: ["friendly", "competitive"] })
    .notNull()
    .default("friendly"),
  notes: text("notes"),
  createdAt: integer("created_at")
    .notNull()
    .default(sql`(unixepoch())`),
  updatedAt: integer("updated_at")
    .notNull()
    .default(sql`(unixepoch())`),
});

export const PADEL_MATCH_TYPES = ["friendly", "competitive"] as const;
export type PadelMatchType = (typeof PADEL_MATCH_TYPES)[number];

export const padelSets = sqliteTable(
  "padel_sets",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    date: text("date").notNull(), // 'YYYY-MM-DD'
    matchId: integer("match_id")
      .notNull()
      .references(() => padelMatches.id),
    setNumber: integer("set_number").notNull(), // 1..n within the match
    teammateLeft: integer("teammate_left")
      .notNull()
      .references(() => persons.id),
    teammateRight: integer("teammate_right")
      .notNull()
      .references(() => persons.id),
    opponentLeft: integer("opponent_left")
      .notNull()
      .references(() => persons.id),
    opponentRight: integer("opponent_right")
      .notNull()
      .references(() => persons.id),
    gamesWon: integer("games_won").notNull(),
    gamesLost: integer("games_lost").notNull(),
    format: text("format"),
    venue: text("venue"),
    courtNumber: text("court_number"), // always text: '2', 'blue', 'terracotta'
    videoUrl: text("video_url"),
    notes: text("notes"),
    createdAt: integer("created_at")
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at")
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    index("idx_padel_sets_date").on(t.date),
    uniqueIndex("idx_padel_sets_match_set").on(t.matchId, t.setNumber),
    index("idx_padel_sets_teammate_left").on(t.teammateLeft),
    index("idx_padel_sets_teammate_right").on(t.teammateRight),
    index("idx_padel_sets_opponent_left").on(t.opponentLeft),
    index("idx_padel_sets_opponent_right").on(t.opponentRight),
  ],
);

export type Person = typeof persons.$inferSelect;
export type NewPerson = typeof persons.$inferInsert;
export type PadelSet = typeof padelSets.$inferSelect;
export type NewPadelSet = typeof padelSets.$inferInsert;
export type PadelMatch = typeof padelMatches.$inferSelect;

export const thoughts = sqliteTable(
  "thoughts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    entryDate: text("entry_date").notNull(),
    thought: text("thought").notNull(),
    type: text("type"),
    // DB enforces: CHECK (source IN ('telegram','webapp','import'))
    source: text("source", { enum: ["telegram", "webapp", "import"] })
      .notNull()
      .default("webapp"),
    createdAt: integer("created_at")
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at")
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [index("idx_thoughts_entry_date").on(t.entryDate)],
);

export const THOUGHT_SOURCES = ["telegram", "webapp", "import"] as const;
export type ThoughtSource = (typeof THOUGHT_SOURCES)[number];

export const interactions = sqliteTable(
  "interactions",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    entryDate: text("entry_date").notNull(),
    personId: integer("person_id").references(() => persons.id),
    rank: integer("rank"), // legacy daily top-5 ordering; no longer written by the admin
    note: text("note"),
    sentiment: integer("sentiment"), // -2..2 (app-enforced, no DB CHECK); NULL = not rated
    // DB enforces: CHECK (source IN ('telegram','webapp','import'))
    source: text("source", { enum: ["telegram", "webapp", "import"] })
      .notNull()
      .default("webapp"),
    createdAt: integer("created_at")
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at")
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    index("idx_interactions_entry_date").on(t.entryDate),
    index("idx_interactions_person_id").on(t.personId),
  ],
);

// People groups ("College", "Accenture › Data team", "Padel"): where I know someone from, each in one
// broad category. Nested via parent_id; a subgroup always has its parent's category (app-enforced).
// DB view `label_ancestors` (label_id, ancestor_id, depth) lists each group with itself + every ancestor,
// for rolling a team up to its company. Index idx_relationship_labels_parent on parent_id.
export const relationshipLabels = sqliteTable("relationship_labels", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  name: text("name").notNull().unique(),
  // DB enforces: CHECK (category IN ('family','partner','school','work','hobby','community','other'))
  category: text("category", { enum: LABEL_CATEGORIES }).notNull(),
  // DB enforces: CHECK (parent_id IS NULL OR parent_id <> id). NULL = top-level group.
  parentId: integer("parent_id").references((): AnySQLiteColumn => relationshipLabels.id),
  sortOrder: integer("sort_order").notNull().default(0),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true), // retired labels keep history
  createdAt: integer("created_at")
    .notNull()
    .default(sql`(unixepoch())`),
  updatedAt: integer("updated_at")
    .notNull()
    .default(sql`(unixepoch())`),
});

// A label held by a person over a span of dates. since NULL = always; until NULL = still true.
// DB enforces: CHECK (since IS NULL OR until IS NULL OR until >= since), and
//   CREATE UNIQUE INDEX idx_person_labels_open ON person_labels(person_id, label_id) WHERE until IS NULL
// (one open span per person + label; Drizzle doesn't model the partial index).
// DB view `interaction_labels` joins each interaction to the labels true on its entry_date
// (interaction_id, entry_date, person_id, sentiment, label_id, label, category, parent_id).
export const personLabels = sqliteTable(
  "person_labels",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    personId: integer("person_id")
      .notNull()
      .references(() => persons.id),
    labelId: integer("label_id")
      .notNull()
      .references(() => relationshipLabels.id),
    since: text("since"), // 'YYYY-MM-DD', first day it applied
    until: text("until"), // 'YYYY-MM-DD', last day it applied
    createdAt: integer("created_at")
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at")
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [index("idx_person_labels_person").on(t.personId)],
);

export type RelationshipLabel = typeof relationshipLabels.$inferSelect;
export type PersonLabel = typeof personLabels.$inferSelect;

export type Thought = typeof thoughts.$inferSelect;
export type NewThought = typeof thoughts.$inferInsert;
export type Interaction = typeof interactions.$inferSelect;
export type NewInteraction = typeof interactions.$inferInsert;

// One row per trip leg. Charging lives in `charges`.
export const transports = sqliteTable(
  "transports",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    date: text("date").notNull(), // 'YYYY-MM-DD'
    startTime: text("start_time"), // 'HH:MM'
    endTime: text("end_time"), // 'HH:MM'
    mode: text("mode"), // TRANSPORT_MODES (lib/transports.ts, app-level, no DB CHECK); required by the app (nullable in the DB)
    provider: text("provider"), // ride-hail app / operator / transit line: 'Grab', 'Angkas', 'MRT-3'
    // Car/motorcycle only: MY_PERSON_ID = I drove, other id = someone I know drove,
    // NULL (+ provider) = hired driver. NULL for every other mode.
    driverPersonId: integer("driver_person_id").references(() => persons.id),
    origin: text("origin"),
    destination: text("destination"),
    cost: real("cost"), // PHP; optional, not linked to expenses
    notes: text("notes"),
    videoUrl: text("video_url"),
    // DB enforces: CHECK (source IN ('telegram','webapp','import'))
    source: text("source", { enum: ["telegram", "webapp", "import"] })
      .notNull()
      .default("webapp"),
    createdAt: integer("created_at")
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at")
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    index("idx_transports_date").on(t.date),
    index("idx_transports_mode_date").on(t.mode, t.date),
  ],
);

export type Transport = typeof transports.$inferSelect;
export type NewTransport = typeof transports.$inferInsert;

// One charging session of a battery-powered thing.
export const charges = sqliteTable(
  "charges",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    date: text("date").notNull(), // 'YYYY-MM-DD'
    time: text("time"), // 'HH:MM'
    // DB enforces: CHECK (item IN ('ebike','helmet'))
    item: text("item", { enum: CHARGE_ITEMS }).notNull(),
    // DB enforces: CHECK (bars_before BETWEEN 0 AND 5). Ebike battery bars left when I plugged in;
    // ebike only (app-enforced): helmet levels go in notes as free text.
    barsBefore: integer("bars_before"),
    notes: text("notes"),
    // DB enforces: CHECK (source IN ('telegram','webapp','import'))
    source: text("source", { enum: ["telegram", "webapp", "import"] })
      .notNull()
      .default("webapp"),
    createdAt: integer("created_at")
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at")
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [index("idx_charges_date").on(t.date)],
);

export type Charge = typeof charges.$inferSelect;
export type NewCharge = typeof charges.$inferInsert;

export const expenses = sqliteTable(
  "expenses",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    date: text("date").notNull(), // 'YYYY-MM-DD'
    category: text("category").notNull(),
    subcategory: text("subcategory"),
    item: text("item").notNull(),
    amount: real("amount").notNull(),
    shop: text("shop"),
    month: text("month"),
    notes: text("notes"),
    createdAt: integer("created_at")
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at")
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    index("idx_expenses_date").on(t.date),
    index("idx_expenses_category").on(t.category),
  ],
);

export type Expense = typeof expenses.$inferSelect;
export type NewExpense = typeof expenses.$inferInsert;

export const habits = sqliteTable("habits", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  key: text("key").notNull().unique(),
  label: text("label").notNull(),
  description: text("description"),
  category: text("category").notNull(), // 'work' | 'health' | 'relationships' | 'hobbies' | 'lifestyle'
  valueType: text("value_type").notNull(), // 'binary' | 'scaled' | 'count'
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  isPublic: integer("is_public", { mode: "boolean" }).notNull().default(false),
  createdAt: integer("created_at")
    .notNull()
    .default(sql`(unixepoch())`),
  updatedAt: integer("updated_at")
    .notNull()
    .default(sql`(unixepoch())`),
});

export const habitEntries = sqliteTable(
  "habit_entries",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    date: text("date").notNull(), // 'YYYY-MM-DD'
    habitId: integer("habit_id")
      .notNull()
      .references(() => habits.id),
    numericValue: real("numeric_value"), // 0, 0.5, 1, 2 etc.
    // Free-text note, except for the `milktea` habit: a JSON array of lowercase shops. One shop = every cup;
    // several = one per cup (unlisted cups unknown). See SHOPS_HABIT_KEY / expandShops in lib/habits.ts.
    textValue: text("text_value"),
    createdAt: integer("created_at")
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at")
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    index("idx_habit_entries_date").on(t.date),
    index("idx_habit_entries_habit_id").on(t.habitId),
    uniqueIndex("idx_habit_entries_date_habit").on(t.date, t.habitId),
  ],
);

export type Habit = typeof habits.$inferSelect;
export type NewHabit = typeof habits.$inferInsert;
export type HabitEntry = typeof habitEntries.$inferSelect;
export type NewHabitEntry = typeof habitEntries.$inferInsert;

export const journalQuestions = sqliteTable("journal_questions", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  key: text("key").notNull().unique(),
  prompt: text("prompt").notNull(),
  helpText: text("help_text"),
  category: text("category"), // 'day' | 'work' | 'relationships' | 'self' | etc.
  // DB enforces: CHECK (answer_type IN ('text','scale'))
  answerType: text("answer_type", { enum: ["text", "scale"] })
    .notNull()
    .default("text"),
  isRequired: integer("is_required", { mode: "boolean" }).notNull().default(false),
  isDefaultOn: integer("is_default_on", { mode: "boolean" }).notNull().default(true),
  isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: integer("created_at")
    .notNull()
    .default(sql`(unixepoch())`),
  updatedAt: integer("updated_at")
    .notNull()
    .default(sql`(unixepoch())`),
});

export const journalAnswers = sqliteTable(
  "journal_answers",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    date: text("date").notNull(), // 'YYYY-MM-DD'
    questionId: integer("question_id")
      .notNull()
      .references(() => journalQuestions.id),
    promptSnapshot: text("prompt_snapshot").notNull(), // question text at time of answering
    textValue: text("text_value"),
    numericValue: real("numeric_value"), // 1–5 for 'scale'
    createdAt: integer("created_at")
      .notNull()
      .default(sql`(unixepoch())`),
    updatedAt: integer("updated_at")
      .notNull()
      .default(sql`(unixepoch())`),
  },
  (t) => [
    index("idx_journal_answers_date").on(t.date),
    uniqueIndex("idx_journal_answers_date_question").on(t.date, t.questionId),
  ],
);

export const JOURNAL_ANSWER_TYPES = ["text", "scale"] as const;
export type JournalAnswerType = (typeof JOURNAL_ANSWER_TYPES)[number];

export type JournalQuestion = typeof journalQuestions.$inferSelect;
export type NewJournalQuestion = typeof journalQuestions.$inferInsert;
export type JournalAnswer = typeof journalAnswers.$inferSelect;
export type NewJournalAnswer = typeof journalAnswers.$inferInsert;

export const visitorMessages = sqliteTable("visitor_messages", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  message: text("message").notNull(),
  senderHandle: text("sender_handle"),
  reply: text("reply"),
  createdAt: integer("created_at")
    .notNull()
    .default(sql`(unixepoch())`),
  updatedAt: integer("updated_at")
    .notNull()
    .default(sql`(unixepoch())`),
});

export type VisitorMessage = typeof visitorMessages.$inferSelect;
export type NewVisitorMessage = typeof visitorMessages.$inferInsert;
