"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useDropzone } from "react-dropzone";
import {
  saveCachedDocument,
  type CachedChunkItem,
} from "@/lib/client-cache";
import { readJsonSafe } from "@/lib/http";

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

export function Dropzone() {
  const router = useRouter();
  const [state, setState] = useState<State>({ kind: "idle" });

  async function upload(file: File) {
    setState({ kind: "uploading", filename: file.name });
    const body = new FormData();
    body.append("file", file);
    try {
      const res = await fetch("/api/upload", { method: "POST", body });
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
            Reading “{state.filename}”…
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
