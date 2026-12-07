import "server-only";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import {
  drizzle as drizzlePostgres,
  type PostgresJsDatabase,
} from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

const BOOTSTRAP_SQL = `
DO $$ BEGIN
  CREATE TYPE document_status AS ENUM ('processing', 'ready', 'failed');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS documents (
  id text PRIMARY KEY,
  owner_id text NOT NULL,
  filename text NOT NULL,
  storage_key text NOT NULL,
  byte_size integer NOT NULL,
  total_pages integer NOT NULL DEFAULT 0,
  low_text_pages integer[] NOT NULL DEFAULT '{}'::integer[],
  status document_status NOT NULL DEFAULT 'processing',
  error text,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS documents_owner_idx ON documents (owner_id);

CREATE TABLE IF NOT EXISTS chunks (
  id text PRIMARY KEY,
  document_id text NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  position integer NOT NULL,
  heading text,
  text text NOT NULL,
  page_start integer NOT NULL,
  page_end integer NOT NULL,
  token_estimate integer NOT NULL
);
CREATE INDEX IF NOT EXISTS chunks_document_idx ON chunks (document_id, position);

CREATE TABLE IF NOT EXISTS study_notes (
  id text PRIMARY KEY,
  document_id text NOT NULL UNIQUE REFERENCES documents(id) ON DELETE CASCADE,
  version integer NOT NULL DEFAULT 1,
  notes jsonb NOT NULL,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS lesson_sessions (
  id text PRIMARY KEY,
  document_id text NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  owner_id text NOT NULL,
  notes_version integer NOT NULL DEFAULT 1,
  notes_snapshot jsonb NOT NULL,
  cursor jsonb NOT NULL,
  phase text NOT NULL DEFAULT 'explaining',
  concept_status jsonb NOT NULL,
  messages jsonb NOT NULL DEFAULT '[]'::jsonb,
  started_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);
CREATE INDEX IF NOT EXISTS lesson_sessions_doc_owner_idx ON lesson_sessions (document_id, owner_id);

CREATE TABLE IF NOT EXISTS homeworks (
  id text PRIMARY KEY,
  session_id text NOT NULL UNIQUE REFERENCES lesson_sessions(id) ON DELETE CASCADE,
  document_id text NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  owner_id text NOT NULL,
  questions jsonb NOT NULL,
  submission jsonb,
  grade_result jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  graded_at timestamptz
);
CREATE INDEX IF NOT EXISTS homeworks_doc_owner_idx ON homeworks (document_id, owner_id);
`;

const url = process.env.DATABASE_URL;
const isVercelLocalhostUrl =
  process.env.VERCEL === "1" &&
  Boolean(url && /(?:localhost|127\.0\.0\.1)/i.test(url));
const useExternalPostgres = Boolean(url && !isVercelLocalhostUrl);

const globalForDb = globalThis as unknown as {
  pg?: ReturnType<typeof postgres>;
  pglite?: PGlite;
  pgliteBootstrap?: Promise<unknown>;
};

function createDb(): PostgresJsDatabase<typeof schema> {
  if (useExternalPostgres && url) {
    const client = globalForDb.pg ?? postgres(url, { max: 10 });
    if (process.env.NODE_ENV !== "production") globalForDb.pg = client;
    return drizzlePostgres(client, { schema });
  }

  const pgliteClient = globalForDb.pglite ?? new PGlite("/tmp/sage-pglite");
  globalForDb.pglite = pgliteClient;
  globalForDb.pgliteBootstrap ??= pgliteClient.exec(BOOTSTRAP_SQL);
  return drizzlePglite(pgliteClient, {
    schema,
  }) as unknown as PostgresJsDatabase<typeof schema>;
}

export async function ensureDbReady() {
  if (globalForDb.pgliteBootstrap) {
    await globalForDb.pgliteBootstrap;
  }
}

export const isUsingExternalPostgres = useExternalPostgres;
export const db = createDb();
export { schema };
