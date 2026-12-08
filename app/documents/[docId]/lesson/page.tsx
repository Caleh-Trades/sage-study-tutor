import { and, desc, eq } from "drizzle-orm";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { LessonClientLoader } from "@/components/lesson/LessonClientLoader";
import { LessonWorkspace } from "@/components/lesson/LessonWorkspace";
import { db, ensureDbReady, isUsingExternalPostgres, schema } from "@/lib/db";
import { resolveOwnerId } from "@/lib/session";

export default function LessonPage({
  params,
  searchParams,
}: PageProps<"/documents/[docId]/lesson">) {
  return (
    <Suspense
      fallback={
        <div className="flex flex-1 items-center justify-center p-8 text-zinc-500">
          Loading your 1-on-1 lesson…
        </div>
      }
    >
      <LessonContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}

async function LessonContent({
  params,
  searchParams,
}: Pick<PageProps<"/documents/[docId]/lesson">, "params" | "searchParams">) {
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
    return <LessonClientLoader documentId={docId} sessionId={requestedId} />;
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
    return <LessonClientLoader documentId={docId} sessionId={requestedId} />;
  }

  return (
    <LessonWorkspace
      sessionId={session.id}
      documentId={docId}
      initialNotes={session.notesSnapshot}
      initialCursor={session.cursor}
      initialPhase={session.phase}
      initialConceptStatus={session.conceptStatus}
      initialMessages={session.messages}
    />
  );
}
