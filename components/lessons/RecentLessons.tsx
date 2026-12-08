import Link from "next/link";
import { LessonLibrary } from "@/components/lessons/LessonLibrary";
import { listAttendedLessons } from "@/lib/lessons";
import { resolveOwner } from "@/lib/session";

export async function RecentLessons() {
  const { ownerId, accountId } = await resolveOwner(false);
  if (!ownerId) return null;
  const lessons = await listAttendedLessons(ownerId);
  if (lessons.length === 0 && !accountId) return null;

  return (
    <section className="w-full" aria-labelledby="recent-lessons-heading">
      <div className="mb-3 flex items-baseline justify-between gap-3">
        <h2 id="recent-lessons-heading" className="text-lg font-semibold">
          {accountId ? "Saved lessons" : "Lessons on this browser"}
        </h2>
        <Link href="/lessons" className="text-sm font-medium text-indigo-600 hover:underline">
          View all
        </Link>
      </div>
      <LessonLibrary lessons={lessons} signedIn={Boolean(accountId)} compact />
    </section>
  );
}
