"use client";

import { upload as uploadToBlob } from "@vercel/blob/client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useDropzone } from "react-dropzone";
import {
  saveCachedDocument,
  type CachedChunkItem,
} from "@/lib/client-cache";
import { readJsonSafe } from "@/lib/http";
import {
  blobUploadErrorMessage,
  chooseUploadMode,
  DIRECT_UPLOAD_MAX_BYTES,
  MAX_PDF_BYTES,
  pdfBlobPath,
} from "@/lib/upload-limits";

type State =
  | { kind: "idle" }
  | { kind: "uploading"; filename: string }
  | { kind: "error"; message: string };

interface UploadResponse {
  documentId?: string;
  filename?: string;
  totalPages?: number;
  chunkCount?: number;
  lowTextPages?: number[];
  chunks?: CachedChunkItem[];
  error?: string;
}

interface UploadConfig {
  sessionId: string;
  directMaxBytes: number;
  blob?: boolean;
}

async function loadUploadConfig(): Promise<UploadConfig> {
  const res = await fetch("/api/upload");
  const { data, errorText } = await readJsonSafe<UploadConfig & { error?: string }>(res);
  if (!res.ok || !data?.sessionId || typeof data.directMaxBytes !== "number") {
    throw new Error(errorText ?? data?.error ?? "Could not start the upload.");
  }
  return data;
}

export function Dropzone() {
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: "idle" });

  async function postDirect(file: File) {
    const body = new FormData();
    body.append("file", file);
    return fetch("/api/upload", { method: "POST", body });
  }

  async function postViaBlob(file: File, config: UploadConfig) {
    const pathname = pdfBlobPath(config.sessionId, crypto.randomUUID());
    if (!pathname) throw new Error("Could not start the upload.");
    let blob: { pathname: string };
    try {
      blob = await uploadToBlob(pathname, file, {
        access: "private",
        handleUploadUrl: "/api/upload/blob",
        contentType: "application/pdf",
        multipart: file.size > 8 * 1024 * 1024,
      });
    } catch (error) {
      throw new Error(blobUploadErrorMessage(error));
    }
    return fetch("/api/upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pathname: blob.pathname, filename: file.name }),
    });
  }

  async function upload(file: File) {
    setState({ kind: "uploading", filename: file.name });
    try {
      const config = file.size > DIRECT_UPLOAD_MAX_BYTES ? await loadUploadConfig() : null;
      const mode = chooseUploadMode(file.size, config?.directMaxBytes);
      if (mode === "reject") {
        throw new Error(file.size > MAX_PDF_BYTES ? "PDF is larger than 25 MB." : "The file is empty.");
      }
      if (mode === "blob" && !config?.blob) {
        throw new Error(
          "This PDF is larger than 4 MB. Larger files upload directly to storage, which is not set up on this server.",
        );
      }
      const res = mode === "blob" && config ? await postViaBlob(file, config) : await postDirect(file);
      const { data, errorText } = await readJsonSafe<UploadResponse>(res);
      if (!res.ok || !data?.documentId) {
        throw new Error(errorText ?? data?.error ?? "Upload failed.");
      }
      saveCachedDocument({
        documentId: data.documentId,
        filename: data.filename || file.name,
        totalPages: data.totalPages ?? 0,
        chunkCount: data.chunkCount ?? (data.chunks?.length ?? 0),
        lowTextPages: data.lowTextPages ?? [],
        chunks: data.chunks ?? [],
      });
      router.push(`/documents/${data.documentId}/notes`);
    } catch (e) {
      setState({ kind: "error", message: e instanceof Error ? e.message : "Upload failed." });
    }
  }

  const busy = state.kind === "uploading";
  const { getRootProps, getInputProps, isDragActive } = useDropzone({
    accept: { "application/pdf": [".pdf"] },
    maxFiles: 1,
    maxSize: 25 * 1024 * 1024,
    disabled: busy,
    onDropAccepted: ([file]) => upload(file),
    onDropRejected: ([rej]) =>
      setState({
        kind: "error",
        message:
          rej?.errors[0]?.code === "file-too-large"
            ? "PDF is larger than 25 MB."
            : "Please drop a single PDF file.",
      }),
  });

  return (
    <div className="w-full">
      <div
        {...getRootProps()}
        className={`flex cursor-pointer flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed px-6 py-14 text-center transition
          ${isDragActive ? "border-indigo-500 bg-indigo-50 dark:bg-indigo-950/40" : "border-zinc-300 hover:border-indigo-400 dark:border-zinc-700"}
          ${busy ? "pointer-events-none opacity-70" : ""}`}
      >
        <input {...getInputProps()} aria-label="Upload PDF" />
        <svg aria-hidden className="h-10 w-10 text-indigo-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.5}>
          <path strokeLinecap="round" strokeLinejoin="round" d="M12 16.5V3m0 0L7.5 7.5M12 3l4.5 4.5M3 15v3.75A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75V15" />
        </svg>
        {busy ? (
          <p className="flex items-center gap-2 font-medium">
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-indigo-500 border-t-transparent" />
            Uploading “{state.filename}”…
          </p>
        ) : (
          <>
            <p className="text-lg font-medium">
              {isDragActive ? "Drop it here" : "Drag & drop a PDF, or click to browse"}
            </p>
            <p className="text-sm text-zinc-500">Lecture slides, textbook chapters, study guides · up to 25 MB</p>
          </>
        )}
      </div>
      {state.kind === "error" && (
        <p role="alert" className="mt-3 rounded-lg bg-red-50 px-4 py-2 text-sm text-red-700 dark:bg-red-950/50 dark:text-red-300">
          {state.message}
        </p>
      )}
    </div>
  );
}
