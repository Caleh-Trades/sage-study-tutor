"use client";

import Link from "next/link";
import { authClient } from "@/lib/auth-client";
import { ThemeControls } from "@/components/theme/ThemeControls";
import type { Notes } from "@/lib/ai/schemas";
import {
  computeProgress,
  getCurrentConcept,
  type LessonState,
} from "@/lib/lesson/state-machine";

interface LessonProgressProps {
  documentId: string;
  sessionId: string;
  notes: Notes;
  lessonState: LessonState;
}

export function LessonProgress({
  documentId,
  sessionId,
  notes,
  lessonState,
}: LessonProgressProps) {
  const progress = computeProgress(lessonState, notes);
  const current = getCurrentConcept(notes, lessonState.cursor);
  const { data: session, isPending } = authClient.useSession();
  const returnTo = `/documents/${documentId}/lesson?sessionId=${sessionId}`;

  return (
    <header className="border-b border-zinc-200 bg-white px-4 py-3 dark:border-zinc-800 dark:bg-zinc-950 sm:px-6">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-500">
            <Link
              href={`/documents/${documentId}/notes`}
              className="font-medium text-indigo-600 hover:underline"
            >
              ← Study Notes
            </Link>
            <span>·</span>
            <span className="truncate font-medium text-zinc-700 dark:text-zinc-300">
              {notes.title}
            </span>
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-3">
            <p className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              {lessonState.phase === "complete"
                ? "Lesson Complete!"
                : current
                  ? `Concept ${progress.currentNumber} of ${progress.totalConcepts} — ${current.section.title}`
                  : "Lesson"}
            </p>
            <div className="flex items-center gap-2 text-xs">
              <span className="rounded-full bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300">
                ✓ {progress.masteredCount} mastered
              </span>
              {progress.struggledCount > 0 && (
                <span className="rounded-full bg-amber-50 px-2 py-0.5 font-medium text-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                  ⚠ {progress.struggledCount} review
                </span>
              )}
              {progress.skippedCount > 0 && (
                <span className="rounded-full bg-zinc-100 px-2 py-0.5 font-medium text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300">
                  ⏭ {progress.skippedCount} skipped
                </span>
              )}
            </div>
          </div>

          <div className="mt-2 flex items-center gap-3">
            <div
              className="h-2 flex-1 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800"
              role="progressbar"
              aria-valuenow={progress.percent}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="h-full rounded-full bg-indigo-600 transition-all duration-300"
                style={{ width: `${progress.percent}%` }}
              />
            </div>
            <span className="w-10 text-right text-xs font-medium text-zinc-600 dark:text-zinc-400">
              {progress.percent}%
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <Link href="/lessons" className="text-sm font-medium text-indigo-600 hover:underline">
            Lessons
          </Link>
          {!isPending && !session && (
            <Link
              href={`/sign-up?next=${encodeURIComponent(returnTo)}`}
              className="text-sm font-medium text-indigo-600 hover:underline"
            >
              Save lesson
            </Link>
          )}
          <ThemeControls compact />
          <Link
            href={`/documents/${documentId}/homework?sessionId=${sessionId}`}
            className={`shrink-0 rounded-lg px-3.5 py-2 text-sm font-medium transition ${
              lessonState.phase === "complete"
                ? "bg-indigo-600 text-white shadow-sm hover:bg-indigo-500"
                : "border border-zinc-300 text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-900"
            }`}
          >
            Generate Homework →
          </Link>
        </div>
      </div>
    </header>
  );
}
