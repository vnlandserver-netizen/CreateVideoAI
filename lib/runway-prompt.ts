/** Runway documents promptText as 1..1000 UTF-16 code units. */
export const RUNWAY_PROMPT_MAX_LENGTH = 1000;

function sliceUtf16Safely(value: string, maxLength: number): string {
  if (maxLength <= 0) return "";
  if (value.length <= maxLength) return value;
  let result = value.slice(0, maxLength);
  const last = result.charCodeAt(result.length - 1);
  // Do not leave a dangling high surrogate at the end of the string.
  if (last >= 0xd800 && last <= 0xdbff) result = result.slice(0, -1);
  return result;
}

/**
 * Prioritizes the owner's prompt, then appends as much selected-scene context
 * as fits. `String.length` intentionally matches the provider's UTF-16 limit.
 */
export function buildRunwayPrompt(prompt: string, sceneContext: string): string {
  const userPrompt = prompt.trim();
  const context = sceneContext.trim();
  const separator = "\n\nScene continuity brief: ";
  const fallbackContext = "Original high-energy stick-figure animation scene.";
  const contextText = context || fallbackContext;
  const boundedPrompt = sliceUtf16Safely(userPrompt, RUNWAY_PROMPT_MAX_LENGTH);
  const remaining = RUNWAY_PROMPT_MAX_LENGTH - boundedPrompt.length - separator.length;
  if (remaining <= 0 || !contextText) return boundedPrompt;
  const boundedContext = sliceUtf16Safely(contextText, remaining).trimEnd();
  if (!boundedContext) return boundedPrompt;
  return `${boundedPrompt}${separator}${boundedContext}`;
}
