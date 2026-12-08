import "server-only";
import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite } from "drizzle-orm/pglite";
import {
  drizzle as drizzlePostgres,
  type PostgresJsDatabase,
} from "drizzle-orm/postgres-js";
import postgres from "postgres";
import { BOOTSTRAP_SQL } from "./bootstrap";
import * as schema from "./schema";

const url = process.env.DATABASE_URL;
const isVercelLocalhostUrl =
  process.env.VERCEL === "1" &&
  Boolean(url && /(?:localhost|127\.0\.0\.1)/i.test(url));
const useExternalPostgres = Boolean(url && !isVercelLocalhostUrl);

const BOOTSTRAP_VERSION = 2;

const globalForDb = globalThis as unknown as {
  pg?: ReturnType<typeof postgres>;
  pglite?: PGlite;
  bootstrap?: Promise<unknown>;
  bootstrapVersion?: number;
};

function queueBootstrap(task: Promise<unknown>) {
  if (globalForDb.bootstrapVersion === BOOTSTRAP_VERSION && globalForDb.bootstrap) return;
  globalForDb.bootstrapVersion = BOOTSTRAP_VERSION;
  globalForDb.bootstrap = task;
}

function createDb(): PostgresJsDatabase<typeof schema> {
  if (useExternalPostgres && url) {
    const client = globalForDb.pg ?? postgres(url, { max: 10 });
    if (process.env.NODE_ENV !== "production") globalForDb.pg = client;
    queueBootstrap(client.unsafe(BOOTSTRAP_SQL));
    return drizzlePostgres(client, { schema });
  }

  // Build workers each import this module. Give them separate data dirs so they
  // do not fight over one embedded database while prerendering.
  const pgliteDir =
    process.env.NEXT_PHASE === "phase-production-build"
      ? `/tmp/sage-pglite-build-${process.pid}`
      : "/tmp/sage-pglite";
  const pgliteClient = globalForDb.pglite ?? new PGlite(pgliteDir);
  globalForDb.pglite = pgliteClient;
  queueBootstrap(pgliteClient.exec(BOOTSTRAP_SQL));
  return drizzlePglite(pgliteClient, {
    schema,
  }) as unknown as PostgresJsDatabase<typeof schema>;
}

export async function ensureDbReady() {
  if (globalForDb.bootstrap) {
    await globalForDb.bootstrap;
  }
}

export const isUsingExternalPostgres = useExternalPostgres;
export const db = createDb();
export { schema };
