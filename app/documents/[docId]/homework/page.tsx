import { and, desc, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { HomeworkClientLoader } from "@/components/homework/HomeworkClientLoader";
import { HomeworkWorkspace } from "@/components/homework/HomeworkWorkspace";
import { db, ensureDbReady, isUsingExternalPostgres, schema } from "@/lib/db";
import { computeHomeworkBudget } from "@/lib/homework/budget";
import { resolveOwnerId } from "@/lib/session";

export default function HomeworkPage({
  params,
  searchParams,
}: PageProps<"/documents/[docId]/homework">) {
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
      <Suspense
        fallback={
          <p className="animate-pulse text-zinc-500">Loading homework…</p>
        }
      >
        <HomeworkContent params={params} searchParams={searchParams} />
      </Suspense>
    </main>
  );
}

async function HomeworkContent({
  params,
  searchParams,
}: Pick<PageProps<"/documents/[docId]/homework">, "params" | "searchParams">) {
  const { docId } = await params;
  const { sessionId } = await searchParams;
  const requestedId = typeof sessionId === "string" ? sessionId : null;
  const ownerId = await resolveOwnerId();
  if (!ownerId && isUsingExternalPostgres) notFound();
  await ensureDbReady();

  const doc = ownerId
    ? await db.query.documents.findFirst({
        where: and(
          eq(schema.documents.id, docId),
          eq(schema.documents.ownerId, ownerId),
        ),
      })
    : null;
  if (!doc) {
    if (isUsingExternalPostgres) notFound();
    return <HomeworkClientLoader documentId={docId} sessionId={requestedId} />;
  }

  const session = requestedId
    ? await db.query.lessonSessions.findFirst({
        where: and(
          eq(schema.lessonSessions.id, requestedId),
          eq(schema.lessonSessions.documentId, docId),
          eq(schema.lessonSessions.ownerId, ownerId!),
        ),
      })
    : await db.query.lessonSessions.findFirst({
        where: and(
          eq(schema.lessonSessions.documentId, docId),
          eq(schema.lessonSessions.ownerId, ownerId!),
        ),
        orderBy: [desc(schema.lessonSessions.startedAt)],
      });

  if (!session) {
    if (isUsingExternalPostgres) redirect(`/documents/${docId}/notes`);
    return <HomeworkClientLoader documentId={docId} sessionId={requestedId} />;
  }

  const budget = computeHomeworkBudget(
    session.notesSnapshot,
    session.conceptStatus,
  );

  const existingHomework = await db.query.homeworks.findFirst({
    where: eq(schema.homeworks.sessionId, session.id),
  });

  return (
    <HomeworkWorkspace
      documentId={docId}
      sessionId={session.id}
      notes={session.notesSnapshot}
      budget={budget}
      initialHomework={
        existingHomework
          ? {
              id: existingHomework.id,
              questions: existingHomework.questions,
              submission: existingHomework.submission,
              gradeResult: existingHomework.gradeResult,
            }
          : null
      }
    />
  );
}
