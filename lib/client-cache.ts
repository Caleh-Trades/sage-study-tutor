"use client";

import type {
  GradeResult,
  HomeworkQuestion,
  Notes,
} from "@/lib/ai/schemas";
import type {
  ConceptProgress,
  LessonCursor,
  LessonMessageRecord,
  LessonPhase,
} from "@/lib/lesson/state-machine";

export interface CachedChunkItem {
  id?: string;
  position: number;
  heading: string | null;
  pageStart: number;
  pageEnd: number;
  text: string;
  tokenEstimate: number;
}

export interface CachedDocumentEntry {
  documentId: string;
  filename: string;
  totalPages: number;
  chunkCount: number;
  lowTextPages: number[];
  chunks: CachedChunkItem[];
}

export interface CachedNotesEntry {
  documentId: string;
  notes: Notes;
  version: number;
  filename?: string;
  totalPages?: number;
  chunkCount?: number;
}

export interface CachedSessionEntry {
  id: string;
  documentId: string;
  notesVersion?: number;
  notesSnapshot: Notes;
  cursor: LessonCursor;
  phase: LessonPhase;
  conceptStatus: Record<string, ConceptProgress>;
  messages?: LessonMessageRecord[];
}

export interface CachedHomeworkEntry {
  id: string;
  sessionId: string;
  documentId: string;
  questions: HomeworkQuestion[];
  submission: Record<string, string> | null;
  gradeResult: GradeResult | null;
}

const DOC_PREFIX = "sage:doc:";
const NOTES_PREFIX = "sage:notes:";
const SESSION_PREFIX = "sage:session:";
const DOC_SESSION_PREFIX = "sage:doc-session:";
const HOMEWORK_PREFIX = "sage:homework:";

function safeGet<T>(key: string): T | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

function safeSet(key: string, value: unknown) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Ignore quota / privacy-mode errors
  }
}

export function saveCachedDocument(entry: CachedDocumentEntry) {
  safeSet(`${DOC_PREFIX}${entry.documentId}`, entry);
}

export function loadCachedDocument(
  documentId: string,
): CachedDocumentEntry | null {
  return safeGet<CachedDocumentEntry>(`${DOC_PREFIX}${documentId}`);
}

export function saveCachedNotes(
  documentId: string,
  entry: Omit<CachedNotesEntry, "documentId">,
) {
  safeSet(`${NOTES_PREFIX}${documentId}`, { documentId, ...entry });
}

export function loadCachedNotes(documentId: string): CachedNotesEntry | null {
  return safeGet<CachedNotesEntry>(`${NOTES_PREFIX}${documentId}`);
}

export function saveCachedSession(session: CachedSessionEntry) {
  safeSet(`${SESSION_PREFIX}${session.id}`, session);
  safeSet(`${DOC_SESSION_PREFIX}${session.documentId}`, session.id);
}

export function loadCachedSession(
  sessionId: string | null,
  documentId?: string,
): CachedSessionEntry | null {
  if (sessionId) {
    const hit = safeGet<CachedSessionEntry>(`${SESSION_PREFIX}${sessionId}`);
    if (hit) return hit;
  }
  if (documentId) {
    const latestId = safeGet<string>(`${DOC_SESSION_PREFIX}${documentId}`);
    if (latestId) {
      return safeGet<CachedSessionEntry>(`${SESSION_PREFIX}${latestId}`);
    }
  }
  return null;
}

export function saveCachedHomework(
  sessionId: string,
  homework: CachedHomeworkEntry,
) {
  safeSet(`${HOMEWORK_PREFIX}${sessionId}`, homework);
}

export function loadCachedHomework(
  sessionId: string,
): CachedHomeworkEntry | null {
  return safeGet<CachedHomeworkEntry>(`${HOMEWORK_PREFIX}${sessionId}`);
}
