import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { integer, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { sanitizeApiErrorMessage, stripNullBytes } from "@/lib/db/sanitize";
import { readJsonSafe } from "@/lib/http";

describe("stripNullBytes", () => {
  it("removes NUL bytes and unpaired surrogates while preserving valid Unicode and Dates", () => {
    const now = new Date("2026-12-07T00:00:00Z");
    const dirty = {
      title: "Quiz\u0000 2 — Logic \uD800→ Proof",
      createdAt: now,
      sections: [
        {
          id: "s1",
          summary: "Contrapositive\u0000: ¬Q → ¬P ↔ P → Q ∧ truth",
          concepts: [
            {
              term: "Modus\u0000 Ponens",
              keyPoints: ["Premise\u0000 1", "Premise 2 — Valid"],
            },
          ],
        },
      ],
    };

    const cleaned = stripNullBytes(dirty);
    expect(cleaned.createdAt).toBe(now);
    expect(cleaned.title).not.toContain("\u0000");
    expect(cleaned.title).toContain("→ Proof");
    expect(cleaned.title).toContain("—");
    expect(cleaned.sections[0].summary).toBe(
      "Contrapositive: ¬Q → ¬P ↔ P → Q ∧ truth",
    );
    expect(cleaned.sections[0].concepts[0].term).toBe("Modus Ponens");
    expect(cleaned.sections[0].concepts[0].keyPoints[0]).toBe("Premise 1");
  });
});

describe("sanitizeApiErrorMessage", () => {
  it("scrubs raw Drizzle/Postgres query dumps from UI messages", () => {
    const rawSql =
      'Failed query: insert into "study_notes" ("id", "document_id", "version", "notes", "updated_at") values ($1, $2, $3, $4, default)\nparams: QgdfAsb-lv9q,yjlZ-Hz00CQk,1,{"title":"Quiz 2 Study Guide"}';
    expect(sanitizeApiErrorMessage(new Error(rawSql), "Fallback error")).toBe(
      "Fallback error",
    );
    expect(
      sanitizeApiErrorMessage(
        'duplicate key value violates unique constraint "study_notes_document_id_key"',
        "Fallback error",
      ),
    ).toBe("Fallback error");
  });

  it("preserves short human-friendly validation messages", () => {
    expect(
      sanitizeApiErrorMessage(
        new Error("This PDF is password-protected."),
        "Fallback error",
      ),
    ).toBe("This PDF is password-protected.");
  });
});

describe("readJsonSafe SQL scrubbing", () => {
  it("scrubs leaked SQL errors inside 500 JSON responses", async () => {
    const rawSql =
      'Failed query: insert into "study_notes" ("id", "document_id", "version", "notes", "updated_at") values ($1, $2, $3, $4, default)\nparams: a,b,1,{"title":"x"}';
    const res = new Response(JSON.stringify({ error: rawSql }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
    const out = await readJsonSafe(res);
    expect(out.errorText).toBe("Request failed (HTTP 500). Please try again.");
  });
});

describe("PGlite study_notes persistence end-to-end", () => {
  it("persists cleaned notes containing former NUL bytes and supports repeated upserts", async () => {
    const documents = pgTable("documents", {
      id: text("id").primaryKey(),
    });
    const studyNotes = pgTable("study_notes", {
      id: text("id").primaryKey(),
      documentId: text("document_id")
        .notNull()
        .unique()
        .references(() => documents.id, { onDelete: "cascade" }),
      version: integer("version").notNull().default(1),
      notes: jsonb("notes").notNull(),
      updatedAt: timestamp("updated_at", { withTimezone: true })
        .notNull()
        .defaultNow(),
    });

    const pg = new PGlite();
    await pg.exec(`
      CREATE TABLE documents (id text PRIMARY KEY);
      CREATE TABLE study_notes (
        id text PRIMARY KEY,
        document_id text NOT NULL UNIQUE REFERENCES documents(id) ON DELETE CASCADE,
        version integer NOT NULL DEFAULT 1,
        notes jsonb NOT NULL,
        updated_at timestamptz NOT NULL DEFAULT now()
      );
    `);

    const db = drizzle(pg);
    await db.insert(documents).values({ id: "doc-1" }).onConflictDoNothing();

    const rawNotesV1 = {
      title: "Quiz\u0000 2 — Logic",
      overview: "Valid ↔ Sound ∧ Cogent",
      sections: [{ id: "s1", concepts: [{ term: "Syllogism\u0000" }] }],
    };
    const cleanV1 = stripNullBytes(rawNotesV1);

    await db
      .insert(studyNotes)
      .values({ id: "n1", documentId: "doc-1", version: 1, notes: cleanV1 })
      .onConflictDoUpdate({
        target: studyNotes.documentId,
        set: { notes: cleanV1, version: 1, updatedAt: new Date() },
      });

    const cleanV2 = stripNullBytes({ ...rawNotesV1, title: "Updated Title" });
    await db
      .insert(studyNotes)
      .values({ id: "n2", documentId: "doc-1", version: 2, notes: cleanV2 })
      .onConflictDoUpdate({
        target: studyNotes.documentId,
        set: { notes: cleanV2, version: 2, updatedAt: new Date() },
      });

    const rows = await db.select().from(studyNotes);
    expect(rows).toHaveLength(1);
    expect(rows[0].version).toBe(2);
    expect((rows[0].notes as { title: string }).title).toBe("Updated Title");
  });
});
