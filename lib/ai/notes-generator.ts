import "server-only";
import { generateText, Output } from "ai";
import { models } from "@/lib/ai/models";
import { NOTES_SYSTEM_PROMPT } from "@/lib/ai/prompts/notes";
import {
  normalizeNotesIds,
  StrictNotesSchema,
  type Notes,
} from "@/lib/ai/schemas";
import type { Chunk } from "@/lib/db/schema";

const SINGLE_PASS_TOKEN_LIMIT = 8_000;
const BATCH_TOKEN_LIMIT = 5_000;

function formatChunks(chunks: Chunk[]): string {
  return chunks
    .map(
      (c) =>
        `[Pages ${c.pageStart}-${c.pageEnd}${c.heading ? ` | Section: ${c.heading}` : ""}]\n${c.text}`,
    )
    .join("\n\n---\n\n");
}

function batchChunks(chunks: Chunk[], maxTokens: number): Chunk[][] {
  const batches: Chunk[][] = [];
  let current: Chunk[] = [];
  let tokens = 0;

  for (const chunk of chunks) {
    if (current.length > 0 && tokens + chunk.tokenEstimate > maxTokens) {
      batches.push(current);
      current = [];
      tokens = 0;
    }
    current.push(chunk);
    tokens += chunk.tokenEstimate;
  }
  if (current.length > 0) {
    batches.push(current);
  }
  return batches;
}

async function generateForBatch(
  filename: string,
  chunks: Chunk[],
  batchInfo?: { index: number; total: number },
): Promise<Notes> {
  const scopeNote = batchInfo
    ? ` (Part ${batchInfo.index + 1} of ${batchInfo.total})`
    : "";
  const { output } = await generateText({
    model: models.smart,
    instructions: NOTES_SYSTEM_PROMPT,
    output: Output.object({ schema: StrictNotesSchema }),
    prompt: `Source document: "${filename}"${scopeNote}\n\n${formatChunks(chunks)}`,
    providerOptions: {
      openai: {
        reasoningEffort: "low",
        reasoningSummary: null,
      },
    },
  });
  return output;
}

export async function generateNotesFromChunks(
  filename: string,
  documentChunks: Chunk[],
): Promise<Notes> {
  if (documentChunks.length === 0) {
    throw new Error("Cannot generate notes: document has no extracted chunks.");
  }

  const totalTokens = documentChunks.reduce(
    (sum, c) => sum + c.tokenEstimate,
    0,
  );

  if (totalTokens <= SINGLE_PASS_TOKEN_LIMIT) {
    const raw = await generateForBatch(filename, documentChunks);
    return normalizeNotesIds(raw);
  }

  const batches = batchChunks(documentChunks, BATCH_TOKEN_LIMIT);
  const partialNotes = await Promise.all(
    batches.map((batch, index) =>
      generateForBatch(filename, batch, { index, total: batches.length }),
    ),
  );

  const merged: Notes = {
    title: partialNotes[0].title,
    overview: partialNotes.map((p) => p.overview).join(" "),
    sections: partialNotes.flatMap((p) => p.sections),
  };

  return normalizeNotesIds(merged);
}
