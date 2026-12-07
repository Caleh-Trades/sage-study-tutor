"use client";

import { create } from "zustand";
import type { Notes } from "@/lib/ai/schemas";
import type {
  ConceptProgress,
  LessonCursor,
  LessonPhase,
  LessonState,
} from "@/lib/lesson/state-machine";

interface LessonStoreState {
  sessionId: string | null;
  documentId: string | null;
  notes: Notes | null;
  cursor: LessonCursor;
  phase: LessonPhase;
  conceptStatus: Record<string, ConceptProgress>;
  setSession: (payload: {
    sessionId: string;
    documentId: string;
    notes: Notes;
    cursor: LessonCursor;
    phase: LessonPhase;
    conceptStatus: Record<string, ConceptProgress>;
  }) => void;
  updateLessonState: (state: LessonState) => void;
}

export const useLessonStore = create<LessonStoreState>((set) => ({
  sessionId: null,
  documentId: null,
  notes: null,
  cursor: { sectionIdx: 0, conceptIdx: 0 },
  phase: "explaining",
  conceptStatus: {},
  setSession: (payload) =>
    set({
      sessionId: payload.sessionId,
      documentId: payload.documentId,
      notes: payload.notes,
      cursor: payload.cursor,
      phase: payload.phase,
      conceptStatus: payload.conceptStatus,
    }),
  updateLessonState: (state) =>
    set({
      cursor: state.cursor,
      phase: state.phase,
      conceptStatus: state.conceptStatus,
    }),
}));
