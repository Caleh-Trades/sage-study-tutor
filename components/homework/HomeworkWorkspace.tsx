"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  GradeResult,
  HomeworkQuestion,
  Notes,
} from "@/lib/ai/schemas";
import {
  loadCachedSession,
  saveCachedHomework,
} from "@/lib/client-cache";
import type { HomeworkBudget } from "@/lib/homework/budget";
import { readJsonSafe } from "@/lib/http";
import { flattenConcepts } from "@/lib/lesson/state-machine";
import { useLessonStore } from "@/store/lessonStore";
import { QuestionCard } from "./QuestionCard";
import { ResultsSummary } from "./ResultsSummary";

interface InitialHomework {
  id: string;
  questions: HomeworkQuestion[];
  submission: Record<string, string> | null;
  gradeResult: GradeResult | null;
}

interface HomeworkWorkspaceProps {
  documentId: string;
  sessionId: string;
  notes: Notes;
  budget: HomeworkBudget;
  initialHomework: InitialHomework | null;
}

export function HomeworkWorkspace({
  documentId,
  sessionId,
  notes,
  budget,
  initialHomework,
}: HomeworkWorkspaceProps) {
  const [homework, setHomework] = useState<InitialHomework | null>(
    initialHomework,
  );
  const [answers, setAnswers] = useState<Record<string, string>>(
    initialHomework?.submission ?? {},
  );
  const [generating, setGenerating] = useState(false);
  const [grading, setGrading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const triggeredRef = useRef(false);

  const buildSessionBackup = useCallback(() => {
    const store = useLessonStore.getState();
    if (store.sessionId === sessionId && store.notes) {
      return {
        id: sessionId,
        documentId,
        notes: store.notes,
        cursor: store.cursor,
        phase: store.phase,
        conceptStatus: store.conceptStatus,
      };
    }
    const cached = loadCachedSession(sessionId, documentId);
    if (cached) {
      return {
        id: sessionId,
        documentId,
        notes: cached.notesSnapshot,
        cursor: cached.cursor,
        phase: cached.phase,
        conceptStatus: cached.conceptStatus,
      };
    }
    return {
      id: sessionId,
      documentId,
      notes,
      cursor: { sectionIdx: 0, conceptIdx: 0 },
      phase: "complete" as const,
      conceptStatus: {},
    };
  }, [sessionId, documentId, notes]);

  const conceptLookup = useMemo(() => {
    const budgetMap = new Map(budget.items.map((b) => [b.conceptId, b]));
    const flatMap = new Map(
      flattenConcepts(notes).map((f) => [f.concept.id, f.concept]),
    );
    return { budgetMap, flatMap };
  }, [budget.items, notes]);

  const generateHomework = useCallback(
    async (force = false) => {
      setGenerating(true);
      setError(null);
      try {
        const res = await fetch("/api/homework", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sessionId,
            force,
            sessionBackup: buildSessionBackup(),
          }),
        });
        const { data, errorText } = await readJsonSafe<{
          homework?: InitialHomework;
          error?: string;
        }>(res);
        if (!res.ok || !data?.homework) {
          throw new Error(errorText ?? data?.error ?? "Failed to generate homework.");
        }
        setHomework(data.homework);
        setAnswers(data.homework.submission ?? {});
        saveCachedHomework(sessionId, {
          id: data.homework.id,
          sessionId,
          documentId,
          questions: data.homework.questions,
          submission: data.homework.submission ?? null,
          gradeResult: data.homework.gradeResult ?? null,
        });
      } catch (e) {
        setError(
          e instanceof Error ? e.message : "Failed to generate homework.",
        );
      } finally {
        setGenerating(false);
      }
    },
    [sessionId, documentId, buildSessionBackup],
  );

  useEffect(() => {
    if (!initialHomework && !triggeredRef.current) {
      triggeredRef.current = true;
      void generateHomework(false);
    }
  }, [initialHomework, generateHomework]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!homework) return;
    setGrading(true);
    setError(null);
    try {
      const res = await fetch("/api/grade", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          homeworkId: homework.id,
          answers,
          homeworkBackup: {
            id: homework.id,
            sessionId,
            documentId,
            questions: homework.questions,
          },
          sessionBackup: buildSessionBackup(),
        }),
      });
      const { data, errorText } = await readJsonSafe<{
        gradeResult?: GradeResult;
        error?: string;
      }>(res);
      if (!res.ok || !data?.gradeResult) {
        throw new Error(errorText ?? data?.error ?? "Failed to grade homework.");
      }
      const nextGradeResult = data.gradeResult;
      setHomework((prev) => {
        if (!prev) return prev;
        const updated = {
          ...prev,
          submission: answers,
          gradeResult: nextGradeResult,
        };
        saveCachedHomework(sessionId, {
          id: updated.id,
          sessionId,
          documentId,
          questions: updated.questions,
          submission: updated.submission,
          gradeResult: updated.gradeResult,
        });
        return updated;
      });
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to grade homework.");
    } finally {
      setGrading(false);
    }
  }

  const gradeResult = homework?.gradeResult ?? null;
  const struggledCount = budget.items.filter((i) => i.struggled).length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-200 pb-6 dark:border-zinc-800">
        <div>
          <div className="flex items-center gap-3 text-sm">
            <Link
              href={`/documents/${documentId}/lesson?sessionId=${sessionId}`}
              className="text-indigo-600 hover:underline"
            >
              ← Back to Lesson
            </Link>
            <span className="text-zinc-300 dark:text-zinc-700">|</span>
            <Link
              href={`/documents/${documentId}/notes`}
              className="text-zinc-500 hover:underline"
            >
              Study Notes
            </Link>
          </div>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">
            Personalized Homework: {notes.title}
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            {homework
              ? `${homework.questions.length} questions`
              : `${budget.totalQuestions} questions planned`}
            {struggledCount > 0
              ? ` · weighted heavier on ${struggledCount} concept(s) you struggled with`
              : ""}
          </p>
        </div>

        {homework && (
          <button
            type="button"
            disabled={generating || grading}
            onClick={() => generateHomework(true)}
            className="rounded-lg border border-zinc-300 px-3.5 py-2 text-sm font-medium hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
          >
            {generating ? "Generating…" : "New Assignment"}
          </button>
        )}
      </div>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300"
        >
          <span>{error}</span>
          {!homework && (
            <button
              type="button"
              onClick={() => generateHomework(false)}
              className="rounded-md bg-red-600 px-3 py-1 text-xs font-medium text-white hover:bg-red-500"
            >
              Retry
            </button>
          )}
        </div>
      )}

      {generating && !homework && (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-indigo-300 bg-indigo-50/40 px-6 py-16 text-center dark:border-indigo-800 dark:bg-indigo-950/20">
          <div className="h-8 w-8 animate-spin rounded-full border-3 border-indigo-600 border-t-transparent" />
          <p className="font-medium text-zinc-900 dark:text-zinc-100">
            Building your personalized {budget.totalQuestions}-question homework…
          </p>
          <p className="text-sm text-zinc-500">
            Mixing multiple-choice, short-answer, and applied questions based on
            your lesson.
          </p>
        </div>
      )}

      {gradeResult && (
        <ResultsSummary documentId={documentId} gradeResult={gradeResult} />
      )}

      {homework && (
        <form onSubmit={handleSubmit} className="space-y-4">
          {homework.questions.map((q, idx) => {
            const b = conceptLookup.budgetMap.get(q.conceptId);
            const term =
              b?.term ??
              conceptLookup.flatMap.get(q.conceptId)?.term ??
              q.conceptId;

            return (
              <QuestionCard
                key={q.id}
                index={idx}
                question={q}
                conceptTerm={term}
                struggledInLesson={Boolean(b?.struggled)}
                value={answers[q.id] ?? ""}
                disabled={Boolean(gradeResult) || grading}
                grade={gradeResult?.questionGrades[q.id]}
                onChange={(val) =>
                  setAnswers((prev) => ({ ...prev, [q.id]: val }))
                }
              />
            );
          })}

          {!gradeResult && (
            <div className="flex justify-end pt-2">
              <button
                type="submit"
                disabled={grading}
                className="rounded-xl bg-indigo-600 px-6 py-3 text-sm font-semibold text-white shadow-sm hover:bg-indigo-500 disabled:opacity-50"
              >
                {grading ? "Grading your answers…" : "Submit Homework for Grading"}
              </button>
            </div>
          )}
        </form>
      )}
    </div>
  );
}
