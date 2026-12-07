import {
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";
import type { GradeResult, HomeworkQuestion, Notes } from "@/lib/ai/schemas";
import type {
  ConceptProgress,
  LessonCursor,
  LessonMessageRecord,
  LessonPhase,
} from "@/lib/lesson/state-machine";

export const documentStatus = pgEnum("document_status", [
  "processing",
  "ready", // text extracted + chunked
  "failed",
]);

/** An uploaded PDF. Owned by an anonymous session (cookie) until auth is added. */
export const documents = pgTable(
  "documents",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id").notNull(),
    filename: text("filename").notNull(),
    storageKey: text("storage_key").notNull(),
    byteSize: integer("byte_size").notNull(),
    totalPages: integer("total_pages").notNull().default(0),
    /** Pages with (almost) no extractable text — likely scanned / image-only. */
    lowTextPages: integer("low_text_pages").array().notNull().default([]),
    status: documentStatus("status").notNull().default("processing"),
    error: text("error"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("documents_owner_idx").on(t.ownerId)],
);

/** Heading-aware text chunks; the input to notes generation (Module 2). */
export const chunks = pgTable(
  "chunks",
  {
    id: text("id").primaryKey(),
    documentId: text("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    position: integer("position").notNull(),
    heading: text("heading"),
    text: text("text").notNull(),
    pageStart: integer("page_start").notNull(),
    pageEnd: integer("page_end").notNull(),
    tokenEstimate: integer("token_estimate").notNull(),
  },
  (t) => [index("chunks_document_idx").on(t.documentId, t.position)],
);

/** Structured study notes generated from a document's chunks. */
export const studyNotes = pgTable("study_notes", {
  id: text("id").primaryKey(),
  documentId: text("document_id")
    .notNull()
    .references(() => documents.id, { onDelete: "cascade" })
    .unique(),
  version: integer("version").notNull().default(1),
  notes: jsonb("notes").$type<Notes>().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

/** Interactive 1-on-1 lesson state and persisted conversation history. */
export const lessonSessions = pgTable(
  "lesson_sessions",
  {
    id: text("id").primaryKey(),
    documentId: text("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    ownerId: text("owner_id").notNull(),
    notesVersion: integer("notes_version").notNull().default(1),
    notesSnapshot: jsonb("notes_snapshot").$type<Notes>().notNull(),
    cursor: jsonb("cursor").$type<LessonCursor>().notNull(),
    phase: text("phase").$type<LessonPhase>().notNull().default("explaining"),
    conceptStatus: jsonb("concept_status")
      .$type<Record<string, ConceptProgress>>()
      .notNull(),
    messages: jsonb("messages")
      .$type<LessonMessageRecord[]>()
      .notNull()
      .default([]),
    startedAt: timestamp("started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
  },
  (t) => [index("lesson_sessions_doc_owner_idx").on(t.documentId, t.ownerId)],
);

/** Personalized weighted homework and graded results. */
export const homeworks = pgTable(
  "homeworks",
  {
    id: text("id").primaryKey(),
    sessionId: text("session_id")
      .notNull()
      .references(() => lessonSessions.id, { onDelete: "cascade" })
      .unique(),
    documentId: text("document_id")
      .notNull()
      .references(() => documents.id, { onDelete: "cascade" }),
    ownerId: text("owner_id").notNull(),
    questions: jsonb("questions").$type<HomeworkQuestion[]>().notNull(),
    submission: jsonb("submission").$type<Record<string, string> | null>(),
    gradeResult: jsonb("grade_result").$type<GradeResult | null>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    gradedAt: timestamp("graded_at", { withTimezone: true }),
  },
  (t) => [index("homeworks_doc_owner_idx").on(t.documentId, t.ownerId)],
);

export type Document = typeof documents.$inferSelect;
export type Chunk = typeof chunks.$inferSelect;
export type StudyNotesRow = typeof studyNotes.$inferSelect;
export type LessonSessionRow = typeof lessonSessions.$inferSelect;
export type HomeworkRow = typeof homeworks.$inferSelect;
