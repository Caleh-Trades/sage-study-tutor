import { describe, expect, it } from "vitest";
import {
  blobUploadErrorMessage,
  chooseUploadMode,
  DIRECT_UPLOAD_MAX_BYTES,
  isOwnedPdfPath,
  MAX_PDF_BYTES,
  pdfBlobPath,
} from "@/lib/upload-limits";

const owner = "abcDEF_1234567890abcd";
const fileId = "11111111-2222-4333-8444-555555555555";

describe("chooseUploadMode", () => {
  it("keeps files at the proven direct-upload size on the multipart path", () => {
    expect(chooseUploadMode(0)).toBe("direct");
    expect(chooseUploadMode(DIRECT_UPLOAD_MAX_BYTES)).toBe("direct");
    expect(chooseUploadMode(DIRECT_UPLOAD_MAX_BYTES + 1)).toBe("blob");
  });

  it("rejects anything above the advertised 25 MB limit", () => {
    expect(chooseUploadMode(MAX_PDF_BYTES)).toBe("blob");
    expect(chooseUploadMode(MAX_PDF_BYTES + 1)).toBe("reject");
    expect(chooseUploadMode(Number.NaN)).toBe("reject");
    expect(chooseUploadMode(-1)).toBe("reject");
  });

  it("keeps using multipart when the server reports no platform body cap", () => {
    expect(chooseUploadMode(5 * 1024 * 1024, MAX_PDF_BYTES)).toBe("direct");
  });
});

describe("pdf blob pathnames", () => {
  it("accepts a uuid under the current session", () => {
    const pathname = pdfBlobPath(owner, fileId);
    expect(pathname).toBe(`uploads/${owner}/${fileId}.pdf`);
    expect(isOwnedPdfPath(pathname!, owner)).toBe(true);
  });

  it("rejects other sessions, traversal, and extra path segments", () => {
    const pathname = pdfBlobPath(owner, fileId)!;
    expect(isOwnedPdfPath(pathname, "someoneElseSession1234")).toBe(false);
    expect(isOwnedPdfPath(`uploads/${owner}/../${fileId}.pdf`, owner)).toBe(false);
    expect(isOwnedPdfPath(`uploads/${owner}/nested/${fileId}.pdf`, owner)).toBe(false);
    expect(isOwnedPdfPath(`uploads/${owner}/${fileId}.txt`, owner)).toBe(false);
    expect(isOwnedPdfPath(pathname, "bad/id")).toBe(false);
    expect(pdfBlobPath("bad/id", fileId)).toBeNull();
    expect(pdfBlobPath(owner, "../secret")).toBeNull();
  });
});

describe("blobUploadErrorMessage", () => {
  it("hides missing-token failures behind a storage message", () => {
    expect(blobUploadErrorMessage(new Error("No blob credentials found"))).toMatch(/not set up/);
    expect(blobUploadErrorMessage(new Error("Failed to  retrieve the client token"))).toBe(
      "The PDF could not be uploaded. Please try again.",
    );
  });
});
