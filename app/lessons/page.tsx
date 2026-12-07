import Link from "next/link";
import { Suspense } from "react";
import { LessonLibrary } from "@/components/lessons/LessonLibrary";
import { accountsConfigured } from "@/lib/auth-config";
import { listAttendedLessons } from "@/lib/lessons";
import { resolveOwner } from "@/lib/session";

export default function LessonsPage() {
  return (
    <main className="mx-auto w-full max-w-3xl flex-1 px-6 py-10">
      <h1 className="text-3xl font-semibold tracking-tight">Your lessons</h1>
      <Suspense fallback={<p className="mt-6 animate-pulse text-zinc-500">Loading saved lessons…</p>}>
        <LessonsContent />
      </Suspense>
    </main>
  );
}

async function LessonsContent() {
  const ready = accountsConfigured();
  const { ownerId, accountId } = await resolveOwner(false);
  const lessons = ownerId ? await listAttendedLessons(ownerId) : [];
  const signedIn = Boolean(accountId);

  return (
    <div className="mt-4 space-y-5">
      <p className="text-sm text-zinc-600 dark:text-zinc-400">
        {signedIn
          ? "These are the lessons saved to your account. Sign in again later, including on another device, to continue them."
          : ready
            ? "Lessons you attend in this browser stay here until you create an account. Signing up saves them to that account."
            : "You can study as a guest in this browser. Saving lessons to an account needs this site’s database to be connected."}
      </p>
      {!signedIn && ready && (
        <div className="flex flex-wrap gap-3 text-sm">
          <Link
            href="/sign-up?next=/lessons"
            className="rounded-lg bg-indigo-600 px-3 py-1.5 font-medium text-white hover:bg-indigo-500"
          >
            Create account
          </Link>
          <Link
            href="/sign-in?next=/lessons"
            className="rounded-lg border border-zinc-300 px-3 py-1.5 font-medium hover:bg-zinc-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
          >
            Sign in
          </Link>
        </div>
      )}
      <LessonLibrary lessons={lessons} signedIn={signedIn} />
    </div>
  );
}
