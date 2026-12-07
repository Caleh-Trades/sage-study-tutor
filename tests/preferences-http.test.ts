import { describe, expect, it } from "vitest";
import { readJsonSafe } from "@/lib/http";
import {
  clampVoiceSpeed,
  normalizePalette,
  normalizeThemeMode,
} from "@/lib/preferences";

describe("theme, palette, and voice speed preferences", () => {
  it("normalizes theme mode and falls back to system for unknown values", () => {
    expect(normalizeThemeMode("light")).toBe("light");
    expect(normalizeThemeMode("sepia")).toBe("sepia");
    expect(normalizeThemeMode("dark")).toBe("dark");
    expect(normalizeThemeMode("system")).toBe("system");
    expect(normalizeThemeMode("midnight")).toBe("system");
    expect(normalizeThemeMode(null)).toBe("system");
  });

  it("normalizes accent palettes and falls back to indigo for unknown values", () => {
    expect(normalizePalette("indigo")).toBe("indigo");
    expect(normalizePalette("ocean")).toBe("ocean");
    expect(normalizePalette("emerald")).toBe("emerald");
    expect(normalizePalette("rose")).toBe("rose");
    expect(normalizePalette("sunset")).toBe("indigo");
    expect(normalizePalette(undefined)).toBe("indigo");
  });

  it("clamps voiceover speeds to the nearest preset option", () => {
    expect(clampVoiceSpeed(0.75)).toBe(0.75);
    expect(clampVoiceSpeed("1.25")).toBe(1.25);
    expect(clampVoiceSpeed(1.48)).toBe(1.5);
    expect(clampVoiceSpeed(3)).toBe(2);
    expect(clampVoiceSpeed(0.1)).toBe(0.75);
    expect(clampVoiceSpeed("not-a-number")).toBe(1);
    expect(clampVoiceSpeed(null)).toBe(1);
  });
});

describe("readJsonSafe", () => {
  it("parses valid 200 JSON responses cleanly", async () => {
    const res = new Response(JSON.stringify({ ok: true, count: 3 }), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
    const out = await readJsonSafe<{ ok: boolean; count: number }>(res);
    expect(out.errorText).toBeNull();
    expect(out.data).toEqual({ ok: true, count: 3 });
  });

  it("extracts server error message from non-2xx JSON payloads", async () => {
    const res = new Response(JSON.stringify({ error: "Document is not ready." }), {
      status: 422,
      headers: { "Content-Type": "application/json" },
    });
    const out = await readJsonSafe<{ error?: string }>(res);
    expect(out.errorText).toBe("Document is not ready.");
  });

  it("handles plain-text Vercel 504 timeout responses gracefully without throwing SyntaxError", async () => {
    const res = new Response(
      "An error occurred with your deployment\n\nFUNCTION_INVOCATION_TIMEOUT",
      { status: 504, headers: { "Content-Type": "text/plain" } },
    );
    const out = await readJsonSafe(res);
    expect(out.data).toBeNull();
    expect(out.errorText).toBe(
      "The server timed out while generating. Please tap Retry.",
    );
  });

  it("explains a plain-text Vercel 413 payload limit", async () => {
    const res = new Response(
      "Request Entity Too Large\n\nFUNCTION_PAYLOAD_TOO_LARGE\n\niad1::example",
      { status: 413, headers: { "Content-Type": "text/plain" } },
    );
    const out = await readJsonSafe(res);
    expect(out.data).toBeNull();
    expect(out.errorText).toBe(
      "This PDF is larger than the 4.5 MB request limit. Please try a smaller file.",
    );
  });

  it("handles empty 502 responses gracefully", async () => {
    const res = new Response("", { status: 502 });
    const out = await readJsonSafe(res);
    expect(out.data).toBeNull();
    expect(out.errorText).toBe("Request failed (HTTP 502).");
  });
});
