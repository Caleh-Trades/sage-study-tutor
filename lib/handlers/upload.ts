import { del, get } from "@vercel/blob";
import { eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { db, schema } from "@/lib/db";
import { sanitizeApiErrorMessage, stripNullBytes } from "@/lib/db/sanitize";
import { chunkPages } from "@/lib/pdf/chunk";
import { extractPdf } from "@/lib/pdf/extract";
import { resolveOwnerId } from "@/lib/session";
import { putFile } from "@/lib/storage";
import {
  DIRECT_UPLOAD_MAX_BYTES,
  isOwnedPdfPath,
  MAX_PDF_BYTES,
} from "@/lib/upload-limits";

const fail = (status: number, error: string) => Response.json({ error }, { status });

function isPdf(bytes: Uint8Array) {
  // "%PDF-" may be preceded by a little junk; check the first 1 KB.
  const head = new TextDecoder("latin1").decode(bytes.subarray(0, 1024));
  return head.includes("%PDF-");
}

function friendlyError(e: unknown) {
  const name = (e as { name?: string })?.name;
  if (name === "PasswordException") return "This PDF is password-protected. Please upload an unlocked copy.";
  if (name === "InvalidPDFException") return "This file looks corrupted or isn't a valid PDF.";
  return sanitizeApiErrorMessage(e, "Failed to process PDF.");
}

export async function GET() {
  // Same owner as POST and the Blob token: the account when signed in, otherwise the guest id.
  const ownerId = await resolveOwnerId({ createGuest: true });
  // Off Vercel there is no 4.5 MB body cap, so local dev can post the whole PDF.
  const directMaxBytes = process.env.VERCEL === "1" ? DIRECT_UPLOAD_MAX_BYTES : MAX_PDF_BYTES;
  return Response.json({
    sessionId: ownerId,
    maxBytes: MAX_PDF_BYTES,
    directMaxBytes,
    blob: Boolean(process.env.BLOB_READ_WRITE_TOKEN),
  });
}

async function saveExtractedPdf(args: {
  ownerId: string;
  filename: string;
  bytes: Uint8Array;
  /** When set, the PDF already lives at this Blob pathname. */
  storageKey?: string;
}) {
  const byteSize = args.bytes.byteLength;
  if (byteSize === 0) return fail(400, "The file is empty.");
  if (byteSize > MAX_PDF_BYTES) return fail(413, "PDF is larger than 25 MB.");
  if (!isPdf(args.bytes)) return fail(415, "Only PDF files are supported.");

  const safeFilename = stripNullBytes(args.filename.slice(0, 200)) || "document.pdf";
  const id = nanoid(12);
  const storageKey = args.storageKey ?? `${args.ownerId}/${id}.pdf`;
  if (!args.storageKey) await putFile(storageKey, args.bytes);

  await db.insert(schema.documents).values({
    id,
    ownerId: args.ownerId,
    filename: safeFilename,
    storageKey,
    byteSize,
  });

  try {
    const pdf = await extractPdf(args.bytes);
    const textChunks = chunkPages(pdf.pages);
    if (textChunks.length === 0) {
      throw new Error(
        "No extractable text found — this looks like a scanned/image-only PDF. OCR support is planned for a later module.",
      );
    }

    const serializedChunks = stripNullBytes(
      textChunks.map((c, position) => ({
        id: nanoid(12),
        documentId: id,
        position,
        ...c,
      })),
    );

    await db.transaction(async (tx) => {
      await tx.insert(schema.chunks).values(serializedChunks);
      await tx
        .update(schema.documents)
        .set({ status: "ready", totalPages: pdf.totalPages, lowTextPages: pdf.lowTextPages })
        .where(eq(schema.documents.id, id));
    });

    return Response.json(
      {
        documentId: id,
        filename: safeFilename,
        totalPages: pdf.totalPages,
        chunkCount: textChunks.length,
        lowTextPages: pdf.lowTextPages,
        chunks: serializedChunks,
      },
      { status: 201 },
    );
  } catch (e) {
    const error = friendlyError(e);
    await db
      .update(schema.documents)
      .set({ status: "failed", error })
      .where(eq(schema.documents.id, id));
    return fail(422, error);
  }
}

function blobCompleteBody(value: unknown): { pathname: string; filename: string } | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (typeof record.pathname !== "string") return null;
  const filename = typeof record.filename === "string" ? record.filename : "document.pdf";
  return { pathname: record.pathname, filename };
}

async function readPrivatePdf(pathname: string): Promise<Uint8Array | Response> {
  let blocked: unknown;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const result = await get(pathname, { access: "private", useCache: false });
      if (result?.statusCode === 200) {
        if (result.blob.size > MAX_PDF_BYTES) {
          await del(pathname).catch(() => undefined);
          return fail(413, "PDF is larger than 25 MB.");
        }
        return new Uint8Array(await new Response(result.stream).arrayBuffer());
      }
    } catch (error) {
      const raw = error instanceof Error ? error.message : "";
      if (/credentials|BLOB_READ_WRITE_TOKEN|No token/i.test(raw)) {
        blocked = error;
        break;
      }
    }
    await new Promise((resolve) => setTimeout(resolve, 200 * 2 ** attempt));
  }

  if (blocked) return fail(503, "Large PDF storage is not configured on this server.");
  return fail(404, "The uploaded PDF could not be found. Please try again.");
}

async function completeBlobUpload(req: Request, ownerId: string) {
  let payload: unknown;
  try {
    payload = await req.json();
  } catch {
    return fail(400, "Expected a JSON upload completion.");
  }
  const body = blobCompleteBody(payload);
  if (!body || !isOwnedPdfPath(body.pathname, ownerId)) {
    return fail(400, "Invalid upload path.");
  }

  const bytes = await readPrivatePdf(body.pathname);
  if (bytes instanceof Response) return bytes;
  if (!isPdf(bytes)) {
    await del(body.pathname).catch(() => undefined);
    return fail(415, "Only PDF files are supported.");
  }
  return saveExtractedPdf({
    ownerId,
    filename: body.filename,
    bytes,
    storageKey: body.pathname,
  });
}

async function completeDirectUpload(req: Request, ownerId: string) {
  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail(400, "Expected multipart/form-data with a 'file' field.");
  }
  const file = form.get("file");
  if (!(file instanceof File)) return fail(400, "No file uploaded.");
  if (file.size === 0) return fail(400, "The file is empty.");
  if (file.size > MAX_PDF_BYTES) return fail(413, "PDF is larger than 25 MB.");

  const bytes = new Uint8Array(await file.arrayBuffer());
  return saveExtractedPdf({ ownerId, filename: file.name, bytes });
}

export async function POST(req: Request) {
  const ownerId = await resolveOwnerId({ createGuest: true });
  const contentType = req.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) return completeBlobUpload(req, ownerId);
  return completeDirectUpload(req, ownerId);
}
