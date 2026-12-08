import "server-only";
import { cache } from "react";
import { cookies, headers } from "next/headers";
import { connection } from "next/server";
import { nanoid } from "nanoid";
import { claimGuestData } from "@/lib/accounts";
import { accountsConfigured } from "@/lib/auth-config";
import { getAuth } from "@/lib/auth";
import { db, ensureDbReady } from "@/lib/db";

const COOKIE = "sid";

/** Read the anonymous session id (null if the visitor has none yet). */
export async function getSessionId() {
  return (await cookies()).get(COOKIE)?.value ?? null;
}

/** Get or create the anonymous session id. Only call from Route Handlers / Server Actions. */
export async function ensureSessionId() {
  const store = await cookies();
  const existing = store.get(COOKIE)?.value;
  if (existing) return existing;
  const sid = nanoid(24);
  store.set(COOKIE, sid, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 365,
  });
  return sid;
}

async function readAccountId() {
  if (!accountsConfigured()) return null;
  const session = await getAuth().api.getSession({ headers: await headers() });
  return session?.user?.id ?? null;
}

/**
 * The id that owns documents and lessons for this request.
 * Signed-in visitors use their account id, and any lessons still stored
 * under this browser's guest id are moved onto that account.
 */
export const resolveOwner = cache(async (createGuest = false) => {
  // Better Auth checks expiry with Date.now(). Wait for the request first so
  // that read is not treated as prerender time.
  await connection();
  await ensureDbReady();
  const accountId = await readAccountId();
  if (accountId) {
    const guestId = await getSessionId();
    if (guestId && guestId !== accountId) {
      await claimGuestData(db, guestId, accountId);
    }
    return { ownerId: accountId, accountId };
  }
  const ownerId = createGuest ? await ensureSessionId() : await getSessionId();
  return { ownerId, accountId: null as string | null };
});

export async function resolveOwnerId(options: { createGuest: true }): Promise<string>;
export async function resolveOwnerId(options?: { createGuest?: boolean }): Promise<string | null>;
export async function resolveOwnerId(options?: { createGuest?: boolean }) {
  const { ownerId } = await resolveOwner(options?.createGuest ?? false);
  return ownerId;
}
