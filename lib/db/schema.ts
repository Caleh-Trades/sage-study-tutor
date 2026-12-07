import {
  boolean,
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

/**
 * An uploaded PDF. `ownerId` is an account id when someone is signed in,
 * or the anonymous browser session id until they save their history.
 */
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

/** Better Auth user. Table name avoids the reserved SQL word `user`. */
export const authUser = pgTable("auth_user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
});

export const authSession = pgTable(
  "auth_session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
  },
  (t) => [index("auth_session_user_idx").on(t.userId)],
);

export const authAccount = pgTable(
  "auth_account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => authUser.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at", { withTimezone: true }),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at", { withTimezone: true }),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("auth_account_user_idx").on(t.userId)],
);

export const authVerification = pgTable(
  "auth_verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [index("auth_verification_identifier_idx").on(t.identifier)],
);

export type Document = typeof documents.$inferSelect;
export type Chunk = typeof chunks.$inferSelect;
export type StudyNotesRow = typeof studyNotes.$inferSelect;
export type LessonSessionRow = typeof lessonSessions.$inferSelect;
export type HomeworkRow = typeof homeworks.$inferSelect;
export type AuthUser = typeof authUser.$inferSelect;
