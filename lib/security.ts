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


const API_KEY_MEDIA_PLACEHOLDER_PATTERN = /(?:^|[_-])(?:replace|your|example|placeholder|todo|demo|sample|insert|setme)(?:[_-]|$)/i;

/** Shared browser/server guard for personal media-provider credentials. */
export function isMediaApiKeyConfigured(value: string | undefined): value is string {
  const key = value?.trim();
  return Boolean(key && key.length <= 1024 && !API_KEY_MEDIA_PLACEHOLDER_PATTERN.test(key));
}
