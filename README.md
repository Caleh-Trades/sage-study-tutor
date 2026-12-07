# Sage — AI 1-on-1 Study Tutor

Upload a PDF → AI-generated study notes → interactive 1-on-1 lesson → personalized homework.

## Status

| Module | State |
|---|---|
| 0. Scaffold (Next.js 16, Tailwind 4, Drizzle + Postgres, AI SDK) | ✅ |
| 1. PDF upload, extraction & heading-aware chunking | ✅ |
| 2. Pre-lesson notes generation & inline preview/edit | ✅ |
| 3. Lesson state engine & dynamic tutor prompt context builder | ✅ |
| 4. Streaming 1-on-1 AI tutor chat with tool-driven transitions | ✅ |
| 5. Split-screen lesson UI, progress bar & quick actions | ✅ |
| 6. Personalized weighted homework generation | ✅ |
| 7. Instant grading, mastery scores & weak-concept re-study | ✅ |
| 8. Accounts & saved lessons | ✅ (OCR & spaced repetition still planned) |

## Getting started

```bash
pnpm install
cp .env.example .env.local      # ensure AI_GATEWAY_API_KEY is available in env
docker compose up -d            # optional local Postgres on :5432
pnpm db:push                    # create tables when using Postgres
pnpm dev                        # http://localhost:3000
```

Without `DATABASE_URL`, local development uses an embedded database and accounts still work on that machine. Production needs the variables in [Accounts](#accounts).

## Scripts

- `pnpm test` — PDF chunker, lesson state machine, homework grading, and account claim tests
- `pnpm fixtures` — regenerate `tests/fixtures/*.pdf`
- `pnpm db:studio` — browse the database

## Accounts

Guests can upload a PDF and study without an account. Lessons they attend are kept for that browser. **Create account** or **Sign in** (header, or **Save lesson** during a lesson) moves those lessons onto the account. Open **Lessons** to continue one later. Signing out leaves the saved lessons on the account.

The live site cannot share accounts across devices until these Vercel environment variables are set. Do not commit the secret. Hobby-compatible Postgres is enough; this does not need a paid plan.

| Variable | Where | Value |
|---|---|---|
| `DATABASE_URL` | Production and Preview | Postgres connection string. A free Neon database from the Vercel Marketplace works. A localhost URL is ignored on Vercel. |
| `BETTER_AUTH_SECRET` | Production and Preview | `openssl rand -base64 32` |
| `BETTER_AUTH_URL` | Production only | `https://sage-study-tutor.vercel.app` |

Leave `BETTER_AUTH_URL` unset for Preview and local development. Auth tables are created when the app starts, so a separate migration is not required after `DATABASE_URL` is set. Redeploy once the variables exist.

Until that database is connected, the production deployment keeps the guest study flow and shows account creation as unavailable.

## Layout

```
app/
  api/upload/route.ts               POST a PDF → store → extract → chunk → DB
  api/notes/route.ts                GET/POST/PUT structured study notes
  api/lesson/start/route.ts         POST start/resume a 1-on-1 lesson session
  api/lesson/session/route.ts       GET active lesson session state
  api/lesson/chat/route.ts          POST streaming tutor turn + tool state updates
  api/homework/route.ts             POST weighted homework generation
  api/grade/route.ts                POST deterministic MCQ + LLM rubric grading
  documents/[docId]/page.tsx        Extracted chunks inspector
  documents/[docId]/notes/page.tsx  Pre-lesson notes preview & inline editor
  documents/[docId]/lesson/page.tsx Split-screen 1-on-1 lesson with Sage
  documents/[docId]/homework/page.tsx Weighted homework & mastery report
lib/
  pdf/extract.ts                    unpdf → lines with font size/bold + scan detection
  pdf/chunk.ts                      heading-aware chunker
  ai/schemas.ts                     Zod schemas for Notes, Homework, and Grading
  ai/notes-generator.ts             Notes generator with parallel batching
  ai/prompts/                       Notes, tutor, homework, and grader prompts
  lesson/state-machine.ts           Pure lesson cursor & attempt-cap transitions
  lesson/context-builder.ts         Rebuilds tutor prompt from saved session state
  homework/budget.ts                Weights struggled concepts heavier in homework
  homework/grading.ts               Deterministic MCQ scorer + mastery aggregation
  db/schema.ts                      documents, chunks, study_notes, lesson_sessions, homeworks
store/lessonStore.ts                Zustand store syncing split-screen state
```
