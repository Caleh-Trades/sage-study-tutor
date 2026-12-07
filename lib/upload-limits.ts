/**
 * Vercel Functions reject any request body over 4.5 MB with a plain-text
 * 413 FUNCTION_PAYLOAD_TOO_LARGE. That cap is the same on Hobby, Pro, and
 * Enterprise, so a bigger plan does not raise it.
 *
 * Checked against production (sage-study-tutor.vercel.app):
 * a 4 MB multipart PDF returns 201, and a 4.6 MB PDF returns the platform 413
 * before this app's handler runs. Files under the direct cap keep using
 * multipart. Larger files go browser → Blob, then a small JSON request asks
 * the function to read and extract them.
 */
export const MAX_PDF_BYTES = 25 * 1024 * 1024;
export const DIRECT_UPLOAD_MAX_BYTES = 4 * 1024 * 1024;

const SESSION_ID = /^[A-Za-z0-9_-]{8,64}$/;
const PDF_OBJECT_NAME =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?:-[A-Za-z0-9]{1,32})?\.pdf$/i;

export type UploadMode = "direct" | "blob" | "reject";

export function chooseUploadMode(
  byteSize: number,
  directMaxBytes = DIRECT_UPLOAD_MAX_BYTES,
): UploadMode {
  if (!Number.isFinite(byteSize) || byteSize < 0 || byteSize > MAX_PDF_BYTES) return "reject";
  if (byteSize > directMaxBytes) return "blob";
  return "direct";
}

/** Pathname the browser may upload for this anonymous session. */
export function pdfBlobPath(ownerId: string, fileId: string): string | null {
  const pathname = `uploads/${ownerId}/${fileId}.pdf`;
  return isOwnedPdfPath(pathname, ownerId) ? pathname : null;
}

/**
 * True only for `uploads/<this session>/<uuid>.pdf`.
 * The remainder must be a single uuid segment, so `..` and extra slashes cannot slip through.
 */
export function isOwnedPdfPath(pathname: string, ownerId: string): boolean {
  if (!SESSION_ID.test(ownerId)) return false;
  const prefix = `uploads/${ownerId}/`;
  if (!pathname.startsWith(prefix)) return false;
  return PDF_OBJECT_NAME.test(pathname.slice(prefix.length));
}

export function blobUploadErrorMessage(error: unknown): string {
  const raw = error instanceof Error ? error.message : "";
  if (/credentials|BLOB_READ_WRITE_TOKEN|No token|not configured|storage is not/i.test(raw)) {
    return "This PDF is larger than 4 MB. Larger files upload directly to storage, which is not set up on this server.";
  }
  if (/content type|ContentType/i.test(raw)) return "Only PDF files are supported.";
  if (/Failed to\s+retrieve the client token/i.test(raw)) {
    return "The PDF could not be uploaded. Please try again.";
  }
  if (raw.trim() && raw.length <= 200) return raw.trim();
  return "The PDF could not be uploaded. Please try again.";
}
