import { handleUpload, type HandleUploadBody } from "@vercel/blob/client";
import { sanitizeApiErrorMessage } from "@/lib/db/sanitize";
import { resolveOwnerId } from "@/lib/session";
import { isOwnedPdfPath, MAX_PDF_BYTES } from "@/lib/upload-limits";

const fail = (status: number, error: string) => Response.json({ error }, { status });

const PDF_TYPES = ["application/pdf", "application/x-pdf", "application/octet-stream"];

function tokenError(error: unknown) {
  const raw = error instanceof Error ? error.message : "";
  if (/credentials|BLOB_READ_WRITE_TOKEN|No token/i.test(raw)) {
    return "Large PDF storage is not configured on this server.";
  }
  return sanitizeApiErrorMessage(raw, "Could not start the upload.");
}

/**
 * Token exchange for a browser → Blob upload. The PDF bytes never pass through
 * this function. Extraction happens in the follow-up POST /api/upload.
 */
export async function POST(req: Request) {
  let body: HandleUploadBody;
  try {
    body = (await req.json()) as HandleUploadBody;
  } catch {
    return fail(400, "Expected a client upload token request.");
  }

  try {
    const jsonResponse = await handleUpload({
      body,
      request: req,
      onBeforeGenerateToken: async (pathname) => {
        const ownerId = await resolveOwnerId({ createGuest: true });
        if (!isOwnedPdfPath(pathname, ownerId)) {
          throw new Error("Invalid upload path.");
        }
        return {
          allowedContentTypes: PDF_TYPES,
          maximumSizeInBytes: MAX_PDF_BYTES,
          addRandomSuffix: false,
          tokenPayload: JSON.stringify({ ownerId }),
        };
      },
    });
    return Response.json(jsonResponse);
  } catch (error) {
    return fail(400, tokenError(error));
  }
}
