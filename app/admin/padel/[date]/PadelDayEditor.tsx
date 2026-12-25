"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import type { PadelMatchType } from "@/lib/schema";
import {
  MY_PERSON_ID,
  displayName,
  lineupOf,
  lineupToColumns,
  type Lineup,
  type MatchGroup,
  type PadelRow,
  type PersonRef,
} from "@/lib/padel-core";
import type { DayDefaults, PadelDayDetail, PickerPerson } from "@/lib/padel";
import {
  Combobox,
  EditorHeader,
  SaveStatus,
  Sheet,
  Spinner,
  formatDay,
  inputClass,
  labelClass,
  primaryBtn,
  secondaryBtn,
  useFeedback,
} from "@/app/admin/ui";

type Slot = "partnerId" | "opponentLeft" | "opponentRight";
/** Court sides switched relative to a set: us (me ⇄ partner) and/or them (opponents). */
type Swaps = { swapUs: boolean; swapThem: boolean };
type DraftLineup = { mySide: "left" | "right"; partnerId?: number; opponentLeft?: number; opponentRight?: number };
type Draft = { type: PadelMatchType; lineup: DraftLineup };
type SetPatch = Partial<Pick<PadelRow, "gamesWon" | "gamesLost" | "courtNumber" | "videoUrl" | "venue" | "format" | "notes">>;
type PickerTarget = { kind: "match"; matchId: number; from: number; title: string } | { kind: "draft"; slot: Slot; title: string };

const WIN_SCORES: [number, number][] = [
  [6, 0], [6, 1], [6, 2], [6, 3], [6, 4], [7, 5], [7, 6],
];
const LOSS_SCORES: [number, number][] = WIN_SCORES.map(([a, b]) => [b, a]);

const cardClass = "bg-[var(--surface)] rounded-[16px] border border-[var(--border)] px-3 py-2.5 sm:px-4 sm:py-3";
const smallInput = `${inputClass} !py-1.5 !px-2.5 !rounded-[10px] text-[13px]`;

function isComplete(l: DraftLineup): l is Lineup {
  return l.partnerId != null && l.opponentLeft != null && l.opponentRight != null;
}

export default function PadelDayEditor({ initial }: { initial: PadelDayDetail }) {
  const router = useRouter();
  const { confirm, toast } = useFeedback();
  const [detail, setDetail] = useState(initial);
  // Optimistic rows get negative ids until the server answers; a negative id means "still saving".
  const tempId = useRef(0);
  const [defaults, setDefaults] = useState<DayDefaults>(initial.defaults);
  const [pending, setPending] = useState(0);
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [picker, setPicker] = useState<PickerTarget | null>(null);
  const [showAddMatch, setShowAddMatch] = useState(false);
  const [editingDay, setEditingDay] = useState(false);

  const { date, matches } = detail;

  const people = useMemo(() => {
    const m = new Map<number, PersonRef>(detail.people.map((p) => [p.id, p]));
    if (detail.me) m.set(MY_PERSON_ID, detail.me);
    return m;
  }, [detail.people, detail.me]);
  const nameOf = useCallback((id: number | undefined) => (id == null ? undefined : displayName(people.get(id), id)), [people]);

  const allSets = matches.flatMap((m) => m.sets);
  const wins = allSets.filter((s) => s.gamesWon > s.gamesLost).length;
  const lastMatch = matches[matches.length - 1];

  /** Run a request, tracking the saving indicator. Returns parsed JSON or null on failure. */
  const call = useCallback(async <T,>(url: string, init: RequestInit = {}): Promise<T | null> => {
    setPending((p) => p + 1);
    try {
      const res = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init.headers ?? {}) } });
      if (!res.ok) throw new Error(String(res.status));
      setFailed(false);
      return (await res.json()) as T;
    } catch {
      setFailed(true);
      return null;
    } finally {
      setPending((p) => p - 1);
    }
  }, []);

  const refresh = useCallback(async () => {
    const d = await call<PadelDayDetail>(`/api/admin/padel/days/${date}`);
    if (d) setDetail(d);
  }, [call, date]);

  // ── Mutations ──────────────────────────────────────────────────────────────

  function updateSetLocal(id: number, patch: Partial<PadelRow>) {
    setDetail((d) => ({
      ...d,
      matches: d.matches.map((m) => ({ ...m, sets: m.sets.map((s) => (s.id === id ? { ...s, ...patch } : s)) })),
    }));
  }

  /** Switch court sides for one set only (same four people, so it stays in the match). */
  async function swapSet(set: PadelRow, swaps: Partial<Swaps>) {
    const local: Partial<PadelRow> = {
      ...(swaps.swapUs ? { teammateLeft: set.teammateRight, teammateRight: set.teammateLeft } : {}),
      ...(swaps.swapThem ? { opponentLeft: set.opponentRight, opponentRight: set.opponentLeft } : {}),
    };
    updateSetLocal(set.id, local);
    const row = await call<PadelRow>(`/api/admin/padel-sets/${set.id}`, { method: "PATCH", body: JSON.stringify(swaps) });
    updateSetLocal(set.id, row ? { ...row, type: set.type } : set);
  }

  async function patchSet(set: PadelRow, patch: SetPatch) {
    updateSetLocal(set.id, patch);
    const row = await call<PadelRow>(`/api/admin/padel-sets/${set.id}`, { method: "PATCH", body: JSON.stringify(patch) });
    updateSetLocal(set.id, row ? { ...row, type: set.type } : set);
  }

  async function deleteSet(set: PadelRow, isLast: boolean) {
    const ok = await confirm({
      title: "Delete this set?",
      body: isLast ? "It’s the only set, so the match goes too." : undefined,
      confirmLabel: "Delete",
      destructive: true,
    });
    if (!ok) return;
    if (await call(`/api/admin/padel-sets/${set.id}`, { method: "DELETE" })) await refresh();
  }

  function setMatchLocal(matchId: number, fn: (m: MatchGroup) => MatchGroup | null) {
    setDetail((d) => ({
      ...d,
      matches: d.matches.flatMap((m) => {
        if (m.id !== matchId) return [m];
        const next = fn(m);
        return next ? [next] : [];
      }),
    }));
  }

  /** Show the set right away (faded until saved), then swap in the saved row. */
  async function addSet(match: MatchGroup, gamesWon: number, gamesLost: number, swaps: Swaps) {
    const last = match.sets[match.sets.length - 1];
    const temp: PadelRow = {
      ...last,
      id: --tempId.current,
      setNumber: last.setNumber + 1,
      teammateLeft: swaps.swapUs ? last.teammateRight : last.teammateLeft,
      teammateRight: swaps.swapUs ? last.teammateLeft : last.teammateRight,
      opponentLeft: swaps.swapThem ? last.opponentRight : last.opponentLeft,
      opponentRight: swaps.swapThem ? last.opponentLeft : last.opponentRight,
      gamesWon,
      gamesLost,
      videoUrl: defaults.videoUrl,
      notes: null,
    };
    setMatchLocal(match.id, (m) => ({ ...m, sets: [...m.sets, temp] }));
    const row = await call<PadelRow>("/api/admin/padel-sets", {
      method: "POST",
      body: JSON.stringify({ matchId: match.id, gamesWon, gamesLost, videoUrl: defaults.videoUrl, ...swaps }),
    });
    setMatchLocal(match.id, (m) => ({
      ...m,
      sets: row ? m.sets.map((s) => (s.id === temp.id ? { ...row, type: m.type } : s)) : m.sets.filter((s) => s.id !== temp.id),
    }));
    if (!row) toast(`Couldn’t save the ${gamesWon}–${gamesLost} set. Try again.`, { tone: "error" });
  }

  async function patchMatch(matchId: number, body: Record<string, unknown>) {
    if (body.type) {
      setDetail((d) => ({
        ...d,
        matches: d.matches.map((m) => (m.id === matchId ? { ...m, type: body.type as PadelMatchType } : m)),
      }));
    }
    await call(`/api/admin/padel/matches/${matchId}`, { method: "PATCH", body: JSON.stringify(body) });
    await refresh();
  }

  async function deleteMatch(matchId: number) {
    if (!(await confirm({ title: "Delete this match?", body: "All of its sets go too.", confirmLabel: "Delete match", destructive: true }))) return;
    if (await call(`/api/admin/padel/matches/${matchId}`, { method: "DELETE" })) await refresh();
  }

  /** Show the new match right away (faded until saved); on failure bring the draft back. */
  async function createMatch(d: Draft, gamesWon: number, gamesLost: number) {
    if (!isComplete(d.lineup)) return;
    const set = {
      gamesWon,
      gamesLost,
      venue: defaults.venue,
      format: defaults.format,
      courtNumber: defaults.courtNumber,
      videoUrl: defaults.videoUrl,
    };
    const id = --tempId.current;
    const temp: MatchGroup = {
      id,
      type: d.type,
      sets: [
        {
          id,
          date,
          matchId: id,
          setNumber: 1,
          ...lineupToColumns(d.lineup),
          ...set,
          notes: null,
          type: d.type,
        },
      ],
    };
    setDetail((x) => ({ ...x, matches: [...x.matches, temp] }));
    setDraft(null);
    const res = await call<{ matchId: number; type: PadelMatchType; set: PadelRow }>("/api/admin/padel/matches", {
      method: "POST",
      body: JSON.stringify({ date, type: d.type, lineup: d.lineup, set }),
    });
    setMatchLocal(id, () => (res ? { id: res.matchId, type: res.type, sets: [{ ...res.set, type: res.type }] } : null));
    if (!res) {
      setDraft(d);
      toast("Couldn’t save the match. Try again.", { tone: "error" });
    }
  }

  /**
   * Set (or clear) the day's shared video. Sets still on the old day video (or with none, when there was
   * none) follow it; a set with its own different video keeps it. New sets inherit it.
   */
  async function setDayVideo(next: string | null) {
    const from = defaults.videoUrl;
    if (next === from) return;
    setDefaults((d) => ({ ...d, videoUrl: next }));
    const before = detail;
    setDetail((d) => ({
      ...d,
      matches: d.matches.map((m) => ({ ...m, sets: m.sets.map((s) => (s.videoUrl === from ? { ...s, videoUrl: next } : s)) })),
    }));
    const res = await call<{ updated: number }>(`/api/admin/padel/days/${date}`, {
      method: "PATCH",
      body: JSON.stringify({ video: { from, to: next } }),
    });
    if (!res) {
      setDetail(before);
      setDefaults((d) => ({ ...d, videoUrl: from }));
      toast("Couldn’t update the video. Try again.", { tone: "error" });
    }
  }

  async function moveDay(to: string) {
    setEditingDay(false);
    if (!to || to === date) return;
    if (allSets.length > 0) {
      if (!(await confirm({ title: `Move all ${allSets.length} sets to ${formatDay(to, true)}?`, confirmLabel: "Move" }))) return;
      if (!(await call(`/api/admin/padel/days/${date}`, { method: "PATCH", body: JSON.stringify({ to }) }))) return;
    }
    router.replace(`/admin/padel/${to}`);
  }

  // ── New match helpers ──────────────────────────────────────────────────────

  function startDraft(lineup: DraftLineup) {
    setShowAddMatch(false);
    setDraft({ type: lastMatch?.type ?? "friendly", lineup });
  }

  function openAddMatch() {
    if (!lastMatch) startDraft({ mySide: "left" });
    else setShowAddMatch(true);
  }

  async function onPicked(p: PersonRef) {
    const target = picker;
    setPicker(null);
    if (!target) return;
    if (target.kind === "draft") {
      setDraft((d) => (d ? { ...d, lineup: { ...d.lineup, [target.slot]: p.id } } : d));
      // Put focus back on the slot just filled (after the sheet's own focus restore), so Tab moves to the next slot.
      requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-draft-slot="${target.slot}"]`)?.focus());
    } else if (p.id !== target.from) {
      await patchMatch(target.matchId, { replace: { from: target.from, to: p.id } });
    }
  }

  function addPerson(p: PersonRef) {
    setDetail((d) => ({ ...d, people: [...d.people, { ...p, lastDate: null, sets: 0, partnerSets: 0 }] }));
  }

  const draftExclude = draft ? [draft.lineup.partnerId, draft.lineup.opponentLeft, draft.lineup.opponentRight].filter((x): x is number => x != null) : [];

  return (
    <div className="min-h-screen bg-[var(--bg)]">
      <EditorHeader back="/admin?tab=Padel" backLabel="Padel" title="Log a day" right={<SaveStatus pending={pending} failed={failed} />} />
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-4 sm:py-6 flex flex-col gap-2.5 pb-32">

        {/* Day header: one summary line, tap to edit */}
        <section className={cardClass}>
          <div className="flex items-baseline justify-between gap-3">
            <h1 className="font-heading font-bold text-lg text-[var(--text)] tracking-tight">{formatDay(date, true)}</h1>
            {allSets.length > 0 && (
              <span className="font-mono text-xs shrink-0">
                <span className="text-[var(--success)]">{wins}W</span>
                <span className="text-[var(--text-muted)]"> – </span>
                <span className="text-[var(--warm)]">{allSets.length - wins}L</span>
                <span className="text-[var(--text-muted)]"> · {matches.length}M</span>
              </span>
            )}
          </div>
          <button
            onClick={() => setEditingDay((o) => !o)}
            className="mt-0.5 w-full flex items-center gap-2 text-left text-xs text-[var(--text-muted)] min-h-7"
          >
            <span className="truncate flex-1">
              {[
                defaults.venue ?? "No venue",
                defaults.format,
                defaults.courtNumber ? `Ct ${defaults.courtNumber}` : null,
                defaults.videoUrl ? "▶ Video" : null,
              ]
                .filter(Boolean)
                .join(" · ")}
            </span>
            <span className="text-[var(--accent)] shrink-0">{editingDay ? "Done" : "Edit"}</span>
          </button>

          {editingDay && (
            <div className="grid grid-cols-2 gap-2 mt-2">
              <input
                type="date"
                aria-label="Date"
                defaultValue={date}
                onBlur={(e) => moveDay(e.target.value)}
                className={`${smallInput} col-span-2`}
              />
              <input
                list="padel-venues"
                aria-label="Venue"
                key={`venue-${defaults.venue}`}
                defaultValue={defaults.venue ?? ""}
                onBlur={(e) => setDefaults((d) => ({ ...d, venue: e.target.value.trim() || null }))}
                className={`${smallInput} col-span-2`}
                placeholder="Venue"
              />
              <select
                aria-label="Format"
                value={defaults.format ?? ""}
                onChange={(e) => setDefaults((d) => ({ ...d, format: e.target.value || null }))}
                className={smallInput}
              >
                <option value="">Format —</option>
                {detail.formats.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
              <input
                aria-label="Court"
                key={`court-${defaults.courtNumber}`}
                defaultValue={defaults.courtNumber ?? ""}
                onBlur={(e) => setDefaults((d) => ({ ...d, courtNumber: e.target.value.trim() || null }))}
                className={smallInput}
                placeholder="Court"
              />
              <p className="col-span-2 text-[11px] text-[var(--text-muted)]">
                Defaults for new matches. Each set keeps its own venue, format and court.
              </p>
              <input
                type="url"
                inputMode="url"
                aria-label="Video for all sets"
                key={`video-${defaults.videoUrl}`}
                defaultValue={defaults.videoUrl ?? ""}
                onBlur={(e) => setDayVideo(e.target.value.trim() || null)}
                className={`${smallInput} col-span-2 mt-1`}
                placeholder="Video for all sets (e.g. YouTube link)"
              />
              <p className="col-span-2 text-[11px] text-[var(--text-muted)]">
                Every set without its own video gets this one, new sets too. Change or remove it for one set from
                that set.
              </p>
            </div>
          )}
          <datalist id="padel-venues">
            {detail.venues.map((v) => (
              <option key={v} value={v} />
            ))}
          </datalist>
        </section>

        {matches.map((m, i) => (
          <MatchCard
            key={m.id}
            match={m}
            index={i}
            nameOf={nameOf}
            formats={detail.formats}
            dayVideo={defaults.videoUrl}
            onType={(type) => patchMatch(m.id, { type })}
            onSwapSides={() => patchMatch(m.id, { swapSides: true })}
            onSwapOpponents={() => patchMatch(m.id, { swapOpponents: true })}
            onPickSlot={(from, title) => setPicker({ kind: "match", matchId: m.id, from, title })}
            onDelete={() => deleteMatch(m.id)}
            onAddSet={(w, l, swaps) => addSet(m, w, l, swaps)}
            onPatchSet={patchSet}
            onSwapSet={swapSet}
            onDeleteSet={(s) => deleteSet(s, m.sets.length === 1)}
          />
        ))}

        {draft && (
          <section className={`${cardClass} border-dashed border-[var(--accent)]/50`}>
            <div className="flex items-center gap-2 mb-2">
              <span className="font-mono text-[11px] text-[var(--text-muted)]">M{matches.length + 1}</span>
              <span className="text-[11px] text-[var(--accent)]">new</span>
              <span className="flex-1" />
              <TypeToggle value={draft.type} onChange={(type) => setDraft({ ...draft, type })} />
            </div>
            <CourtLineup
              draft
              lineup={draft.lineup}
              nameOf={nameOf}
              onSlot={(slot, _id, title) => setPicker({ kind: "draft", slot, title })}
              onSwapSides={() => setDraft({ ...draft, lineup: { ...draft.lineup, mySide: draft.lineup.mySide === "left" ? "right" : "left" } })}
              onSwapOpponents={() =>
                setDraft({
                  ...draft,
                  lineup: { ...draft.lineup, opponentLeft: draft.lineup.opponentRight, opponentRight: draft.lineup.opponentLeft },
                })
              }
            />
            <div className="mt-2">
              {isComplete(draft.lineup) ? (
                <ScorePicker onPick={(w, l) => createMatch(draft, w, l)} />
              ) : (
                <p className="text-xs text-[var(--text-muted)]">Pick the players, then tap set 1&apos;s score to save.</p>
              )}
            </div>
            <button onClick={() => setDraft(null)} className="mt-1 text-xs text-[var(--text-muted)] hover:text-[var(--text)] min-h-8">
              Discard
            </button>
          </section>
        )}

        {!draft && (
          <button onClick={openAddMatch} className={`${primaryBtn} w-full`}>
            + {matches.length ? "Match" : "First match"}
          </button>
        )}
      </div>

      {showAddMatch && lastMatch && (
        <AddMatchSheet last={lastOf(lastMatch)} nameOf={nameOf} onClose={() => setShowAddMatch(false)} onStart={startDraft} />
      )}

      {picker && (
        <PlayerPicker
          title={picker.title}
          people={detail.people}
          exclude={picker.kind === "draft" ? draftExclude : []}
          inMatch={picker.kind === "match" ? matchPeople(matches.find((m) => m.id === picker.matchId)) : []}
          onClose={() => setPicker(null)}
          onPick={onPicked}
          onCreated={(p) => {
            addPerson(p);
            onPicked(p);
          }}
        />
      )}
    </div>
  );
}

function lastOf(m: MatchGroup): Lineup {
  return lineupOf(m.sets[m.sets.length - 1]);
}

function matchPeople(m: MatchGroup | undefined): number[] {
  if (!m) return [];
  const l = lastOf(m);
  return [l.partnerId, l.opponentLeft, l.opponentRight];
}

// ── Match card ───────────────────────────────────────────────────────────────

function MatchCard({
  match,
  index,
  nameOf,
  formats,
  dayVideo,
  onType,
  onSwapSides,
  onSwapOpponents,
  onPickSlot,
  onDelete,
  onAddSet,
  onPatchSet,
  onSwapSet,
  onDeleteSet,
}: {
  match: MatchGroup;
  index: number;
  nameOf: (id: number | undefined) => string | undefined;
  formats: string[];
  dayVideo: string | null;
  onType: (t: PadelMatchType) => void;
  onSwapSides: () => void;
  onSwapOpponents: () => void;
  onPickSlot: (from: number, title: string) => void;
  onDelete: () => void;
  onAddSet: (w: number, l: number, swaps: Swaps) => void;
  onPatchSet: (s: PadelRow, patch: SetPatch) => void;
  onSwapSet: (s: PadelRow, swaps: Partial<Swaps>) => void;
  onDeleteSet: (s: PadelRow) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [swaps, setSwaps] = useState<Swaps>({ swapUs: false, swapThem: false });
  const [openSet, setOpenSet] = useState<number | null>(null);
  const [menu, setMenu] = useState(false);
  const lineup = lastOf(match);
  const varies = match.sets.some((s) => {
    const l = lineupOf(s);
    return l.mySide !== lineup.mySide || l.opponentLeft !== lineup.opponentLeft;
  });
  const wins = match.sets.filter((s) => s.gamesWon > s.gamesLost).length;
  const showCourt = new Set(match.sets.map((s) => s.courtNumber)).size > 1;
  const selected = match.sets.find((s) => s.id === openSet);
  const matchSaving = match.id < 0; // created optimistically, not saved yet

  return (
    <section className={`${cardClass} ${matchSaving ? "opacity-60 pointer-events-none" : ""}`} aria-busy={matchSaving}>
      <div className="flex items-center gap-2 mb-2">
        <span className="font-mono text-[11px] text-[var(--text-muted)]">M{index + 1}</span>
        <span className="font-mono text-[11px] text-[var(--text-muted)]">
          {wins}–{match.sets.length - wins}
        </span>
        <span className="flex-1" />
        <TypeToggle value={match.type} onChange={onType} />
        <button
          onClick={() => setMenu((m) => !m)}
          aria-label="Match options"
          className={`w-8 h-8 rounded-[8px] text-[var(--text-muted)] transition-colors ${menu ? "bg-[var(--surface-alt)]" : "hover:bg-[var(--surface-alt)]"}`}
        >
          ⋯
        </button>
      </div>
      {menu && (
        <div className="flex justify-end mb-2 -mt-1">
          <button onClick={onDelete} className="text-xs text-red-500/80 hover:text-red-500 min-h-8 px-2">
            Delete match
          </button>
        </div>
      )}

      <CourtLineup
        lineup={lineup}
        nameOf={nameOf}
        onSlot={(_slot, id, title) => id != null && onPickSlot(id, title)}
        onSwapSides={onSwapSides}
        onSwapOpponents={onSwapOpponents}
      />
      {varies && <p className="text-[11px] text-[var(--text-muted)] mt-1">Sides differ by set; shown as the last set.</p>}

      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        {match.sets.map((s) => {
          const won = s.gamesWon > s.gamesLost;
          const active = openSet === s.id;
          const saving = s.id < 0;
          return (
            <button
              key={s.id}
              disabled={saving}
              onClick={() => {
                setAdding(false);
                setOpenSet(active ? null : s.id);
              }}
              aria-label={`Set ${s.setNumber}: ${s.gamesWon}–${s.gamesLost}`}
              className={`inline-flex items-center gap-1 h-9 px-2.5 rounded-[10px] border font-mono text-sm transition-colors duration-200 ${
                won
                  ? "text-[var(--success)] border-[var(--success)]/30 bg-[var(--success)]/5"
                  : "text-[var(--warm)] border-[var(--warm)]/30 bg-[var(--warm)]/5"
              } ${active ? "ring-2 ring-[var(--accent)]/40" : ""} ${saving ? "opacity-60" : ""}`}
            >
              {s.gamesWon}–{s.gamesLost}
              {saving && <Spinner />}
              {showCourt && s.courtNumber && <span className="text-[10px] text-[var(--text-muted)]">c{s.courtNumber}</span>}
              {s.videoUrl && <span className="text-[10px] text-[var(--accent)]">▶</span>}
            </button>
          );
        })}
        {!adding && (
          <button
            onClick={() => {
              setOpenSet(null);
              setSwaps({ swapUs: false, swapThem: false });
              setAdding(true);
            }}
            className="h-9 px-3 rounded-[10px] border border-dashed border-[var(--border)] text-xs text-[var(--text-muted)] hover:text-[var(--accent)] hover:border-[var(--accent)] transition-colors"
          >
            + Set
          </button>
        )}
      </div>

      {adding && (
        <div className="mt-2 flex flex-col gap-2">
          <SidesRow
            lineup={applySwaps(lineup, swaps)}
            nameOf={nameOf}
            us={{ on: swaps.swapUs, label: "We switched", onClick: () => setSwaps((x) => ({ ...x, swapUs: !x.swapUs })) }}
            them={{ on: swaps.swapThem, label: "They switched", onClick: () => setSwaps((x) => ({ ...x, swapThem: !x.swapThem })) }}
          />
          <ScorePicker
            onPick={(w, l) => {
              setAdding(false);
              onAddSet(w, l, swaps);
            }}
            onCancel={() => setAdding(false)}
          />
        </div>
      )}

      {selected && (
        <SetDetail
          key={selected.id}
          set={selected}
          formats={formats}
          dayVideo={dayVideo}
          nameOf={nameOf}
          onSwap={(sw) => onSwapSet(selected, sw)}
          onPatch={(p) => onPatchSet(selected, p)}
          onDelete={() => {
            setOpenSet(null);
            onDeleteSet(selected);
          }}
          onClose={() => setOpenSet(null)}
        />
      )}
    </section>
  );
}

function TypeToggle({ value, onChange }: { value: PadelMatchType; onChange: (t: PadelMatchType) => void }) {
  const comp = value === "competitive";
  return (
    <button
      onClick={() => onChange(comp ? "friendly" : "competitive")}
      title="Tap to switch friendly / competitive"
      className={`h-7 px-2.5 rounded-full text-[11px] font-medium border transition-colors duration-200 ${
        comp
          ? "border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]"
          : "border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]"
      }`}
    >
      {comp ? "Competitive" : "Friendly"}
    </button>
  );
}

/** Two slim rows: opponents ("vs") over us ("w/"), each as Left | Right. */
function CourtLineup({
  draft,
  lineup,
  nameOf,
  onSlot,
  onSwapSides,
  onSwapOpponents,
}: {
  draft?: boolean;
  lineup: DraftLineup;
  nameOf: (id: number | undefined) => string | undefined;
  onSlot: (slot: Slot, current: number | undefined, title: string) => void;
  onSwapSides: () => void;
  onSwapOpponents: () => void;
}) {
  const me = <Pill me label="You" side={lineup.mySide} />;
  const partnerSide = lineup.mySide === "left" ? "right" : "left";
  const partner = (
    <Pill side={partnerSide} slot={draft ? "partnerId" : undefined} label={nameOf(lineup.partnerId)} onClick={() => onSlot("partnerId", lineup.partnerId, "Partner")} />
  );
  const rowLabel = "w-6 shrink-0 text-[10px] uppercase tracking-wide text-[var(--text-muted)] text-center";
  return (
    <div className="rounded-[12px] bg-[var(--surface-alt)] p-1 flex flex-col gap-1">
      <div className="flex items-center gap-1">
        <span className={rowLabel}>vs</span>
        <Pill side="left" slot={draft ? "opponentLeft" : undefined} label={nameOf(lineup.opponentLeft)} onClick={() => onSlot("opponentLeft", lineup.opponentLeft, "Opponent, left")} />
        <Pill side="right" slot={draft ? "opponentRight" : undefined} label={nameOf(lineup.opponentRight)} onClick={() => onSlot("opponentRight", lineup.opponentRight, "Opponent, right")} />
        <SwapButton onClick={onSwapOpponents} label={draft ? "Swap opponents' sides" : "Swap opponents' sides in every set"} />
      </div>
      <div className="flex items-center gap-1">
        <span className={rowLabel}>w/</span>
        {lineup.mySide === "left" ? me : partner}
        {lineup.mySide === "left" ? partner : me}
        <SwapButton onClick={onSwapSides} label={draft ? "Swap sides with partner" : "Swap sides with partner in every set"} />
      </div>
    </div>
  );
}

function Pill({ side, label, me, slot, onClick }: { side: "left" | "right"; label?: string; me?: boolean; slot?: Slot; onClick?: () => void }) {
  const base =
    "flex-1 min-w-0 h-9 rounded-[9px] px-2.5 text-sm truncate text-left transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40";
  const tag = <span className="text-[10px] opacity-60 mr-1">{side === "left" ? "L" : "R"}</span>;
  if (me) {
    return (
      <span className={`${base} bg-[var(--accent)] text-white font-medium leading-9`}>
        {tag}
        {label}
      </span>
    );
  }
  return (
    <button
      onClick={onClick}
      data-draft-slot={slot}
      className={`${base} ${
        label
          ? "bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)]"
          : "border border-dashed border-[var(--accent)]/60 text-[var(--accent)] hover:bg-[var(--surface)]"
      }`}
    >
      {tag}
      {label ?? "Pick"}
    </button>
  );
}

function SwapButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      tabIndex={-1} // keep Tab moving slot to slot; still clickable
      className="w-8 h-9 shrink-0 rounded-[9px] text-sm text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--surface)] transition-colors duration-200"
    >
      ⇄
    </button>
  );
}

// ── Sets ─────────────────────────────────────────────────────────────────────

function SetDetail({
  set,
  formats,
  dayVideo,
  nameOf,
  onSwap,
  onPatch,
  onDelete,
  onClose,
}: {
  set: PadelRow;
  formats: string[];
  dayVideo: string | null;
  nameOf: (id: number | undefined) => string | undefined;
  onSwap: (swaps: Partial<Swaps>) => void;
  onPatch: (p: SetPatch) => void;
  onDelete: () => void;
  onClose: () => void;
}) {
  // Uncontrolled inputs: each is keyed on its saved value (key={...}) so a server change resyncs it.
  const text = (k: "courtNumber" | "videoUrl" | "venue" | "notes") => ({
    defaultValue: set[k] ?? "",
    onBlur: (e: React.FocusEvent<HTMLInputElement>) => {
      const v = e.target.value.trim() || null;
      if (v !== set[k]) onPatch({ [k]: v });
    },
  });

  return (
    <div className="mt-2 rounded-[12px] border border-[var(--border)] p-2 flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <span className="font-mono text-[11px] text-[var(--text-muted)]">Set {set.setNumber}</span>
        <button onClick={onClose} className="text-xs text-[var(--text-muted)] hover:text-[var(--text)] min-h-7 px-1">
          Done
        </button>
      </div>
      <ScorePicker current={[set.gamesWon, set.gamesLost]} onPick={(w, l) => onPatch({ gamesWon: w, gamesLost: l })} />
      <SidesRow
        lineup={lineupOf(set)}
        nameOf={nameOf}
        us={{ label: "Switch us", onClick: () => onSwap({ swapUs: true }) }}
        them={{ label: "Switch them", onClick: () => onSwap({ swapThem: true }) }}
      />
      <div className="grid grid-cols-[4.5rem_1fr] gap-1.5">
        <input aria-label="Court" placeholder="Court" className={smallInput} key={`courtNumber-${set.courtNumber}`} {...text("courtNumber")} />
        <input type="url" inputMode="url" aria-label="Video URL" placeholder="Video URL" className={smallInput} key={`videoUrl-${set.videoUrl}`} {...text("videoUrl")} />
        {/* Venue + format get their own row: side by side from sm up, stacked on phones. */}
        <div className="col-span-2 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
          <input list="padel-venues" aria-label="Venue" placeholder="Venue" className={smallInput} key={`venue-${set.venue}`} {...text("venue")} />
          <select
            aria-label="Format"
            value={set.format ?? ""}
            onChange={(e) => onPatch({ format: e.target.value || null })}
            className={smallInput}
          >
            <option value="">Format —</option>
            {[...new Set([...(set.format ? [set.format] : []), ...formats])].map((f) => (
              <option key={f} value={f}>
                {f}
              </option>
            ))}
          </select>
        </div>
        <input aria-label="Notes" placeholder="Notes" className={`${smallInput} col-span-2`} key={`notes-${set.notes}`} {...text("notes")} />
      </div>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          {set.videoUrl ? (
            <>
              <a href={set.videoUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-[var(--accent)] hover:underline min-h-7 inline-flex items-center">
                ▶ Open video
              </a>
              <button onClick={() => onPatch({ videoUrl: null })} className="text-xs text-[var(--text-muted)] hover:text-[var(--text)] min-h-7 px-1">
                Remove video
              </button>
            </>
          ) : dayVideo ? (
            <button onClick={() => onPatch({ videoUrl: dayVideo })} className="text-xs text-[var(--accent)] hover:underline min-h-7 px-1">
              + Day video
            </button>
          ) : null}
        </div>
        <button onClick={onDelete} className="text-xs text-[var(--text-muted)] hover:text-red-500 min-h-7 px-1">
          Delete set
        </button>
      </div>
    </div>
  );
}

/** Common final scores as chips, plus steppers for anything else (e.g. an unfinished 5–4). */
function applySwaps(l: Lineup, { swapUs, swapThem }: Swaps): Lineup {
  return {
    mySide: swapUs ? (l.mySide === "left" ? "right" : "left") : l.mySide,
    partnerId: l.partnerId,
    opponentLeft: swapThem ? l.opponentRight : l.opponentLeft,
    opponentRight: swapThem ? l.opponentLeft : l.opponentRight,
  };
}

type SideToggle = { label: string; on?: boolean; onClick: () => void };

/** One set's sides as text ("vs L A · R B" over "w/ L You · R P"), with a ⇄ action per team. */
function SidesRow({
  lineup,
  nameOf,
  us,
  them,
}: {
  lineup: Lineup;
  nameOf: (id: number | undefined) => string | undefined;
  us: SideToggle;
  them: SideToggle;
}) {
  const partner = nameOf(lineup.partnerId) ?? "?";
  const [ourLeft, ourRight] = lineup.mySide === "left" ? ["You", partner] : [partner, "You"];
  const row = (tag: string, left: string, right: string, t: SideToggle) => (
    <div className="flex items-center gap-2">
      <span className="w-6 shrink-0 text-[10px] uppercase tracking-wide text-[var(--text-muted)] text-center">{tag}</span>
      <span className="flex-1 min-w-0 truncate text-xs text-[var(--text)]">
        <span className="text-[10px] text-[var(--text-muted)]">L </span>
        {left}
        <span className="text-[var(--text-muted)]"> · </span>
        <span className="text-[10px] text-[var(--text-muted)]">R </span>
        {right}
      </span>
      <button
        type="button"
        onClick={t.onClick}
        aria-pressed={t.on}
        className={`shrink-0 h-8 px-2.5 rounded-[8px] border text-[11px] font-medium transition-colors duration-200 ${
          t.on
            ? "border-[var(--accent)] bg-[var(--accent)]/10 text-[var(--accent)]"
            : "border-[var(--border)] text-[var(--text-muted)] hover:text-[var(--text)]"
        }`}
      >
        ⇄ {t.label}
      </button>
    </div>
  );
  return (
    <div className="rounded-[10px] bg-[var(--surface-alt)] px-1 py-1 flex flex-col gap-1">
      {row("vs", nameOf(lineup.opponentLeft) ?? "?", nameOf(lineup.opponentRight) ?? "?", them)}
      {row("w/", ourLeft, ourRight, us)}
    </div>
  );
}

function ScorePicker({
  current,
  onPick,
  onCancel,
}: {
  current?: [number, number];
  onPick: (won: number, lost: number) => void;
  onCancel?: () => void;
}) {
  const [other, setOther] = useState(false);
  const [w, setW] = useState(current?.[0] ?? 0);
  const [l, setL] = useState(current?.[1] ?? 0);
  const isCurrent = (a: number, b: number) => current?.[0] === a && current?.[1] === b;

  const chip = (a: number, b: number, won: boolean) => (
    <button
      key={`${a}-${b}`}
      onClick={() => onPick(a, b)}
      className={`font-mono text-xs h-8 rounded-[8px] border transition-colors duration-200 ${
        isCurrent(a, b)
          ? won
            ? "bg-[var(--success)] text-white border-[var(--success)]"
            : "bg-[var(--warm)] text-white border-[var(--warm)]"
          : won
            ? "text-[var(--success)] border-[var(--success)]/30 hover:bg-[var(--success)]/10"
            : "text-[var(--warm)] border-[var(--warm)]/30 hover:bg-[var(--warm)]/10"
      }`}
    >
      {a}–{b}
    </button>
  );

  return (
    <div className="flex flex-col gap-1">
      <div className="grid grid-cols-7 gap-1">{WIN_SCORES.map(([a, b]) => chip(a, b, true))}</div>
      <div className="grid grid-cols-7 gap-1">{LOSS_SCORES.map(([a, b]) => chip(a, b, false))}</div>
      {other ? (
        <div className="flex items-center gap-2 flex-wrap">
          <Stepper label="Us" value={w} onChange={setW} />
          <Stepper label="Them" value={l} onChange={setL} />
          <button onClick={() => onPick(w, l)} disabled={w === l && w === 0} className={`${primaryBtn} !min-h-8 !px-3 !text-xs`}>
            Save {w}–{l}
          </button>
        </div>
      ) : (
        <div className="flex items-center gap-3">
          <button onClick={() => setOther(true)} className="text-xs text-[var(--accent)] hover:underline min-h-7">
            Other score…
          </button>
          {onCancel && (
            <button onClick={onCancel} className="text-xs text-[var(--text-muted)] hover:text-[var(--text)] min-h-7">
              Cancel
            </button>
          )}
        </div>
      )}
    </div>
  );
}

function Stepper({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const btn = "w-8 h-8 rounded-[8px] bg-[var(--surface-alt)] text-[var(--text)] hover:bg-[var(--border)] transition-colors";
  return (
    <div className="flex items-center gap-1">
      <span className="text-[11px] text-[var(--text-muted)] w-8">{label}</span>
      <button onClick={() => onChange(Math.max(0, value - 1))} className={btn} aria-label={`${label} minus`}>
        −
      </button>
      <span className="font-mono text-sm w-5 text-center">{value}</span>
      <button onClick={() => onChange(Math.min(30, value + 1))} className={btn} aria-label={`${label} plus`}>
        +
      </button>
    </div>
  );
}

// ── Sheets ───────────────────────────────────────────────────────────────────

function AddMatchSheet({
  last,
  nameOf,
  onClose,
  onStart,
}: {
  last: Lineup;
  nameOf: (id: number | undefined) => string | undefined;
  onClose: () => void;
  onStart: (l: DraftLineup) => void;
}) {
  const { mySide, partnerId: p, opponentLeft: a, opponentRight: b } = last;
  const options: { title: string; hint: string; lineup: DraftLineup }[] = [
    {
      title: `Partner with ${nameOf(a)}`,
      hint: `vs ${nameOf(p)} & ${nameOf(b)}`,
      lineup: { mySide, partnerId: a, opponentLeft: p, opponentRight: b },
    },
    {
      title: `Partner with ${nameOf(b)}`,
      hint: `vs ${nameOf(a)} & ${nameOf(p)}`,
      lineup: { mySide, partnerId: b, opponentLeft: a, opponentRight: p },
    },
    {
      title: "Same opponents, new partner",
      hint: `vs ${nameOf(a)} & ${nameOf(b)}`,
      lineup: { mySide, opponentLeft: a, opponentRight: b },
    },
    {
      title: `Keep ${nameOf(p)}, new opponents`,
      hint: "Pick two opponents",
      lineup: { mySide, partnerId: p },
    },
    { title: "New lineup", hint: "Pick everyone", lineup: { mySide } },
  ];

  return (
    <Sheet title="Next match" onClose={onClose}>
      <p className="text-xs text-[var(--text-muted)] mb-3">
        A partner change is a new match. Same four people, even if anyone switched sides? That&apos;s the same match: use
        &ldquo;+ Set&rdquo; on it and tap ⇄.
      </p>
      <ul className="flex flex-col gap-2">
        {options.map((o, i) => (
          <li key={o.title}>
            <button
              onClick={() => onStart(o.lineup)}
              className={`w-full text-left rounded-[14px] border px-4 py-3 transition-colors duration-200 hover:border-[var(--accent)] ${
                i < 2 ? "border-[var(--accent)]/30 bg-[var(--accent)]/5" : "border-[var(--border)]"
              }`}
            >
              <span className="block text-sm font-medium text-[var(--text)]">
                {i < 2 && <span className="text-[var(--accent)] mr-1.5">↻</span>}
                {o.title}
              </span>
              <span className="block text-xs text-[var(--text-muted)] mt-0.5">{o.hint}</span>
            </button>
          </li>
        ))}
      </ul>
    </Sheet>
  );
}

function PlayerPicker({
  title,
  people,
  exclude,
  inMatch,
  onClose,
  onPick,
  onCreated,
}: {
  title: string;
  people: PickerPerson[];
  exclude: number[];
  inMatch: number[];
  onClose: () => void;
  onPick: (p: PersonRef) => void;
  onCreated: (p: PersonRef) => void;
}) {
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState<{ name: string; nickname: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Most recent co-players first; the same order is used before and while typing.
  const list = useMemo(
    () =>
      people
        .filter((p) => !exclude.includes(p.id))
        .sort((x, y) => (y.lastDate ?? "").localeCompare(x.lastDate ?? "") || y.sets - x.sets || x.name.localeCompare(y.name)),
    [people, exclude],
  );

  async function create() {
    if (!creating?.name.trim()) return;
    setSaving(true);
    setError(null);
    const res = await fetch("/api/admin/persons", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(creating),
    });
    setSaving(false);
    if (!res.ok) {
      setError("Couldn't add. Try again.");
      return;
    }
    const p = await res.json();
    onCreated({ id: p.id, name: p.name, nickname: p.nickname, imageUrl: p.imageUrl });
  }

  return (
    <Sheet
      title={creating ? "New person" : title}
      onClose={onClose}
      footer={
        creating ? (
          <div className="flex gap-2">
            <button type="button" onClick={() => setCreating(null)} className={secondaryBtn}>
              Back
            </button>
            <button type="submit" form="padel-new-person" disabled={saving || !creating.name.trim()} className={`${primaryBtn} flex-1`}>
              {saving && <Spinner light />}
              Add &amp; pick
            </button>
          </div>
        ) : undefined
      }
    >
      {creating ? (
        <form
          id="padel-new-person"
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            create();
          }}
        >
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Name</span>
            <input
              autoFocus
              value={creating.name}
              onChange={(e) => setCreating({ ...creating, name: e.target.value })}
              className={inputClass}
              required
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Nickname (optional)</span>
            <input
              value={creating.nickname}
              onChange={(e) => setCreating({ ...creating, nickname: e.target.value })}
              className={inputClass}
            />
          </label>
          {error && <p className="text-xs text-red-500">{error}</p>}
        </form>
      ) : (
        <div className="flex flex-col gap-2">
          <Combobox
            items={list}
            suggestions={list}
            max={60}
            itemKey={(p) => p.id}
            itemText={(p) => `${p.name} ${p.nickname ?? ""}`}
            onQueryChange={setQuery}
            renderItem={(p) => (
              <span className="px-2.5 py-2.5 flex items-center justify-between gap-3">
                <span className="min-w-0">
                  <span className="block text-sm text-[var(--text)] truncate">
                    {p.nickname || p.name}
                    {p.nickname && <span className="text-[var(--text-muted)]"> · {p.name}</span>}
                  </span>
                  <span className="block text-xs text-[var(--text-muted)]">
                    {inMatch.includes(p.id)
                      ? "In this match: picking swaps places"
                      : p.partnerSets > 0
                        ? `${p.partnerSets} ${p.partnerSets === 1 ? "set" : "sets"} together · ${p.sets} total`
                        : p.sets > 0
                          ? `${p.sets} ${p.sets === 1 ? "set" : "sets"}, all as opponent`
                          : "Hasn't played yet"}
                  </span>
                </span>
                <span className="text-[11px] font-mono text-[var(--text-muted)] shrink-0">{p.lastDate ? formatDay(p.lastDate) : ""}</span>
              </span>
            )}
            onPick={(p) => onPick(p)}
            placeholder="Search name or nickname…"
            label="Search player"
            emptyText="No matches."
            inline
            autoFocus
          />
          <button
            type="button"
            onClick={() => setCreating({ name: query.trim(), nickname: "" })}
            className="self-start text-sm font-medium text-[var(--accent)] hover:underline min-h-9"
          >
            + New person{query.trim() ? ` “${query.trim()}”` : ""}
          </button>
        </div>
      )}
    </Sheet>
  );
}
