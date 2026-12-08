/**
 * Production accounts need a shared Postgres database and a signing secret.
 * Local development can use the embedded database without extra configuration.
 * Guest study keeps working when this is false.
 */
export function accountsConfigured() {
  if (process.env.NODE_ENV !== "production") return true;
  const secret = process.env.BETTER_AUTH_SECRET;
  const url = process.env.DATABASE_URL;
  if (!secret || !url) return false;
  if (/(?:localhost|127\.0\.0\.1)/i.test(url)) return false;
  return true;
}

export function authSecret() {
  if (process.env.BETTER_AUTH_SECRET) return process.env.BETTER_AUTH_SECRET;
  if (process.env.NODE_ENV === "production") {
    throw new Error("BETTER_AUTH_SECRET is not set.");
  }
  return "dev-only-sage-study-tutor-secret-not-for-production";
}
