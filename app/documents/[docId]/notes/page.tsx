import { and, count, desc, eq, ne } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NotesWorkspace } from "@/components/notes/NotesWorkspace";
import { db, ensureDbReady, isUsingExternalPostgres, schema } from "@/lib/db";
import { resolveOwnerId } from "@/lib/session";

export default function NotesPage({ params }: PageProps<"/documents/[docId]/notes">) {
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
      <Suspense fallback={<p className="animate-pulse text-zinc-500">Loading study notes…</p>}>
        <NotesContent params={params} />
      </Suspense>
    </main>
  );
}

async function NotesContent({
  params,
}: Pick<PageProps<"/documents/[docId]/notes">, "params">) {
  const { docId } = await params;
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
    return (
      <div className="space-y-6">
        <div className="flex items-center gap-4 text-sm">
          <Link href={`/documents/${docId}`} className="text-indigo-600 hover:underline">
            ← Extracted chunks
          </Link>
          <span className="text-zinc-300 dark:text-zinc-700">|</span>
          <Link href="/" className="text-zinc-500 hover:underline">
            Upload another PDF
          </Link>
        </div>

        <NotesWorkspace
          documentId={docId}
          filename="Study Document"
          totalPages={0}
          chunkCount={0}
          initialNotes={null}
          initialVersion={0}
          hasActiveSession={false}
        />
      </div>
    );
  }

  const [{ chunkCount }] = await db
    .select({ chunkCount: count() })
    .from(schema.chunks)
    .where(eq(schema.chunks.documentId, doc.id));

  const notesRow = await db.query.studyNotes.findFirst({
    where: eq(schema.studyNotes.documentId, doc.id),
  });

  const activeSession = notesRow
    ? await db.query.lessonSessions.findFirst({
        where: and(
          eq(schema.lessonSessions.documentId, doc.id),
          eq(schema.lessonSessions.ownerId, ownerId!),
          eq(schema.lessonSessions.notesVersion, notesRow.version),
          ne(schema.lessonSessions.phase, "complete"),
        ),
        orderBy: [desc(schema.lessonSessions.startedAt)],
      })
    : null;

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4 text-sm">
        <Link href={`/documents/${doc.id}`} className="text-indigo-600 hover:underline">
          ← Extracted chunks
        </Link>
        <span className="text-zinc-300 dark:text-zinc-700">|</span>
        <Link href="/" className="text-zinc-500 hover:underline">
          Upload another PDF
        </Link>
      </div>

      <NotesWorkspace
        documentId={doc.id}
        filename={doc.filename}
        totalPages={doc.totalPages}
        chunkCount={chunkCount}
        initialNotes={notesRow?.notes ?? null}
        initialVersion={notesRow?.version ?? 0}
        hasActiveSession={Boolean(activeSession)}
      />
    </div>
  );
}
