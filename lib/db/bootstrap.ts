/**
 * Idempotent schema bootstrap for the embedded PGlite database and for
 * Postgres deployments that have not run `pnpm db:push` yet.
 */
export const BOOTSTRAP_SQL = `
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

CREATE TABLE IF NOT EXISTS auth_user (
  id text PRIMARY KEY,
  name text NOT NULL,
  email text NOT NULL UNIQUE,
  email_verified boolean NOT NULL DEFAULT false,
  image text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS auth_session (
  id text PRIMARY KEY,
  expires_at timestamptz NOT NULL,
  token text NOT NULL UNIQUE,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  ip_address text,
  user_agent text,
  user_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS auth_session_user_idx ON auth_session (user_id);

CREATE TABLE IF NOT EXISTS auth_account (
  id text PRIMARY KEY,
  account_id text NOT NULL,
  provider_id text NOT NULL,
  user_id text NOT NULL REFERENCES auth_user(id) ON DELETE CASCADE,
  access_token text,
  refresh_token text,
  id_token text,
  access_token_expires_at timestamptz,
  refresh_token_expires_at timestamptz,
  scope text,
  password text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS auth_account_user_idx ON auth_account (user_id);

CREATE TABLE IF NOT EXISTS auth_verification (
  id text PRIMARY KEY,
  identifier text NOT NULL,
  value text NOT NULL,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS auth_verification_identifier_idx ON auth_verification (identifier);
`;
