export const MIN_ACCESS_CODE_LENGTH = 16;

const PLACEHOLDER_PATTERN = /^(?:replace|change|change[-_ ]?me|your|example|default|todo|demo|sample|placeholder|put[-_ ]?your|insert[-_ ]|set[-_ ]?me|use[-_ ]?a[-_ ]?long|use[-_ ]?your)[-_ ]/i;
const KNOWN_PLACEHOLDERS = new Set([
  "use_a_long_random_secret_here",
  "your_private_access_code",
  "replace_with_at_least_16_random_characters",
  "change_me_to_a_random_secret",
  "insert_a_random_secret_here"
]);

export function isAccessCodeConfigured(value: string | undefined): value is string {
  if (typeof value !== "string" || value !== value.trim() || value.length < MIN_ACCESS_CODE_LENGTH || value.length > 512) return false;
  return !PLACEHOLDER_PATTERN.test(value) && !KNOWN_PLACEHOLDERS.has(value.toLowerCase());
}


const API_KEY_PLACEHOLDER_PATTERN = /^(?:gsk_)?(?:replace|your|example|default|todo|demo|sample|placeholder|put[-_ ]?your|insert[-_ ]|set[-_ ]?me)[-_ ]/i;
const KNOWN_API_KEY_PLACEHOLDERS = new Set([
  "gsk_replace_this_with_your_key",
  "gsk_your_key_here",
  "gsk_your_real_key_here",
  "your_groq_api_key_here",
  "replace_with_your_groq_key"
]);

/** Reject empty/example API key values so the health indicator matches a usable configuration. */
export function isGroqApiKeyConfigured(value: string | undefined): value is string {
  if (typeof value !== "string" || !value.trim()) return false;
  const normalized = value.trim().toLowerCase();
  return !API_KEY_PLACEHOLDER_PATTERN.test(normalized) && !KNOWN_API_KEY_PLACEHOLDERS.has(normalized);
}
