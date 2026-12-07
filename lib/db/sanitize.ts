const SQL_OR_INTERNAL_ERROR_RE =
  /failed query:|insert into |update "|delete from |select .* from |params:\s|violates .* constraint|duplicate key value|unsupported unicode escape|relation ".*" does not exist|syntax error at or near/i;

function sanitizeString(input: string): string {
  const withoutNulls = input.replace(/\u0000/g, "");
  if (typeof withoutNulls.toWellFormed === "function") {
    return withoutNulls.toWellFormed();
  }
  return withoutNulls.replace(
    /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g,
    "\uFFFD",
  );
}

/**
 * Recursively strip NUL bytes (`\u0000`) and unpaired UTF-16 surrogates from
 * strings, arrays, and plain objects before writing to PostgreSQL/PGlite.
 */
export function stripNullBytes<T>(value: T): T {
  if (typeof value === "string") {
    return sanitizeString(value) as T;
  }
  if (value === null || typeof value !== "object") {
    return value;
  }
  if (value instanceof Date || value instanceof RegExp || ArrayBuffer.isView(value)) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => stripNullBytes(item)) as T;
  }

  const out: Record<string, unknown> = {};
  for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
    out[key] = stripNullBytes(val);
  }
  return out as T;
}

/**
 * Scrub raw SQL/Drizzle errors or oversized internal tracebacks before returning
 * error messages to API clients or UI components.
 */
export function sanitizeApiErrorMessage(
  err: unknown,
  fallback: string,
): string {
  const raw =
    err instanceof Error ? err.message : typeof err === "string" ? err : "";
  const msg = raw.trim();
  if (!msg || msg.length > 280 || SQL_OR_INTERNAL_ERROR_RE.test(msg)) {
    return fallback;
  }
  return msg;
}
