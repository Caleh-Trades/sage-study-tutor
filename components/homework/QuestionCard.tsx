"use client";

import type { HomeworkQuestion, QuestionGrade } from "@/lib/ai/schemas";

interface QuestionCardProps {
  index: number;
  question: HomeworkQuestion;
  conceptTerm: string;
  struggledInLesson: boolean;
  value: string;
  disabled: boolean;
  grade?: QuestionGrade;
  onChange: (value: string) => void;
}

const typeLabel: Record<HomeworkQuestion["type"], string> = {
  mcq: "Multiple Choice",
  short: "Short Answer",
  applied: "Applied Scenario",
};

export function QuestionCard({
  index,
  question,
  conceptTerm,
  struggledInLesson,
  value,
  disabled,
  grade,
  onChange,
}: QuestionCardProps) {
  const scorePercent = grade ? Math.round(grade.score * 100) : null;

  return (
    <div className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-zinc-950">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-zinc-400">
            Q{index + 1}
          </span>
          <span className="rounded-full bg-zinc-100 px-2.5 py-0.5 text-xs font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-300">
            {typeLabel[question.type]}
          </span>
          <span className="rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
            {conceptTerm}
          </span>
          {struggledInLesson && (
            <span className="rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
              Weighted: struggled in lesson
            </span>
          )}
        </div>

        {scorePercent !== null && (
          <span
            className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
              scorePercent >= 75
                ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                : scorePercent > 0
                  ? "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300"
                  : "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300"
            }`}
          >
            {scorePercent}% ({grade?.score} / 1)
          </span>
        )}
      </div>

      <p className="mt-3 text-sm font-medium leading-relaxed text-zinc-900 dark:text-zinc-100">
        {question.prompt}
      </p>

      {question.type === "mcq" && question.options ? (
        <div className="mt-4 space-y-2" role="radiogroup">
          {question.options.map((opt) => {
            const selected = value === opt;
            const isAnswerKey = grade && opt === question.answerKey;
            const isWrongPick = grade && selected && grade.score < 1;

            return (
              <label
                key={opt}
                className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-2.5 text-sm transition ${
                  isAnswerKey
                    ? "border-emerald-500 bg-emerald-50/70 dark:bg-emerald-950/30"
                    : isWrongPick
                      ? "border-red-400 bg-red-50/70 dark:bg-red-950/30"
                      : selected
                        ? "border-indigo-500 bg-indigo-50/70 dark:bg-indigo-950/30"
                        : "border-zinc-200 hover:border-zinc-300 dark:border-zinc-800 dark:hover:border-zinc-700"
                } ${disabled ? "cursor-default" : ""}`}
              >
                <input
                  type="radio"
                  name={question.id}
                  value={opt}
                  checked={selected}
                  disabled={disabled}
                  onChange={() => onChange(opt)}
                  className="mt-0.5 accent-indigo-600"
                />
                <span className="flex-1">{opt}</span>
              </label>
            );
          })}
        </div>
      ) : (
        <textarea
          rows={question.type === "applied" ? 4 : 3}
          value={value}
          disabled={disabled}
          onChange={(e) => onChange(e.target.value)}
          placeholder="Write your answer here…"
          className="mt-4 w-full rounded-xl border border-zinc-300 bg-transparent px-3.5 py-2.5 text-sm focus:border-indigo-500 focus:outline-none disabled:bg-zinc-50 dark:border-zinc-700 dark:disabled:bg-zinc-900"
        />
      )}

      {grade && (
        <div className="mt-4 space-y-2 rounded-xl border border-zinc-200 bg-zinc-50 p-3.5 text-sm dark:border-zinc-800 dark:bg-zinc-900">
          <p className="font-medium text-zinc-900 dark:text-zinc-100">
            Feedback:{" "}
            <span className="font-normal text-zinc-700 dark:text-zinc-300">
              {grade.feedback}
            </span>
          </p>
          {grade.score < 1 && (
            <>
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                <strong>Answer key:</strong> {question.answerKey}
              </p>
              {grade.correctAnswerExplanation && (
                <p className="text-xs leading-relaxed text-zinc-700 dark:text-zinc-300">
                  <strong>Why:</strong> {grade.correctAnswerExplanation}
                </p>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
