import { eq } from "drizzle-orm";
import { nanoid } from "nanoid";
import { db, schema } from "@/lib/db";
import { sanitizeApiErrorMessage, stripNullBytes } from "@/lib/db/sanitize";
import { chunkPages } from "@/lib/pdf/chunk";
import { extractPdf } from "@/lib/pdf/extract";
import { resolveOwnerId } from "@/lib/session";
import { putFile } from "@/lib/storage";

const MAX_BYTES = 25 * 1024 * 1024; // 25 MB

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

export async function POST(req: Request) {
  const ownerId = await resolveOwnerId({ createGuest: true });

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return fail(400, "Expected multipart/form-data with a 'file' field.");
  }
  const file = form.get("file");
  if (!(file instanceof File)) return fail(400, "No file uploaded.");
  if (file.size === 0) return fail(400, "The file is empty.");
  if (file.size > MAX_BYTES) return fail(413, "PDF is larger than 25 MB.");

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!isPdf(bytes)) return fail(415, "Only PDF files are supported.");

  const safeFilename = stripNullBytes(file.name.slice(0, 200)) || "document.pdf";
  const id = nanoid(12);
  const storageKey = `${ownerId}/${id}.pdf`;
  await putFile(storageKey, bytes);
  await db.insert(schema.documents).values({
    id,
    ownerId,
    filename: safeFilename,
    storageKey,
    byteSize: file.size,
  });

  try {
    const pdf = await extractPdf(bytes);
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
