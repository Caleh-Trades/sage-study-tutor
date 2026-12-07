"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Notes } from "@/lib/ai/schemas";
import {
  loadCachedDocument,
  loadCachedNotes,
  saveCachedNotes,
  saveCachedSession,
  type CachedSessionEntry,
} from "@/lib/client-cache";
import { sanitizeApiErrorMessage } from "@/lib/db/sanitize";
import { readJsonSafe } from "@/lib/http";
import { NotesView } from "./NotesView";

interface NotesWorkspaceProps {
  documentId: string;
  filename: string;
  totalPages: number;
  chunkCount: number;
  initialNotes: Notes | null;
  initialVersion: number;
  hasActiveSession: boolean;
}

export function NotesWorkspace({
  documentId,
  filename,
  totalPages,
  chunkCount,
  initialNotes,
  initialVersion,
  hasActiveSession,
}: NotesWorkspaceProps) {
  const router = useRouter();
  const [notes, setNotes] = useState<Notes | null>(initialNotes);
  const [version, setVersion] = useState(initialVersion);
  const [docMeta, setDocMeta] = useState({
    filename,
    totalPages,
    chunkCount,
  });
  const [generating, setGenerating] = useState(false);
  const [startingLesson, setStartingLesson] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const triggeredInitial = useRef(false);

  useEffect(() => {
    if (notes) {
      saveCachedNotes(documentId, {
        notes,
        version,
        filename: docMeta.filename,
        totalPages: docMeta.totalPages,
        chunkCount: docMeta.chunkCount,
      });
    }
  }, [documentId, notes, version, docMeta]);

  const generate = useCallback(
    async (force = false) => {
      setGenerating(true);
      setError(null);
      const cachedDoc = loadCachedDocument(documentId);
      if (cachedDoc && docMeta.totalPages === 0) {
        setDocMeta({
          filename: cachedDoc.filename,
          totalPages: cachedDoc.totalPages,
          chunkCount: cachedDoc.chunkCount,
        });
      }

      try {
        const res = await fetch("/api/notes", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            documentId,
            force,
            documentBackup: cachedDoc,
          }),
        });
        const { data, errorText } = await readJsonSafe<{
          notes?: Notes;
          version?: number;
          error?: string;
        }>(res);
        if (!res.ok || !data?.notes) {
          if (!force) {
            const cached = loadCachedNotes(documentId);
            if (cached?.notes) {
              setNotes(cached.notes);
              setVersion(cached.version);
              return;
            }
          }
          throw new Error(
            errorText ??
              sanitizeApiErrorMessage(data?.error, "Failed to generate notes."),
          );
        }
        setNotes(data.notes);
        setVersion(data.version ?? 1);
      } catch (e) {
        if (!force) {
          const cached = loadCachedNotes(documentId);
          if (cached?.notes) {
            setNotes(cached.notes);
            setVersion(cached.version);
            return;
          }
        }
        setError(
          sanitizeApiErrorMessage(e, "Failed to generate study notes."),
        );
      } finally {
        setGenerating(false);
      }
    },
    [documentId, docMeta.totalPages],
  );

  useEffect(() => {
    if (!initialNotes && !triggeredInitial.current) {
      triggeredInitial.current = true;
      void generate(false);
    }
  }, [initialNotes, generate]);

  async function handleSaveNotes(updated: Notes) {
    setError(null);
    const res = await fetch("/api/notes", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        documentId,
        filename: docMeta.filename,
        notes: updated,
      }),
    });
    const { data, errorText } = await readJsonSafe<{
      notes?: Notes;
      version?: number;
      error?: string;
    }>(res);
    if (!res.ok || !data?.notes) {
      setError(
        errorText ??
          sanitizeApiErrorMessage(data?.error, "Failed to save edits."),
      );
      return;
    }
    setNotes(data.notes);
    setVersion(data.version ?? version + 1);
  }

  async function startLesson(forceNew = false) {
    setStartingLesson(true);
    setError(null);
    try {
      const res = await fetch("/api/lesson/start", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          documentId,
          forceNew,
          notesBackup: notes,
          notesVersion: version || 1,
          filename: docMeta.filename,
        }),
      });
      const { data, errorText } = await readJsonSafe<{
        session?: CachedSessionEntry;
        error?: string;
      }>(res);
      if (!res.ok || !data?.session) {
        throw new Error(
          errorText ??
            sanitizeApiErrorMessage(data?.error, "Could not start lesson."),
        );
      }
      saveCachedSession(data.session);
      router.push(
        `/documents/${documentId}/lesson?sessionId=${data.session.id}`,
      );
    } catch (e) {
      setError(sanitizeApiErrorMessage(e, "Could not start lesson."));
      setStartingLesson(false);
    }
  }

  const conceptCount =
    notes?.sections.reduce((sum, s) => sum + s.concepts.length, 0) ?? 0;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-4 border-b border-zinc-200 pb-6 dark:border-zinc-800">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight break-all">
            {notes?.title || docMeta.filename}
          </h1>
          <p className="mt-1 text-sm text-zinc-500">
            {docMeta.totalPages > 0
              ? `${docMeta.totalPages} pages · ${docMeta.chunkCount} extracted chunks`
              : ""}
            {notes
              ? `${docMeta.totalPages > 0 ? " · " : ""}${notes.sections.length} sections · ${conceptCount} concepts (v${version})`
              : ""}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {notes && (
            <button
              type="button"
              disabled={generating || startingLesson}
              onClick={() => generate(true)}
              className="rounded-lg border border-zinc-300 px-3.5 py-2 text-sm font-medium hover:bg-zinc-50 disabled:opacity-50 dark:border-zinc-700 dark:hover:bg-zinc-900"
            >
              {generating ? "Regenerating…" : "Regenerate notes"}
            </button>
          )}
          <button
            type="button"
            disabled={!notes || generating || startingLesson}
            onClick={() => startLesson(false)}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white shadow-sm hover:bg-indigo-500 disabled:opacity-50"
          >
            {startingLesson
              ? "Starting lesson…"
              : hasActiveSession
                ? "Resume 1-on-1 Lesson with Sage →"
                : "Start 1-on-1 Lesson with Sage →"}
          </button>
        </div>
      </header>

      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-red-50 px-4 py-3 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300"
        >
          <span>{error}</span>
          <button
            type="button"
            onClick={() => generate(false)}
            className="rounded-md bg-red-600 px-3 py-1 text-xs font-medium text-white hover:bg-red-500"
          >
            Retry
          </button>
        </div>
      )}

      {generating && !notes && (
        <div className="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-indigo-300 bg-indigo-50/40 px-6 py-16 text-center dark:border-indigo-800 dark:bg-indigo-950/20">
          <div className="h-8 w-8 animate-spin rounded-full border-3 border-indigo-600 border-t-transparent" />
          <p className="font-medium text-zinc-900 dark:text-zinc-100">
            {totalPages > 0
              ? `Generating structured study notes from ${chunkCount} sections (${totalPages} pages)…`
              : "Generating structured study notes…"}
          </p>
          <p className="text-sm text-zinc-500">
            Sage will use these exact notes as your 1-on-1 lesson plan.
          </p>
        </div>
      )}

      {notes && (
        <>
          <div className="rounded-xl bg-indigo-50/60 px-4 py-3 text-sm text-indigo-900 dark:bg-indigo-950/30 dark:text-indigo-200">
            <strong>Lesson Plan Preview:</strong> Review or edit any concept
            below before starting class. Sage will teach these concepts one at a
            time.
          </div>
          <NotesView
            notes={notes}
            documentId={documentId}
            version={version}
            editable
            onSaveNotes={handleSaveNotes}
          />
        </>
      )}
    </div>
  );
}
