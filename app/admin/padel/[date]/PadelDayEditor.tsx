"use client";

import { useCallback, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { PadelMatchType } from "@/lib/schema";
import {
  MY_PERSON_ID,
  displayName,
  lineupOf,
  type Lineup,
  type MatchGroup,
  type PadelRow,
  type PersonRef,
} from "@/lib/padel-core";
import type { DayDefaults, PadelDayDetail, PickerPerson } from "@/lib/padel";
import {
  SaveStatus,
  Sheet,
  formatDay,
  inputClass,
  labelClass,
  primaryBtn,
  secondaryBtn,
} from "@/app/admin/ui";

type Slot = "partnerId" | "opponentLeft" | "opponentRight";
type DraftLineup = { mySide: "left" | "right"; partnerId?: number; opponentLeft?: number; opponentRight?: number };
type Draft = { type: PadelMatchType; lineup: DraftLineup };
type SetPatch = Partial<Pick<PadelRow, "gamesWon" | "gamesLost" | "courtNumber" | "videoUrl" | "venue" | "format" | "notes">>;
type PickerTarget = { kind: "match"; matchId: number; from: number; title: string } | { kind: "draft"; slot: Slot; title: string };

const WIN_SCORES: [number, number][] = [
  [6, 0], [6, 1], [6, 2], [6, 3], [6, 4], [7, 5], [7, 6],
];
const LOSS_SCORES: [number, number][] = WIN_SCORES.map(([a, b]) => [b, a]);

const cardClass = "bg-[var(--surface)] rounded-[20px] border border-[var(--border)] p-4 sm:p-5";

function isComplete(l: DraftLineup): l is Lineup {
  return l.partnerId != null && l.opponentLeft != null && l.opponentRight != null;
}

export default function PadelDayEditor({ initial }: { initial: PadelDayDetail }) {
  const router = useRouter();
  const [detail, setDetail] = useState(initial);
  const [defaults, setDefaults] = useState<DayDefaults>(initial.defaults);
  const [pending, setPending] = useState(0);
  const [failed, setFailed] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [picker, setPicker] = useState<PickerTarget | null>(null);
  const [showAddMatch, setShowAddMatch] = useState(false);
  const [editingDate, setEditingDate] = useState(false);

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

  async function patchSet(set: PadelRow, patch: SetPatch) {
    updateSetLocal(set.id, patch);
    const row = await call<PadelRow>(`/api/admin/padel-sets/${set.id}`, { method: "PATCH", body: JSON.stringify(patch) });
    updateSetLocal(set.id, row ? { ...row, type: set.type } : set);
  }

  async function deleteSet(set: PadelRow, isLast: boolean) {
    if (!confirm(isLast ? "Delete this set? It's the only set, so the match goes too." : "Delete this set?")) return;
    if (await call(`/api/admin/padel-sets/${set.id}`, { method: "DELETE" })) await refresh();
  }

  async function addSet(match: MatchGroup, gamesWon: number, gamesLost: number) {
    if (await call("/api/admin/padel-sets", { method: "POST", body: JSON.stringify({ matchId: match.id, gamesWon, gamesLost }) })) {
      await refresh();
    }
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
    if (!confirm("Delete this match and all its sets?")) return;
    if (await call(`/api/admin/padel/matches/${matchId}`, { method: "DELETE" })) await refresh();
  }

  async function createMatch(d: Draft, gamesWon: number, gamesLost: number) {
    if (!isComplete(d.lineup)) return;
    const res = await call("/api/admin/padel/matches", {
      method: "POST",
      body: JSON.stringify({
        date,
        type: d.type,
        lineup: d.lineup,
        set: { gamesWon, gamesLost, venue: defaults.venue, format: defaults.format, courtNumber: defaults.courtNumber },
      }),
    });
    if (res) {
      setDraft(null);
      await refresh();
    }
  }

  async function moveDay(to: string) {
    setEditingDate(false);
    if (!to || to === date) return;
    if (allSets.length > 0) {
      if (!confirm(`Move all ${allSets.length} sets to ${formatDay(to, true)}?`)) return;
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
      <div className="max-w-2xl mx-auto px-4 sm:px-6 py-5 sm:py-8 flex flex-col gap-4 pb-32">
        <div className="flex items-center justify-between gap-3">
          <Link href="/admin?tab=Padel" className="text-sm text-[var(--text-muted)] hover:text-[var(--text)] whitespace-nowrap">
            ← Padel days
          </Link>
          <SaveStatus pending={pending} failed={failed} />
        </div>

        {/* Day header */}
        <section className={cardClass}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              {editingDate ? (
                <input
                  type="date"
                  autoFocus
                  defaultValue={date}
                  onBlur={(e) => moveDay(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
                  className={inputClass}
                />
              ) : (
                <button onClick={() => setEditingDate(true)} className="text-left group">
                  <h1 className="font-heading font-bold text-xl text-[var(--text)] tracking-tight">{formatDay(date, true)}</h1>
                  <span className="text-xs text-[var(--text-muted)] group-hover:text-[var(--accent)]">Change date</span>
                </button>
              )}
            </div>
            {allSets.length > 0 && (
              <div className="text-right shrink-0">
                <p className="font-mono text-sm">
                  <span className="text-[var(--success)]">{wins}W</span>
                  <span className="text-[var(--text-muted)]"> – </span>
                  <span className="text-[var(--warm)]">{allSets.length - wins}L</span>
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {matches.length} {matches.length === 1 ? "match" : "matches"} · {allSets.length} sets
                </p>
              </div>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3 mt-4">
            <label className="flex flex-col gap-1 col-span-2">
              <span className={labelClass}>Venue</span>
              <input
                list="padel-venues"
                key={`venue-${defaults.venue}`}
                defaultValue={defaults.venue ?? ""}
                onBlur={(e) => setDefaults((d) => ({ ...d, venue: e.target.value.trim() || null }))}
                className={inputClass}
                placeholder="Where"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className={labelClass}>Format</span>
              <select
                value={defaults.format ?? ""}
                onChange={(e) => setDefaults((d) => ({ ...d, format: e.target.value || null }))}
                className={inputClass}
              >
                <option value="">—</option>
                {detail.formats.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className={labelClass}>Court</span>
              <input
                key={`court-${defaults.courtNumber}`}
                defaultValue={defaults.courtNumber ?? ""}
                onBlur={(e) => setDefaults((d) => ({ ...d, courtNumber: e.target.value.trim() || null }))}
                className={inputClass}
                placeholder="e.g. 2"
              />
            </label>
            <p className="col-span-2 text-[11px] text-[var(--text-muted)]">
              Used for new matches. Each set keeps its own venue, format and court.
            </p>
          </div>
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
            onType={(type) => patchMatch(m.id, { type })}
            onSwapSides={() => patchMatch(m.id, { swapSides: true })}
            onSwapOpponents={() => patchMatch(m.id, { swapOpponents: true })}
            onPickSlot={(from, title) => setPicker({ kind: "match", matchId: m.id, from, title })}
            onDelete={() => deleteMatch(m.id)}
            onAddSet={(w, l) => addSet(m, w, l)}
            onPatchSet={patchSet}
            onDeleteSet={(s) => deleteSet(s, m.sets.length === 1)}
          />
        ))}

        {draft && (
          <section className={`${cardClass} border-dashed border-[var(--accent)]/50`}>
            <div className="flex items-center justify-between gap-3 mb-3">
              <h2 className="font-heading font-bold text-[15px] text-[var(--text)] tracking-tight">
                Match {matches.length + 1} <span className="font-sans font-normal text-xs text-[var(--text-muted)]">new</span>
              </h2>
              <TypeToggle value={draft.type} onChange={(type) => setDraft({ ...draft, type })} />
            </div>
            <CourtLineup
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
            <div className="mt-4">
              {isComplete(draft.lineup) ? (
                <>
                  <p className={`${labelClass} mb-2`}>Set 1 score: tap to save</p>
                  <ScorePicker onPick={(w, l) => createMatch(draft, w, l)} />
                </>
              ) : (
                <p className="text-xs text-[var(--text-muted)]">Pick all three players, then tap the first set&apos;s score to save.</p>
              )}
            </div>
            <button onClick={() => setDraft(null)} className="mt-3 text-xs text-[var(--text-muted)] hover:text-[var(--text)]">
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
  onType,
  onSwapSides,
  onSwapOpponents,
  onPickSlot,
  onDelete,
  onAddSet,
  onPatchSet,
  onDeleteSet,
}: {
  match: MatchGroup;
  index: number;
  nameOf: (id: number | undefined) => string | undefined;
  formats: string[];
  onType: (t: PadelMatchType) => void;
  onSwapSides: () => void;
  onSwapOpponents: () => void;
  onPickSlot: (from: number, title: string) => void;
  onDelete: () => void;
  onAddSet: (w: number, l: number) => void;
  onPatchSet: (s: PadelRow, patch: SetPatch) => void;
  onDeleteSet: (s: PadelRow) => void;
}) {
  const [adding, setAdding] = useState(false);
  const lineup = lastOf(match);
  const varies = match.sets.some((s) => {
    const l = lineupOf(s);
    return l.mySide !== lineup.mySide || l.opponentLeft !== lineup.opponentLeft;
  });
  const wins = match.sets.filter((s) => s.gamesWon > s.gamesLost).length;

  return (
    <section className={cardClass}>
      <div className="flex items-center justify-between gap-3 mb-3">
        <h2 className="font-heading font-bold text-[15px] text-[var(--text)] tracking-tight">
          Match {index + 1}
          <span className="font-mono font-normal text-xs text-[var(--text-muted)] ml-2">
            {wins}–{match.sets.length - wins}
          </span>
        </h2>
        <TypeToggle value={match.type} onChange={onType} />
      </div>

      <CourtLineup
        lineup={lineup}
        nameOf={nameOf}
        onSlot={(_slot, id, title) => id != null && onPickSlot(id, title)}
        onSwapSides={onSwapSides}
        onSwapOpponents={onSwapOpponents}
      />
      {varies && (
        <p className="text-[11px] text-[var(--text-muted)] mt-2">
          Sides differ between sets; shown as in the last set. Swaps flip every set.
        </p>
      )}

      <ul className="mt-4 flex flex-col divide-y divide-[var(--border)]">
        {match.sets.map((s) => (
          <SetRow key={s.id} set={s} formats={formats} onPatch={(p) => onPatchSet(s, p)} onDelete={() => onDeleteSet(s)} />
        ))}
      </ul>

      {adding ? (
        <div className="mt-3 pt-3 border-t border-[var(--border)]">
          <p className={`${labelClass} mb-2`}>Set {match.sets.length + 1} score: tap to save</p>
          <ScorePicker
            onPick={(w, l) => {
              setAdding(false);
              onAddSet(w, l);
            }}
          />
          <button onClick={() => setAdding(false)} className="mt-3 text-xs text-[var(--text-muted)] hover:text-[var(--text)]">
            Cancel
          </button>
        </div>
      ) : (
        <div className="mt-3 flex items-center justify-between gap-3">
          <button onClick={() => setAdding(true)} className={secondaryBtn}>
            + Set
          </button>
          <button onClick={onDelete} className="text-xs text-[var(--text-muted)] hover:text-red-500 px-2 min-h-11">
            Delete match
          </button>
        </div>
      )}
    </section>
  );
}

function TypeToggle({ value, onChange }: { value: PadelMatchType; onChange: (t: PadelMatchType) => void }) {
  return (
    <div className="inline-flex rounded-[12px] bg-[var(--surface-alt)] p-0.5 shrink-0">
      {(["friendly", "competitive"] as const).map((t) => (
        <button
          key={t}
          onClick={() => t !== value && onChange(t)}
          className={`px-3 py-1.5 rounded-[10px] text-xs font-medium capitalize transition-colors duration-200 ${
            t === value ? "bg-[var(--surface)] text-[var(--text)] shadow-sm" : "text-[var(--text-muted)] hover:text-[var(--text)]"
          }`}
        >
          {t}
        </button>
      ))}
    </div>
  );
}

/** Them on top, us at the bottom, each row as Left | Right. */
function CourtLineup({
  lineup,
  nameOf,
  onSlot,
  onSwapSides,
  onSwapOpponents,
}: {
  lineup: DraftLineup;
  nameOf: (id: number | undefined) => string | undefined;
  onSlot: (slot: Slot, current: number | undefined, title: string) => void;
  onSwapSides: () => void;
  onSwapOpponents: () => void;
}) {
  const me = <SlotButton side="L/R" label="You" me />;
  const partner = (
    <SlotButton
      side={lineup.mySide === "left" ? "R" : "L"}
      label={nameOf(lineup.partnerId)}
      onClick={() => onSlot("partnerId", lineup.partnerId, "Partner")}
    />
  );
  return (
    <div className="rounded-[14px] bg-[var(--surface-alt)] p-2 flex flex-col gap-1.5">
      <div className="flex items-center gap-1.5">
        <SlotButton side="L" label={nameOf(lineup.opponentLeft)} onClick={() => onSlot("opponentLeft", lineup.opponentLeft, "Opponent, left")} />
        <SwapButton onClick={onSwapOpponents} label="Swap opponents' sides" />
        <SlotButton side="R" label={nameOf(lineup.opponentRight)} onClick={() => onSlot("opponentRight", lineup.opponentRight, "Opponent, right")} />
      </div>
      <div className="flex items-center gap-2 px-1" aria-hidden>
        <span className="h-px flex-1 bg-[var(--border)]" />
        <span className="text-[10px] uppercase tracking-widest text-[var(--text-muted)]">net</span>
        <span className="h-px flex-1 bg-[var(--border)]" />
      </div>
      <div className="flex items-center gap-1.5">
        {lineup.mySide === "left" ? me : partner}
        <SwapButton onClick={onSwapSides} label="Swap sides with partner" />
        {lineup.mySide === "left" ? partner : me}
      </div>
    </div>
  );
}

function SlotButton({ side, label, me, onClick }: { side: string; label?: string; me?: boolean; onClick?: () => void }) {
  const base = "flex-1 min-w-0 min-h-11 rounded-[12px] px-3 py-2 text-left text-sm transition-colors duration-200";
  if (me) {
    return (
      <div className={`${base} bg-[var(--accent)] text-white`}>
        <span className="block text-[10px] opacity-70 uppercase tracking-wide">Me</span>
        <span className="block truncate font-medium">{label}</span>
      </div>
    );
  }
  return (
    <button
      onClick={onClick}
      className={`${base} ${
        label
          ? "bg-[var(--surface)] border border-[var(--border)] text-[var(--text)] hover:border-[var(--accent)]"
          : "border border-dashed border-[var(--accent)]/60 text-[var(--accent)] hover:bg-[var(--surface)]"
      }`}
    >
      <span className="block text-[10px] text-[var(--text-muted)] uppercase tracking-wide">{side === "L" ? "Left" : "Right"}</span>
      <span className="block truncate font-medium">{label ?? "Pick player"}</span>
    </button>
  );
}

function SwapButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <button
      onClick={onClick}
      aria-label={label}
      title={label}
      className="w-9 h-11 shrink-0 rounded-[10px] text-[var(--text-muted)] hover:text-[var(--accent)] hover:bg-[var(--surface)] transition-colors duration-200"
    >
      ⇄
    </button>
  );
}

// ── Sets ─────────────────────────────────────────────────────────────────────

function SetRow({
  set,
  formats,
  onPatch,
  onDelete,
}: {
  set: PadelRow;
  formats: string[];
  onPatch: (p: SetPatch) => void;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const won = set.gamesWon > set.gamesLost;

  return (
    <li className="py-2.5">
      <div className="flex items-center gap-2">
        <span className="font-mono text-[11px] text-[var(--text-muted)] w-6 shrink-0">S{set.setNumber}</span>
        <button
          onClick={() => setOpen((o) => !o)}
          className={`font-mono text-base font-medium min-h-11 px-3 rounded-[12px] border transition-colors duration-200 ${
            won
              ? "text-[var(--success)] border-[var(--success)]/30 bg-[var(--success)]/5"
              : "text-[var(--warm)] border-[var(--warm)]/30 bg-[var(--warm)]/5"
          }`}
        >
          {set.gamesWon}–{set.gamesLost}
        </button>
        <label className="flex items-center gap-1.5 min-w-0">
          <span className="text-[11px] text-[var(--text-muted)]">Ct</span>
          <input
            key={`ct-${set.courtNumber}`}
            defaultValue={set.courtNumber ?? ""}
            onBlur={(e) => {
              const v = e.target.value.trim() || null;
              if (v !== set.courtNumber) onPatch({ courtNumber: v });
            }}
            className={`${inputClass} !w-16 !py-1.5 text-center`}
            aria-label="Court"
          />
        </label>
        <span className="flex-1" />
        {set.videoUrl && (
          <a
            href={set.videoUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="w-9 h-11 inline-flex items-center justify-center rounded-[10px] text-[var(--accent)] hover:bg-[var(--surface-alt)]"
            aria-label="Open video"
          >
            ▶
          </a>
        )}
        <button
          onClick={() => setOpen((o) => !o)}
          aria-label={open ? "Close set details" : "Set details"}
          className={`w-9 h-11 rounded-[10px] transition-colors duration-200 ${open ? "bg-[var(--surface-alt)] text-[var(--text)]" : "text-[var(--text-muted)] hover:bg-[var(--surface-alt)]"}`}
        >
          ⋯
        </button>
      </div>

      {open && (
        <div className="mt-3 flex flex-col gap-3 pl-8">
          <ScorePicker current={[set.gamesWon, set.gamesLost]} onPick={(w, l) => onPatch({ gamesWon: w, gamesLost: l })} />
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Video URL</span>
            <input
              type="url"
              inputMode="url"
              key={`v-${set.videoUrl}`}
              defaultValue={set.videoUrl ?? ""}
              onBlur={(e) => {
                const v = e.target.value.trim() || null;
                if (v !== set.videoUrl) onPatch({ videoUrl: v });
              }}
              placeholder="Paste a link"
              className={inputClass}
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="flex flex-col gap-1 col-span-2 sm:col-span-1">
              <span className={labelClass}>Venue</span>
              <input
                list="padel-venues"
                key={`ve-${set.venue}`}
                defaultValue={set.venue ?? ""}
                onBlur={(e) => {
                  const v = e.target.value.trim() || null;
                  if (v !== set.venue) onPatch({ venue: v });
                }}
                className={inputClass}
              />
            </label>
            <label className="flex flex-col gap-1 col-span-2 sm:col-span-1">
              <span className={labelClass}>Format</span>
              <select value={set.format ?? ""} onChange={(e) => onPatch({ format: e.target.value || null })} className={inputClass}>
                <option value="">—</option>
                {[...new Set([...(set.format ? [set.format] : []), ...formats])].map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="flex flex-col gap-1">
            <span className={labelClass}>Notes</span>
            <textarea
              rows={2}
              key={`n-${set.notes}`}
              defaultValue={set.notes ?? ""}
              onBlur={(e) => {
                const v = e.target.value.trim() || null;
                if (v !== set.notes) onPatch({ notes: v });
              }}
              className={inputClass}
            />
          </label>
          <button onClick={onDelete} className="self-start text-xs text-[var(--text-muted)] hover:text-red-500 min-h-9">
            Delete set
          </button>
        </div>
      )}
    </li>
  );
}

/** Common final scores as chips, plus steppers for anything else (e.g. an unfinished 5–4). */
function ScorePicker({ current, onPick }: { current?: [number, number]; onPick: (won: number, lost: number) => void }) {
  const [other, setOther] = useState(false);
  const [w, setW] = useState(current?.[0] ?? 0);
  const [l, setL] = useState(current?.[1] ?? 0);
  const isCurrent = (a: number, b: number) => current?.[0] === a && current?.[1] === b;

  const chip = (a: number, b: number, won: boolean) => (
    <button
      key={`${a}-${b}`}
      onClick={() => onPick(a, b)}
      className={`font-mono text-sm min-h-10 rounded-[10px] border transition-colors duration-200 ${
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
    <div className="flex flex-col gap-1.5">
      <div className="grid grid-cols-7 gap-1">{WIN_SCORES.map(([a, b]) => chip(a, b, true))}</div>
      <div className="grid grid-cols-7 gap-1">{LOSS_SCORES.map(([a, b]) => chip(a, b, false))}</div>
      {other ? (
        <div className="flex items-center gap-2 mt-1 flex-wrap">
          <Stepper label="Us" value={w} onChange={setW} />
          <Stepper label="Them" value={l} onChange={setL} />
          <button onClick={() => onPick(w, l)} disabled={w === l && w === 0} className={`${primaryBtn} !min-h-10 !px-4`}>
            Save {w}–{l}
          </button>
        </div>
      ) : (
        <button onClick={() => setOther(true)} className="self-start text-xs text-[var(--accent)] hover:underline mt-0.5">
          Other score…
        </button>
      )}
    </div>
  );
}

function Stepper({ label, value, onChange }: { label: string; value: number; onChange: (v: number) => void }) {
  const btn = "w-9 h-10 rounded-[10px] bg-[var(--surface-alt)] text-[var(--text)] hover:bg-[var(--border)] transition-colors";
  return (
    <div className="flex items-center gap-1">
      <span className="text-[11px] text-[var(--text-muted)] w-9">{label}</span>
      <button onClick={() => onChange(Math.max(0, value - 1))} className={btn} aria-label={`${label} minus`}>
        −
      </button>
      <span className="font-mono text-base w-6 text-center">{value}</span>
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
        A partner change is a new match. More sets with the same four people go under &ldquo;+ Set&rdquo;.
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

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    return people
      .filter((p) => !exclude.includes(p.id))
      .filter((p) => !q || p.name.toLowerCase().includes(q) || (p.nickname ?? "").toLowerCase().includes(q))
      .sort(
        (x, y) =>
          (y.lastDate ?? "").localeCompare(x.lastDate ?? "") || y.sets - x.sets || x.name.localeCompare(y.name),
      );
  }, [people, exclude, query]);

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
    <Sheet title={title} onClose={onClose}>
      {creating ? (
        <form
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
          <div className="flex gap-2">
            <button type="submit" disabled={saving} className={primaryBtn}>
              Add &amp; pick
            </button>
            <button type="button" onClick={() => setCreating(null)} className={secondaryBtn}>
              Back
            </button>
          </div>
        </form>
      ) : (
        <div className="flex flex-col gap-3">
          <input
            type="search"
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name or nickname…"
            className={inputClass}
          />
          <button
            onClick={() => setCreating({ name: query.trim(), nickname: "" })}
            className="self-start text-sm text-[var(--accent)] hover:underline"
          >
            + New person{query.trim() ? ` “${query.trim()}”` : ""}
          </button>
          <ul className="flex flex-col divide-y divide-[var(--border)] -mx-1">
            {list.map((p) => (
              <li key={p.id}>
                <button
                  onClick={() => onPick(p)}
                  className="w-full text-left px-1 py-3 flex items-center justify-between gap-3 hover:bg-[var(--surface-alt)] rounded-[10px] transition-colors"
                >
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
                  <span className="text-[11px] font-mono text-[var(--text-muted)] shrink-0">
                    {p.lastDate ? formatDay(p.lastDate) : ""}
                  </span>
                </button>
              </li>
            ))}
            {list.length === 0 && <li className="py-6 text-center text-sm text-[var(--text-muted)]">No matches.</li>}
          </ul>
        </div>
      )}
    </Sheet>
  );
}
