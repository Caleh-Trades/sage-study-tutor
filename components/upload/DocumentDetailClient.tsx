"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { loadCachedDocument, loadCachedNotes } from "@/lib/client-cache";
import type { Chunk, Document } from "@/lib/db/schema";
import { readJsonSafe } from "@/lib/http";

interface DocumentData {
  doc: Document;
  chunks: Chunk[];
  hasNotes: boolean;
}

function buildFallbackDocData(documentId: string): DocumentData | null {
  const cachedDoc = loadCachedDocument(documentId);
  if (!cachedDoc) return null;
  const cachedNotes = loadCachedNotes(documentId);
  return {
    doc: {
      id: documentId,
      ownerId: "local",
      filename: cachedDoc.filename,
      storageKey: `${documentId}.pdf`,
      byteSize: 0,
      totalPages: cachedDoc.totalPages,
      lowTextPages: cachedDoc.lowTextPages,
      status: "ready",
      error: null,
      createdAt: new Date(),
    },
    chunks: cachedDoc.chunks.map((c, idx) => ({
      id: c.id ?? `c-${idx}`,
      documentId,
      position: c.position,
      heading: c.heading,
      pageStart: c.pageStart,
      pageEnd: c.pageEnd,
      text: c.text,
      tokenEstimate: c.tokenEstimate,
    })),
    hasNotes: Boolean(cachedNotes?.notes),
  };
}

export function DocumentDetailClient({ documentId }: { documentId: string }) {
  const [data, setData] = useState<DocumentData | null>(null);
  const [notFoundErr, setNotFoundErr] = useState(false);

  useEffect(() => {
    let active = true;
    fetch(`/api/document?documentId=${encodeURIComponent(documentId)}`)
      .then(async (res) => {
        if (!res.ok) {
          const fallback = buildFallbackDocData(documentId);
          if (active) {
            if (fallback) setData(fallback);
            else setNotFoundErr(true);
          }
          return;
        }
        const { data: json } = await readJsonSafe<DocumentData>(res);
        if (active) {
          if (json?.doc) {
            setData(json);
          } else {
            const fallback = buildFallbackDocData(documentId);
            if (fallback) setData(fallback);
            else setNotFoundErr(true);
          }
        }
      })
      .catch(() => {
        const fallback = buildFallbackDocData(documentId);
        if (active) {
          if (fallback) setData(fallback);
          else setNotFoundErr(true);
        }
      });
    return () => {
      active = false;
    };
  }, [documentId]);

  if (notFoundErr) {
    return (
      <div className="mt-8 space-y-3">
        <h1 className="text-xl font-semibold">Document not found</h1>
        <p className="text-sm text-zinc-500">
          This PDF could not be found in your current session. Please upload it
          again from the home page.
        </p>
      </div>
    );
  }

  if (!data) {
    return (
      <p className="mt-8 animate-pulse text-zinc-500">Loading document…</p>
    );
  }

  const { doc, chunks, hasNotes } = data;
  const totalTokens = chunks.reduce((n, c) => n + c.tokenEstimate, 0);

  return (
    <>
      <header className="mt-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold break-all">{doc.filename}</h1>
          <p className="mt-1 text-sm text-zinc-500">
            {doc.totalPages} pages · {chunks.length} sections · ~
            {totalTokens.toLocaleString()} tokens
          </p>
        </div>
        {doc.status === "ready" && (
          <Link
            href={`/documents/${doc.id}/notes`}
            className="rounded-lg bg-indigo-600 px-4 py-2 font-medium text-white hover:bg-indigo-500"
          >
            {hasNotes
              ? "View Study Notes →"
              : "Generate & Preview Study Notes →"}
          </Link>
        )}
      </header>

      {doc.status === "failed" && (
        <p
          role="alert"
          className="mt-6 rounded-lg bg-red-50 px-4 py-3 text-red-700 dark:bg-red-950/50 dark:text-red-300"
        >
          {doc.error}
        </p>
      )}
      {doc.lowTextPages.length > 0 && (
        <p className="mt-6 rounded-lg bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
          {doc.lowTextPages.length} page(s) had little or no extractable text
          (p. {doc.lowTextPages.slice(0, 10).join(", ")}
          {doc.lowTextPages.length > 10 ? "…" : ""}). They may be images or
          scans, and their content won&apos;t be included.
        </p>
      )}

      <ol className="mt-8 space-y-3">
        {chunks.map((c, i) => (
          <li
            key={c.id}
            className="rounded-xl border border-zinc-200 dark:border-zinc-800"
          >
            <details>
              <summary className="flex cursor-pointer items-center justify-between gap-4 px-4 py-3">
                <span className="font-medium">
                  <span className="mr-2 text-zinc-400">{i + 1}.</span>
                  {c.heading ?? (
                    <em className="text-zinc-500">Untitled section</em>
                  )}
                </span>
                <span className="shrink-0 text-xs text-zinc-500">
                  p.{c.pageStart}
                  {c.pageEnd !== c.pageStart && `–${c.pageEnd}`} · ~
                  {c.tokenEstimate} tok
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
