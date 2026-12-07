"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { loadCachedSession, saveCachedSession } from "@/lib/client-cache";
import type { LessonSessionRow } from "@/lib/db/schema";
import { LessonWorkspace } from "./LessonWorkspace";

export function LessonClientLoader({
  documentId,
  sessionId,
}: {
  documentId: string;
  sessionId: string | null;
}) {
  const [session, setSession] = useState<LessonSessionRow | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    let active = true;
    const params = new URLSearchParams();
    if (sessionId) params.set("sessionId", sessionId);
    params.set("documentId", documentId);

    const fallbackFromCache = () => {
      const cached = loadCachedSession(sessionId, documentId);
      if (cached && active) {
        setSession({
          id: cached.id,
          documentId: cached.documentId,
          ownerId: "local",
          notesVersion: cached.notesVersion ?? 1,
          notesSnapshot: cached.notesSnapshot,
          cursor: cached.cursor,
          phase: cached.phase,
          conceptStatus: cached.conceptStatus,
          messages: cached.messages ?? [],
          startedAt: new Date(),
          completedAt: null,
        });
        return true;
      }
      return false;
    };

    fetch(`/api/lesson/session?${params.toString()}`)
      .then(async (res) => {
        if (!res.ok) {
          if (!fallbackFromCache() && active) setMissing(true);
          return;
        }
        const json = (await res.json()) as { session: LessonSessionRow };
        if (active) {
          saveCachedSession(json.session);
          setSession(json.session);
        }
      })
      .catch(() => {
        if (!fallbackFromCache() && active) setMissing(true);
      });
    return () => {
      active = false;
    };
  }, [documentId, sessionId]);

  if (missing) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 p-8 text-center">
        <p className="font-medium">No active lesson session found.</p>
        <Link
          href={`/documents/${documentId}/notes`}
          className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-500"
        >
          Go to Study Notes →
        </Link>
      </div>
    );
  }

  if (!session) {
    return (
      <div className="flex flex-1 items-center justify-center p-8 text-zinc-500">
        Loading your 1-on-1 lesson…
      </div>
    );
  }

  return (
    <LessonWorkspace
      sessionId={session.id}
      documentId={documentId}
      initialNotes={session.notesSnapshot}
      initialCursor={session.cursor}
      initialPhase={session.phase}
      initialConceptStatus={session.conceptStatus}
      initialMessages={session.messages}
    />
  );
}
