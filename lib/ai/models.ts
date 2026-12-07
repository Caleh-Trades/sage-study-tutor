import type { LanguageModel } from "ai";

/**
 * Model registry. Values are AI Gateway ids ("provider/model"), so switching
 * providers is an env change. To call a provider directly instead, install e.g.
 * `@ai-sdk/openai` and return `openai("model-id")` here.
 *
 * - smart: one-off, quality-critical jobs (notes, homework, grading)
 * - fast:  the live tutor chat, where latency matters
 */
export const models = {
  smart: (process.env.AI_SMART_MODEL ?? "openai/gpt-5-mini") as LanguageModel,
  fast: (process.env.AI_FAST_MODEL ?? "openai/gpt-5-mini") as LanguageModel,
} as const;
