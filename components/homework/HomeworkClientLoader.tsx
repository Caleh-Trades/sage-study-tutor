"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  loadCachedHomework,
  loadCachedSession,
  saveCachedSession,
} from "@/lib/client-cache";
import type { LessonSessionRow } from "@/lib/db/schema";
import { computeHomeworkBudget } from "@/lib/homework/budget";
import { HomeworkWorkspace } from "./HomeworkWorkspace";

export function HomeworkClientLoader({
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
      <div className="flex flex-col items-center justify-center gap-3 py-16 text-center">
        <p className="font-medium">No lesson session found for homework.</p>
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
    return <p className="animate-pulse text-zinc-500">Loading homework…</p>;
  }

  const budget = computeHomeworkBudget(
    session.notesSnapshot,
    session.conceptStatus,
  );
  const cachedHw = loadCachedHomework(session.id);

  return (
    <HomeworkWorkspace
      documentId={documentId}
      sessionId={session.id}
      notes={session.notesSnapshot}
      budget={budget}
      initialHomework={
        cachedHw
          ? {
              id: cachedHw.id,
              questions: cachedHw.questions,
              submission: cachedHw.submission,
              gradeResult: cachedHw.gradeResult,
            }
          : null
      }
    />
  );
}
