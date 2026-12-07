import { gateway, generateSpeech } from "ai";

const fail = (status: number, error: string) =>
  Response.json({ error }, { status });

export function cleanTextForSpeech(raw: string): string {
  return raw
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/\*([^*]+)\*/g, "$1")
    .replace(/_{3,}/g, "blank")
    .replace(/Δ/g, "delta ")
    .replace(/≈/g, " is approximately ")
    .replace(/→|->/g, " leads to ")
    .replace(/≥/g, " greater than or equal to ")
    .replace(/≤/g, " less than or equal to ")
    .replace(/≠/g, " not equal to ")
    .replace(/^[\s•\-*]+/gm, "")
    .replace(/[^\p{L}\p{N}\p{P}\p{Z}\n]/gu, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export async function POST(req: Request) {
  let body: { text?: string; voice?: string };
  try {
    body = await req.json();
  } catch {
    return fail(400, "Invalid JSON body.");
  }

  const spokenText = cleanTextForSpeech(body.text ?? "");
  if (!spokenText) {
    return fail(400, "Missing text to synthesize.");
  }

  try {
    const result = await generateSpeech({
      model: gateway.speech(process.env.AI_TTS_MODEL ?? "openai/tts-1"),
      text: spokenText.slice(0, 1500),
      voice: body.voice || "nova",
    });

    return new Response(Buffer.from(result.audio.uint8Array), {
      status: 200,
      headers: {
        "Content-Type": result.audio.mediaType || "audio/mpeg",
        "Cache-Control": "private, max-age=3600",
      },
    });
  } catch (e) {
    return fail(
      502,
      e instanceof Error ? e.message : "Failed to synthesize speech.",
    );
  }
}
