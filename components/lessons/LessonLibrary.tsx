import Link from "next/link";
import type { AttendedLesson } from "@/lib/lessons";
import type { LessonPhase } from "@/lib/lesson/state-machine";

const dateFormat = new Intl.DateTimeFormat("en-US", {
  month: "short",
  day: "numeric",
  year: "numeric",
});

function phaseLabel(phase: LessonPhase) {
  if (phase === "complete") return "Complete";
  if (phase === "remediating") return "Reviewing";
  if (phase === "checking") return "Checking";
  return "In progress";
}

export function LessonLibrary({
  lessons,
  signedIn,
  compact = false,
}: {
  lessons: AttendedLesson[];
  signedIn: boolean;
  compact?: boolean;
}) {
  if (lessons.length === 0) {
    return (
      <div className="rounded-2xl border border-dashed border-zinc-300 px-5 py-8 text-center dark:border-zinc-700">
        <p className="font-medium">No lessons saved yet</p>
        <p className="mt-1 text-sm text-zinc-500">
          {signedIn
            ? "Upload a PDF and start a lesson. It will be waiting here when you come back."
            : "Start a lesson, then create an account to keep it."}
        </p>
        <Link
          href="/"
          className="mt-4 inline-block text-sm font-medium text-indigo-600 hover:underline"
        >
          Upload a PDF
        </Link>
      </div>
    );
  }

  const visible = compact ? lessons.slice(0, 4) : lessons;

  return (
    <ul className="space-y-3">
      {visible.map((lesson) => {
        const lessonHref = `/documents/${lesson.documentId}/lesson?sessionId=${lesson.id}`;
        return (
          <li
            key={lesson.id}
            className="rounded-2xl border border-zinc-200 p-4 dark:border-zinc-800"
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="truncate font-medium">{lesson.title}</p>
                <p className="mt-0.5 truncate text-sm text-zinc-500">{lesson.filename}</p>
              </div>
              <span className="rounded-full bg-zinc-100 px-2 py-0.5 text-xs font-medium text-zinc-700 dark:bg-zinc-800 dark:text-zinc-200">
                {phaseLabel(lesson.phase)}
              </span>
            </div>
            <div className="mt-3 flex items-center gap-3">
              <div
                className="h-1.5 flex-1 overflow-hidden rounded-full bg-zinc-200 dark:bg-zinc-800"
                role="progressbar"
                aria-valuenow={lesson.percent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`${lesson.title} progress`}
              >
                <div
                  className="h-full rounded-full bg-indigo-600"
                  style={{ width: `${lesson.percent}%` }}
                />
              </div>
              <span className="w-10 text-right text-xs text-zinc-500">{lesson.percent}%</span>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
              <span className="text-zinc-500">{dateFormat.format(lesson.startedAt)}</span>
              <Link href={lessonHref} className="font-medium text-indigo-600 hover:underline">
                {lesson.phase === "complete" ? "Review lesson" : "Continue"}
              </Link>
              {lesson.homeworkId && (
                <Link
                  href={`/documents/${lesson.documentId}/homework?sessionId=${lesson.id}`}
                  className="font-medium text-indigo-600 hover:underline"
                >
                  {lesson.homeworkGraded ? "Homework results" : "Homework"}
                </Link>
              )}
            </div>
          </li>
        );
      })}
      {compact && lessons.length > visible.length && (
        <li>
          <Link href="/lessons" className="text-sm font-medium text-indigo-600 hover:underline">
            See all {lessons.length} lessons
          </Link>
        </li>
      )}
    </ul>
  );
}
