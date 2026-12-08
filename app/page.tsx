import { Suspense } from "react";
import { RecentLessons } from "@/components/lessons/RecentLessons";
import { Dropzone } from "@/components/upload/Dropzone";

const steps = [
  { title: "Upload", body: "Drop in slides, a chapter, or a study guide." },
  { title: "Preview notes", body: "AI turns it into clean, structured notes." },
  { title: "Learn 1-on-1", body: "A patient tutor teaches one concept at a time." },
  { title: "Homework", body: "Personalized practice, graded instantly." },
];

export default function Home() {
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-1 flex-col items-center justify-center gap-10 px-6 py-16">
      <div className="text-center">
        <h1 className="text-4xl font-semibold tracking-tight">
          Study anything with <span className="text-indigo-600">Sage</span>
        </h1>
        <p className="mt-3 text-lg text-zinc-600 dark:text-zinc-400">
          Your AI tutor for 1-on-1 lessons, built from your own course material.
        </p>
      </div>
      <Dropzone />
      <Suspense fallback={null}>
        <RecentLessons />
      </Suspense>
      <ol className="grid w-full grid-cols-2 gap-4 sm:grid-cols-4">
        {steps.map((s, i) => (
          <li key={s.title} className="rounded-xl border border-zinc-200 p-4 dark:border-zinc-800">
            <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400">STEP {i + 1}</span>
            <p className="mt-1 font-medium">{s.title}</p>
            <p className="mt-1 text-sm text-zinc-500">{s.body}</p>
          </li>
        ))}
      </ol>
    </main>
  );
}
