import { sanitizeApiErrorMessage } from "@/lib/db/sanitize";

export async function readJsonSafe<T = Record<string, unknown>>(
  res: Response,
): Promise<{ data: T | null; errorText: string | null }> {
  let text = "";
  try {
    text = await res.text();
  } catch {
    return {
      data: null,
      errorText: `Could not read response (HTTP ${res.status}). Please try again.`,
    };
  }

  if (!text.trim()) {
    return {
      data: null,
      errorText: res.ok
        ? null
        : res.status === 504
          ? "The server timed out while generating. Please tap Retry."
          : res.status === 413
            ? "This PDF is larger than the 4.5 MB request limit. Please try a smaller file."
            : `Request failed (HTTP ${res.status}).`,
    };
  }

  try {
    const parsed = JSON.parse(text) as T & { error?: unknown };
    if (!res.ok) {
      const fallback = `Request failed (HTTP ${res.status}). Please try again.`;
      const apiError =
        typeof parsed === "object" &&
        parsed !== null &&
        typeof parsed.error === "string" &&
        parsed.error.trim()
          ? sanitizeApiErrorMessage(parsed.error, fallback)
          : fallback;
      return { data: parsed, errorText: apiError };
    }
    return { data: parsed, errorText: null };
  } catch {
    if (res.status === 504 || /timeout|timed out/i.test(text)) {
      return {
        data: null,
        errorText: "The server timed out while generating. Please tap Retry.",
      };
    }
    if (res.status === 413 || /FUNCTION_PAYLOAD_TOO_LARGE|Request Entity Too Large/i.test(text)) {
      return {
        data: null,
        errorText: "This PDF is larger than the 4.5 MB request limit. Please try a smaller file.",
      };
    }
    return {
      data: null,
      errorText: `Server error (HTTP ${res.status}). Please try again.`,
    };
  }
}
