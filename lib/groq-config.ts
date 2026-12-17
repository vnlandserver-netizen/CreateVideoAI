export const GROQ_MODELS = [
  "openai/gpt-oss-20b",
  "openai/gpt-oss-120b",
  "qwen/qwen3.8-27b"
] as const;

export type GroqModel = (typeof GROQ_MODELS)[number];
export const DEFAULT_GROQ_MODEL: GroqModel = "openai/gpt-oss-20b";

export function isGroqModel(value: string | undefined): value is GroqModel {
  return typeof value === "string" && GROQ_MODELS.some((model) => model === value);
}

export function resolveGroqModel(requested?: string, configured?: string): GroqModel {
  if (isGroqModel(requested)) return requested;
  if (isGroqModel(configured)) return configured;
  return DEFAULT_GROQ_MODEL;
}

/** Current Groq Structured Outputs documentation lists all allowlisted models in strict mode. */
export function supportsStrictStructuredOutputs(model: GroqModel): boolean {
  return GROQ_MODELS.includes(model);
}
