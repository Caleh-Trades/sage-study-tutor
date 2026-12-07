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
| 8. Polish, auth, OCR & spaced repetition | planned |

## Getting started

```bash
pnpm install
cp .env.example .env.local      # ensure AI_GATEWAY_API_KEY is available in env
docker compose up -d            # local Postgres on :5432
pnpm db:push                    # create tables
pnpm dev                        # http://localhost:3000
```

## Scripts

- `pnpm test` — PDF chunker, lesson state machine, and homework grading/budget tests
- `pnpm fixtures` — regenerate `tests/fixtures/*.pdf`
- `pnpm db:studio` — browse the database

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
