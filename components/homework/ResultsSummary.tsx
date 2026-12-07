"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { GradeResult } from "@/lib/ai/schemas";

interface ResultsSummaryProps {
  documentId: string;
  gradeResult: GradeResult;
}

export function ResultsSummary({
  documentId,
  gradeResult,
}: ResultsSummaryProps) {
  const router = useRouter();
  const [starting, setStarting] = useState(false);
  const hasWeak = gradeResult.weakConceptIds.length > 0;

  async function startReview(conceptIds?: string[]) {
    setStarting(true);
    try {
      const res = await fetch("/api/lesson/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentId,
          conceptIds,
          forceNew: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error ?? "Failed to start review.");
      router.push(
        `/documents/${documentId}/lesson?sessionId=${data.session.id}`,
      );
    } finally {
      setStarting(false);
    }
  }

  return (
    <section className="rounded-2xl border border-indigo-200 bg-white p-6 shadow-sm dark:border-indigo-900 dark:bg-zinc-950">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-200 pb-5 dark:border-zinc-800">
        <div>
          <span className="text-xs font-semibold uppercase tracking-wider text-indigo-600">
            Homework Results
          </span>
          <h2 className="mt-1 text-3xl font-bold tracking-tight">
            {gradeResult.overallScore}% Overall Mastery
          </h2>
          <p className="mt-1 text-sm text-zinc-500">
            {hasWeak
              ? `${gradeResult.weakConceptIds.length} concept(s) scored below 75% and are ready for focused review.`
              : "Strong work! You demonstrated mastery across every tested concept."}
          </p>
        </div>

        <button
          type="button"
          disabled={starting}
          onClick={() =>
            startReview(hasWeak ? gradeResult.weakConceptIds : undefined)
          }
          className="rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm hover:bg-indigo-500 disabled:opacity-50"
        >
          {starting
            ? "Opening Sage…"
            : hasWeak
              ? "Re-study Weak Concepts with Sage →"
              : "Start Fresh Review Session →"}
        </button>
      </div>

      <div className="mt-5 space-y-3">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-500">
          Mastery by Concept
        </h3>
        {gradeResult.conceptMastery.map((item) => (
          <div key={item.conceptId} className="space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium">{item.term}</span>
                <span className="text-xs text-zinc-500">
                  ({item.questionCount}{" "}
                  {item.questionCount === 1 ? "question" : "questions"})
                </span>
                {item.struggledInLesson && (
                  <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                    Struggled in lesson
                  </span>
                )}
              </div>
              <span
                className={`text-xs font-semibold ${
                  item.status === "mastered"
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-amber-700 dark:text-amber-400"
                }`}
              >
                {item.scorePercent}% ·{" "}
                {item.status === "mastered" ? "Mastered" : "Needs review"}
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800">
              <div
                className={`h-full rounded-full transition-all ${
                  item.status === "mastered"
                    ? "bg-emerald-500"
                    : "bg-amber-500"
                }`}
                style={{ width: `${item.scorePercent}%` }}
              />
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
