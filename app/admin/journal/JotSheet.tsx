"use client";

import { useState } from "react";
import type { Thought } from "@/lib/schema";
import { Field, Sheet, Spinner, ghostBtn, inputClass, primaryBtn, todayPH, useFeedback } from "@/app/admin/ui";

/**
 * Add (no `jot`) or edit a jot: a spontaneous, in-the-moment note that belongs to a journal day.
 * Jots live in the `thoughts` table (the Telegram bot writes there too). `type` is legacy: old jots
 * keep theirs as a read-only tag, new ones don't get one.
 */
export function JotSheet({
  jot,
  defaultDate,
  onClose,
  onSaved,
  onDeleted,
}: {
  jot?: Thought;
  defaultDate?: string;
  onClose: () => void;
  onSaved: (row: Thought, isNew: boolean) => void;
  onDeleted?: (row: Thought) => void;
}) {
  const { confirm } = useFeedback();
  const [entryDate, setEntryDate] = useState(jot?.entryDate ?? defaultDate ?? todayPH());
  const [text, setText] = useState(jot?.thought ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    if (!text.trim()) return setError("Write something first.");
    setBusy(true);
    setError("");
    try {
      const res = await fetch(jot ? `/api/admin/thoughts/${jot.id}` : "/api/admin/thoughts", {
        method: jot ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        // On edit, send the existing type back so it isn't cleared.
        body: JSON.stringify({ entryDate, thought: text, type: jot?.type ?? "" }),
      });
      const json = await res.json().catch(() => ({}));
      if (!res.ok) return setError(json.error || "Couldn’t save.");
      onSaved(json as Thought, !jot);
      onClose();
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!jot) return;
    if (!(await confirm({ title: "Delete this jot?", body: "You can undo right after.", confirmLabel: "Delete", destructive: true }))) return;
    setBusy(true);
    const res = await fetch(`/api/admin/thoughts/${jot.id}`, { method: "DELETE" });
    setBusy(false);
    if (!res.ok) return setError("Couldn’t delete.");
    onDeleted?.(jot);
    onClose();
  }

  return (
    <Sheet
      title={jot ? "Edit jot" : "New jot"}
      onClose={onClose}
      footer={
        <>
          {jot && (
            <button type="button" onClick={remove} disabled={busy} className={`${ghostBtn} text-[var(--warm)]`}>
              Delete
            </button>
          )}
          <button type="button" onClick={save} disabled={busy || !text.trim()} className={`${primaryBtn} flex-1`}>
            {busy && <Spinner light />}
            {jot ? "Save" : "Add jot"}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <textarea
          autoFocus={!jot}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) save();
          }}
          rows={6}
          placeholder="What’s on your mind?"
          className={`${inputClass} resize-y leading-relaxed py-3`}
        />
        {jot && (jot.type || jot.source !== "webapp") && (
          <p className="flex items-center gap-2 text-[11px] text-[var(--text-muted)] -mt-2">
            {jot.type && <span className="rounded-full bg-[var(--surface-alt)] px-2 py-0.5">{jot.type}</span>}
            {jot.source !== "webapp" && <span>via {jot.source}</span>}
          </p>
        )}
        <Field label="Date">
          <input type="date" value={entryDate} onChange={(e) => setEntryDate(e.target.value)} className={`${inputClass} sm:max-w-48`} />
        </Field>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </Sheet>
  );
}

/** "9:41 PM" in Manila time from a unixepoch-seconds `created_at`. */
export function jotTime(createdAt: number): string {
  return new Date(createdAt * 1000).toLocaleTimeString("en-US", {
    timeZone: "Asia/Manila",
    hour: "numeric",
    minute: "2-digit",
  });
}
