import { ensureDbReady } from "@/lib/db";
import * as documentHandler from "@/lib/handlers/document";
import * as gradeHandler from "@/lib/handlers/grade";
import * as homeworkHandler from "@/lib/handlers/homework";
import * as lessonChatHandler from "@/lib/handlers/lesson-chat";
import * as lessonSessionHandler from "@/lib/handlers/lesson-session";
import * as lessonStartHandler from "@/lib/handlers/lesson-start";
import * as notesHandler from "@/lib/handlers/notes";
import * as notesPdfHandler from "@/lib/handlers/notes-pdf";
import * as ttsHandler from "@/lib/handlers/tts";
import * as uploadBlobHandler from "@/lib/handlers/upload-blob";
import * as uploadHandler from "@/lib/handlers/upload";

export const maxDuration = 60;

type RouteContext = { params: Promise<{ slug: string[] }> };

const notFound = () =>
  Response.json({ error: "API route not found." }, { status: 404 });

export async function GET(req: Request, context: RouteContext) {
  await ensureDbReady();
  const path = (await context.params).slug.join("/");
  switch (path) {
    case "document":
      return documentHandler.GET(req);
    case "notes":
      return notesHandler.GET(req);
    case "notes/pdf":
      return notesPdfHandler.GET(req);
    case "lesson/session":
      return lessonSessionHandler.GET(req);
    case "upload":
      return uploadHandler.GET();
    default:
      return notFound();
  }
}

export async function POST(req: Request, context: RouteContext) {
  await ensureDbReady();
  const path = (await context.params).slug.join("/");
  switch (path) {
    case "upload":
      return uploadHandler.POST(req);
    case "upload/blob":
      return uploadBlobHandler.POST(req);
    case "notes":
      return notesHandler.POST(req);
    case "notes/pdf":
      return notesPdfHandler.POST(req);
    case "lesson/start":
      return lessonStartHandler.POST(req);
    case "lesson/chat":
      return lessonChatHandler.POST(req);
    case "homework":
      return homeworkHandler.POST(req);
    case "grade":
      return gradeHandler.POST(req);
    case "tts":
      return ttsHandler.POST(req);
    default:
      return notFound();
  }
}

export async function PUT(req: Request, context: RouteContext) {
  await ensureDbReady();
  const path = (await context.params).slug.join("/");
  switch (path) {
    case "notes":
      return notesHandler.PUT(req);
    default:
      return notFound();
  }
}
