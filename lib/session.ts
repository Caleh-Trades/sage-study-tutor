import "server-only";
import { cookies } from "next/headers";
import { nanoid } from "nanoid";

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
