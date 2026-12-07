import { describe, expect, it } from "vitest";
import { SILENT_WAV, pickNewAssistantMessages } from "@/lib/audio-player";
import { parseVoiceEnabled } from "@/lib/theme-script";

describe("audio autoplay helpers", () => {
  it("silent WAV is a valid RIFF/WAVE header", () => {
    const b64 = SILENT_WAV.split(",")[1];
    const buf = Buffer.from(b64, "base64");
    expect(buf.subarray(0, 4).toString()).toBe("RIFF");
    expect(buf.subarray(8, 12).toString()).toBe("WAVE");
    expect(buf.readUInt32LE(4)).toBe(buf.length - 8);
    expect(buf.subarray(36, 40).toString()).toBe("data");
  });

  it("only picks assistant messages not already handled", () => {
    const initial = new Set(["a1"]);
    const msgs = [
      { id: "a1", role: "assistant" },
      { id: "u1", role: "user" },
      { id: "a2", role: "assistant" },
    ];
    expect(pickNewAssistantMessages(msgs, initial).map((m) => m.id)).toEqual(["a2"]);
    initial.add("a2");
    expect(pickNewAssistantMessages(msgs, initial)).toEqual([]);
  });

  it("voice-over defaults to on", () => {
    expect(parseVoiceEnabled(null)).toBe(true);
    expect(parseVoiceEnabled("false")).toBe(false);
  });
});
