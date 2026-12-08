/** Keep post-login redirects on this site. */
export function safeNextPath(value: string | null | undefined, fallback = "/lessons") {
  if (!value) return fallback;
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) {
    return fallback;
  }
  if (value.includes("://")) return fallback;
  return value;
}
