import "server-only";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Minimal file storage. Local disk for the MVP; swap the implementation for
 * Vercel Blob / Supabase Storage before deploying (serverless disks are ephemeral).
 */
// Runtime-only paths: tell Turbopack not to trace them into the bundle.
const defaultDir = process.env.VERCEL ? "/tmp/.uploads" : ".uploads";
const ROOT = path.resolve(/*turbopackIgnore: true*/ process.cwd(), process.env.UPLOAD_DIR ?? defaultDir);

function resolveKey(key: string) {
  const full = path.resolve(/*turbopackIgnore: true*/ ROOT, key);
  if (!full.startsWith(ROOT + path.sep)) throw new Error("Invalid storage key");
  return full;
}

export async function putFile(key: string, data: Uint8Array) {
  const full = resolveKey(key);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, data);
  return key;
}

export async function getFile(key: string) {
  return new Uint8Array(await readFile(resolveKey(key)));
}
