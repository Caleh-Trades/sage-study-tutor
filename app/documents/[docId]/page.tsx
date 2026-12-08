import { and, asc, eq } from "drizzle-orm";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DocumentDetailClient } from "@/components/upload/DocumentDetailClient";
import { db, ensureDbReady, isUsingExternalPostgres, schema } from "@/lib/db";
import { resolveOwnerId } from "@/lib/session";

export default function DocumentPage({ params }: PageProps<"/documents/[docId]">) {
  return (
    <main className="mx-auto w-full max-w-4xl flex-1 px-6 py-10">
      <Link href="/" className="text-sm text-indigo-600 hover:underline">
        ← Upload another PDF
      </Link>
      <Suspense fallback={<p className="mt-8 animate-pulse text-zinc-500">Loading document…</p>}>
        <DocumentDetail params={params} />
      </Suspense>
    </main>
  );
}

async function DocumentDetail({ params }: Pick<PageProps<"/documents/[docId]">, "params">) {
  const { docId } = await params;
  const ownerId = await resolveOwnerId();
  if (!ownerId && isUsingExternalPostgres) notFound();
  await ensureDbReady();

  const doc = ownerId
    ? await db.query.documents.findFirst({
        where: and(eq(schema.documents.id, docId), eq(schema.documents.ownerId, ownerId)),
      })
    : null;
  if (!doc) {
    if (isUsingExternalPostgres) notFound();
    return <DocumentDetailClient documentId={docId} />;
  }

  const chunks = await db
    .select()
    .from(schema.chunks)
    .where(eq(schema.chunks.documentId, docId))
    .orderBy(asc(schema.chunks.position));
  const totalTokens = chunks.reduce((n, c) => n + c.tokenEstimate, 0);

  const existingNotes = await db.query.studyNotes.findFirst({
    where: eq(schema.studyNotes.documentId, docId),
  });

  return (
    <>
      <header className="mt-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold break-all">{doc.filename}</h1>
          <p className="mt-1 text-sm text-zinc-500">
            {doc.totalPages} pages · {chunks.length} sections · ~{totalTokens.toLocaleString()} tokens
          </p>
        </div>
        {doc.status === "ready" && (
          <Link
            href={`/documents/${doc.id}/notes`}
            className="rounded-lg bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-500"
          >
            {existingNotes ? "View Study Notes →" : "Generate & Preview Study Notes →"}
          </Link>
        )}
      </header>

      {doc.status === "failed" && (
        <p role="alert" className="mt-6 rounded-lg bg-red-50 px-4 py-3 text-red-700 dark:bg-red-950/50 dark:text-red-300">
          {doc.error}
        </p>
      )}
      {doc.lowTextPages.length > 0 && (
        <p className="mt-6 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
          {doc.lowTextPages.length} page(s) had little or no extractable text (p.{" "}
          {doc.lowTextPages.slice(0, 10).join(", ")}
          {doc.lowTextPages.length > 10 ? "…" : ""}). They may be images or scans, and their content
          won&apos;t be included.
        </p>
      )}

      <ol className="mt-8 space-y-3">
        {chunks.map((c, i) => (
          <li key={c.id} className="rounded-xl border border-zinc-200 dark:border-zinc-800">
            <details>
              <summary className="flex cursor-pointer items-center justify-between gap-4 px-4 py-3">
                <span className="font-medium">
                  <span className="mr-2 text-zinc-400">{i + 1}.</span>
                  {c.heading ?? <em className="text-zinc-500">Untitled section</em>}
                </span>
                <span className="shrink-0 text-xs text-zinc-500">
                  p.{c.pageStart}
                  {c.pageEnd !== c.pageStart && `–${c.pageEnd}`} · ~{c.tokenEstimate} tok
                </span>
              </summary>
              <pre className="max-h-96 overflow-auto border-t border-zinc-200 px-4 py-3 font-sans text-sm whitespace-pre-wrap text-zinc-700 dark:border-zinc-800 dark:text-zinc-300">
                {c.text}
              </pre>
            </details>
          </li>
        ))}
      </ol>
    </>
  );
}
