import { createGoogleGenerativeAI } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import type { LanguageModel } from "ai";

export type ActiveProviderKind = "gemini" | "openai" | "local";

export interface ResolvedAiProvider {
  kind: ActiveProviderKind;
  modelName: string;
  model: LanguageModel | null;
  costPer1kInputUsd: number;
  costPer1kOutputUsd: number;
}

/**
 * Provider abstraction allowing seamless switching between Gemini, OpenAI,
 * and the local deterministic tool-calling engine (when no API key is set).
 */
export function resolveAiProvider(): ResolvedAiProvider {
  const pref = (process.env.AI_PROVIDER ?? "auto").toLowerCase();
  const googleKey =
    process.env.GOOGLE_GENERATIVE_AI_API_KEY || process.env.GEMINI_API_KEY;
  const openaiKey = process.env.OPENAI_API_KEY;

  if ((pref === "gemini" || pref === "auto") && googleKey) {
    const modelName = process.env.GEMINI_MODEL || "gemini-2.0-flash";
    const google = createGoogleGenerativeAI({ apiKey: googleKey });
    return {
      kind: "gemini",
      modelName,
      model: google(modelName),
      costPer1kInputUsd: 0.0001,
      costPer1kOutputUsd: 0.0004,
    };
  }

  if ((pref === "openai" || pref === "auto") && openaiKey) {
    const modelName = process.env.OPENAI_MODEL || "gpt-4o-mini";
    const openai = createOpenAI({ apiKey: openaiKey });
    return {
      kind: "openai",
      modelName,
      model: openai(modelName),
      costPer1kInputUsd: 0.00015,
      costPer1kOutputUsd: 0.0006,
    };
  }

  return {
    kind: "local",
    modelName: "twiggy-structured-tool-agent-v1",
    model: null,
    costPer1kInputUsd: 0,
    costPer1kOutputUsd: 0,
  };
}
