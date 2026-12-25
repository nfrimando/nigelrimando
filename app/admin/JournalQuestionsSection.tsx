"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { JournalAnswerType, JournalQuestion } from "@/lib/schema";
import {
  Card,
  EmptyState,
  Fab,
  Field,
  PageHeader,
  Segmented,
  Sheet,
  Skeleton,
  Spinner,
  Switch,
  chip,
  ghostBtn,
  iconBtn,
  inputClass,
  primaryBtn,
  secondaryBtn,
  useFeedback,
} from "./ui";

const QUESTION_CATEGORIES = ["day", "work", "relationships", "self", "health"];

type FormState = {
  key: string;
  prompt: string;
  helpText: string;
  category: string;
  answerType: JournalAnswerType;
  isRequired: boolean;
  isDefaultOn: boolean;
  isActive: boolean;
};
type Flag = "isRequired" | "isDefaultOn" | "isActive";
const FLAGS: { key: Flag; label: string; hint: string }[] = [
  { key: "isRequired", label: "Required", hint: "Part of the minimum “too tired” entry" },
  { key: "isDefaultOn", label: "On by default", hint: "Pre-selected each night" },
  { key: "isActive", label: "Active", hint: "Off = retired; old answers are kept" },
];

const slug = (s: string) =>
  s
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_|_$/g, "")
    .slice(0, 40);

function QuestionSheet({ question, onClose, onSaved, onDeleted }: { question?: JournalQuestion; onClose: () => void; onSaved: (isNew: boolean) => void; onDeleted: () => void }) {
  const { confirm } = useFeedback();
  const [form, setForm] = useState<FormState>(
    question
      ? {
          key: question.key,
          prompt: question.prompt,
          helpText: question.helpText ?? "",
          category: question.category ?? "",
          answerType: question.answerType,
          isRequired: question.isRequired,
          isDefaultOn: question.isDefaultOn,
          isActive: question.isActive,
        }
      : { key: "", prompt: "", helpText: "", category: "day", answerType: "text", isRequired: false, isDefaultOn: true, isActive: true },
  );
  const [keyTouched, setKeyTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    setBusy(true);
    setError("");
    try {
      const { key, ...rest } = form;
      const res = await fetch(question ? `/api/admin/journal-questions/${question.id}` : "/api/admin/journal-questions", {
        method: question ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(question ? rest : { key, ...rest }),
      });
      if (!res.ok) return setError((await res.json().catch(() => ({}))).error || "Couldn’t save.");
      onSaved(!question);
      onClose();
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!question) return;
    if (!(await confirm({ title: "Delete this question?", body: `“${question.prompt}”. Answered questions can’t be deleted; turn off Active to retire them instead.`, confirmLabel: "Delete", destructive: true })))
      return;
    setBusy(true);
    const res = await fetch(`/api/admin/journal-questions/${question.id}`, { method: "DELETE" });
    setBusy(false);
    if (!res.ok) return setError((await res.json().catch(() => ({}))).error || "Couldn’t delete.");
    onDeleted();
    onClose();
  }

  return (
    <Sheet
      title={question ? "Edit question" : "New question"}
      onClose={onClose}
      footer={
        <>
          {question && (
            <button type="button" onClick={remove} disabled={busy} className={`${ghostBtn} text-[var(--warm)]`}>
              Delete
            </button>
          )}
          <button type="button" onClick={save} disabled={busy || !form.prompt.trim() || !form.key.trim()} className={`${primaryBtn} flex-1`}>
            {busy && <Spinner light />}
            {question ? "Save" : "Add question"}
          </button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Field label="Prompt" hint={question ? "Rewording is safe: past answers keep the prompt they were written against." : undefined}>
          <textarea
            autoFocus={!question}
            value={form.prompt}
            onChange={(e) => {
              const prompt = e.target.value;
              setForm((f) => ({ ...f, prompt, key: question || keyTouched ? f.key : slug(prompt) }));
            }}
            rows={2}
            placeholder="e.g. What made you laugh today?"
            className={`${inputClass} resize-none py-3`}
          />
        </Field>
        <Field label="Help text">
          <input value={form.helpText} onChange={(e) => setForm({ ...form, helpText: e.target.value })} placeholder="A nudge shown under the question…" className={inputClass} />
        </Field>
        <Field label="Answer">
          <Segmented
            value={form.answerType}
            onChange={(v) => setForm({ ...form, answerType: v })}
            options={[
              { value: "text", label: "Text" },
              { value: "scale", label: "Scale 1–5" },
            ]}
          />
        </Field>
        <Field label="Category">
          <div className="flex flex-wrap gap-1.5">
            {QUESTION_CATEGORIES.map((c) => (
              <button key={c} type="button" onClick={() => setForm({ ...form, category: form.category === c ? "" : c })} className={chip(form.category === c)}>
                {c}
              </button>
            ))}
          </div>
        </Field>
        <div className="flex flex-col divide-y divide-[var(--border)] rounded-[16px] border border-[var(--border)]">
          {FLAGS.map((f) => (
            <div key={f.key} className="flex items-center justify-between gap-3 px-4 py-3">
              <span className="text-sm">
                {f.label}
                <span className="block text-xs text-[var(--text-muted)]">{f.hint}</span>
              </span>
              <Switch checked={form[f.key]} onChange={(v) => setForm({ ...form, [f.key]: v })} label={f.label} />
            </div>
          ))}
        </div>
        <Field label="Key" hint={question ? "Keys can’t change." : "Unique id; filled from the prompt."}>
          <input
            value={form.key}
            disabled={!!question}
            onChange={(e) => {
              setKeyTouched(true);
              setForm({ ...form, key: e.target.value });
            }}
            placeholder="e.g. laughed"
            className={`${inputClass} font-mono`}
          />
        </Field>
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    </Sheet>
  );
}

export default function JournalQuestionsSection() {
  const { toast } = useFeedback();
  const [questions, setQuestions] = useState<JournalQuestion[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [sheet, setSheet] = useState<{ question?: JournalQuestion } | null>(null);

  async function fetchQuestions() {
    const res = await fetch("/api/admin/journal-questions");
    if (res.ok) setQuestions(await res.json());
    setLoaded(true);
  }
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch-on-mount; state is set after the await
    fetchQuestions();
  }, []);

  async function patch(id: number, body: Partial<JournalQuestion>) {
    return fetch(`/api/admin/journal-questions/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  }

  async function toggle(q: JournalQuestion, flag: Flag) {
    setQuestions((prev) => prev.map((x) => (x.id === q.id ? { ...x, [flag]: !q[flag] } : x)));
    const res = await patch(q.id, { [flag]: !q[flag] });
    if (!res.ok) {
      toast("Couldn’t change that", { tone: "error" });
      fetchQuestions();
    }
  }

  // Swap with the neighbour above/below, then renumber everything so duplicate sort orders can't stall a move.
  async function move(index: number, dir: -1 | 1) {
    const a = questions[index];
    const b = questions[index + dir];
    if (!a || !b) return;
    const next = [...questions];
    next[index] = b;
    next[index + dir] = a;
    const renumbered = next.map((q, i) => ({ ...q, sortOrder: i + 1 }));
    setQuestions(renumbered);
    const changed = renumbered.filter((q) => questions.find((o) => o.id === q.id)?.sortOrder !== q.sortOrder);
    await Promise.all(changed.map((q) => patch(q.id, { sortOrder: q.sortOrder })));
  }

  return (
    <div className="flex flex-col gap-3">
      <PageHeader
        title="Journal questions"
        subtitle={loaded ? `${questions.filter((q) => q.isActive).length} active · asked in this order (required first)` : undefined}
        actions={
          <>
            <Link href="/admin/journal" className={`${secondaryBtn} hidden sm:inline-flex`}>
              Open journal
            </Link>
            <button onClick={() => setSheet({})} className={`${primaryBtn} hidden md:inline-flex`}>
              + Question
            </button>
          </>
        }
      />
      {!loaded ? (
        <Skeleton />
      ) : questions.length === 0 ? (
        <EmptyState title="No questions yet." action={<button onClick={() => setSheet({})} className={primaryBtn}>+ Question</button>} />
      ) : (
        <div className="flex flex-col gap-2">
          {questions.map((q, i) => (
            <Card key={q.id} as="div" className={`flex items-stretch ${q.isActive ? "" : "opacity-60"}`}>
              <div className="flex flex-col justify-center border-r border-[var(--border)] py-1">
                <button onClick={() => move(i, -1)} disabled={i === 0} className={iconBtn} aria-label="Move up">
                  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
                    <path d="m3.5 8.5 3.5-3.5 3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
                <button onClick={() => move(i, 1)} disabled={i === questions.length - 1} className={iconBtn} aria-label="Move down">
                  <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
                    <path d="m3.5 5.5 3.5 3.5 3.5-3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              </div>
              <div className="flex-1 min-w-0 px-4 py-3 flex flex-col gap-2">
                <button type="button" onClick={() => setSheet({ question: q })} className="text-left">
                  <span className="block text-[15px] text-[var(--text)] leading-snug">{q.prompt}</span>
                  <span className="block text-xs text-[var(--text-muted)] mt-1">
                    <span className="font-mono">{q.key}</span>
                    {q.category && ` · ${q.category}`} · {q.answerType === "scale" ? "scale 1–5" : "text"}
                  </span>
                </button>
                <div className="flex flex-wrap gap-1.5">
                  {FLAGS.map((f) => (
                    <button key={f.key} onClick={() => toggle(q, f.key)} title={f.hint} className={`${chip(q[f.key])} min-h-8`} aria-pressed={q[f.key]}>
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
            </Card>
          ))}
        </div>
      )}
      <Fab onClick={() => setSheet({})} label="New question" />
      {sheet && (
        <QuestionSheet
          question={sheet.question}
          onClose={() => setSheet(null)}
          onSaved={(isNew) => {
            fetchQuestions();
            toast(isNew ? "Question added" : "Saved");
          }}
          onDeleted={() => {
            fetchQuestions();
            toast("Question deleted");
          }}
        />
      )}
    </div>
  );
}
