"use client";

import { useEffect, useState } from "react";
import { NotesView } from "@/components/notes/NotesView";
import type { Notes } from "@/lib/ai/schemas";
import { saveCachedSession } from "@/lib/client-cache";
import {
  getCurrentConcept,
  type ConceptProgress,
  type LessonCursor,
  type LessonMessageRecord,
  type LessonPhase,
} from "@/lib/lesson/state-machine";
import { useLessonStore } from "@/store/lessonStore";
import { LessonProgress } from "./LessonProgress";
import { TutorChat } from "./TutorChat";

interface LessonWorkspaceProps {
  sessionId: string;
  documentId: string;
  initialNotes: Notes;
  initialCursor: LessonCursor;
  initialPhase: LessonPhase;
  initialConceptStatus: Record<string, ConceptProgress>;
  initialMessages: LessonMessageRecord[];
}

export function LessonWorkspace({
  sessionId,
  documentId,
  initialNotes,
  initialCursor,
  initialPhase,
  initialConceptStatus,
  initialMessages,
}: LessonWorkspaceProps) {
  const [mobileTab, setMobileTab] = useState<"chat" | "notes">("chat");
  const {
    notes: storeNotes,
    cursor,
    phase,
    conceptStatus,
    setSession,
  } = useLessonStore();

  useEffect(() => {
    setSession({
      sessionId,
      documentId,
      notes: initialNotes,
      cursor: initialCursor,
      phase: initialPhase,
      conceptStatus: initialConceptStatus,
    });
  }, [
    sessionId,
    documentId,
    initialNotes,
    initialCursor,
    initialPhase,
    initialConceptStatus,
    setSession,
  ]);

  const notes = storeNotes ?? initialNotes;
  const activeCursor = storeNotes ? cursor : initialCursor;
  const activePhase = storeNotes ? phase : initialPhase;
  const activeStatus = storeNotes ? conceptStatus : initialConceptStatus;

  useEffect(() => {
    saveCachedSession({
      id: sessionId,
      documentId,
      notesSnapshot: notes,
      cursor: activeCursor,
      phase: activePhase,
      conceptStatus: activeStatus,
    });
  }, [sessionId, documentId, notes, activeCursor, activePhase, activeStatus]);

  const activeConceptId =
    activePhase === "complete"
      ? undefined
      : getCurrentConcept(notes, activeCursor)?.concept.id;

  return (
    <div className="flex h-screen flex-col overflow-hidden bg-transparent">
      <LessonProgress
        documentId={documentId}
        sessionId={sessionId}
        notes={notes}
        lessonState={{
          cursor: activeCursor,
          phase: activePhase,
          conceptStatus: activeStatus,
        }}
      />

      {/* Mobile tab switcher */}
      <div className="flex border-b border-zinc-200 bg-white lg:hidden dark:border-zinc-800 dark:bg-zinc-950">
        <button
          type="button"
          onClick={() => setMobileTab("chat")}
          className={`flex-1 py-2.5 text-sm font-medium ${
            mobileTab === "chat"
              ? "border-b-2 border-indigo-600 text-indigo-600"
              : "text-zinc-500"
          }`}
        >
          Tutor Chat
        </button>
        <button
          type="button"
          onClick={() => setMobileTab("notes")}
          className={`flex-1 py-2.5 text-sm font-medium ${
            mobileTab === "notes"
              ? "border-b-2 border-indigo-600 text-indigo-600"
              : "text-zinc-500"
          }`}
        >
          Study Notes
        </button>
      </div>

      {/* Split-screen desktop / tabbed mobile */}
      <div className="mx-auto grid min-h-0 w-full max-w-7xl flex-1 grid-cols-1 gap-4 p-4 lg:grid-cols-12">
        <aside
          className={`min-h-0 overflow-y-auto pr-1 lg:col-span-5 lg:block ${
            mobileTab === "notes" ? "block" : "hidden"
          }`}
        >
          <NotesView
            notes={notes}
            documentId={documentId}
            activeConceptId={activeConceptId}
            conceptStatus={activeStatus}
          />
        </aside>

        <section
          className={`min-h-0 lg:col-span-7 lg:block ${
            mobileTab === "chat" ? "block h-full" : "hidden"
          }`}
        >
          <TutorChat
            documentId={documentId}
            sessionId={sessionId}
            initialMessages={initialMessages}
            phase={activePhase}
          />
        </section>
      </div>
    </div>
  );
}
