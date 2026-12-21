export type BoundedResponseBytes =
  | { ok: true; bytes: Uint8Array }
  | { ok: false; reason: "too-large" | "unavailable" | "read-error" };

/**
 * Read at most maxBytes from an upstream response body and stop as soon as the
 * actual streamed byte count exceeds the cap. Chunks are concatenated once
 * after completion, so peak temporary memory is bounded to roughly twice the
 * configured cap. Content-Length is only an early-rejection hint; streamed
 * bytes are always counted because upstream servers may omit or misstate it.
 */
export async function readBoundedResponseBytes(response: Response, maxBytes: number): Promise<BoundedResponseBytes> {
  if (!Number.isSafeInteger(maxBytes) || maxBytes < 1) {
    throw new RangeError("maxBytes must be a positive safe integer.");
  }

  const declaredLengthHeader = response.headers.get("content-length");
  if (declaredLengthHeader !== null && /^\d+$/.test(declaredLengthHeader.trim())) {
    const declaredLength = Number(declaredLengthHeader);
    if (Number.isSafeInteger(declaredLength) && declaredLength > maxBytes) {
      await response.body?.cancel().catch(() => undefined);
      return { ok: false, reason: "too-large" };
    }
  }

  if (!response.body) return { ok: false, reason: "unavailable" };

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      totalBytes += value.byteLength;
      if (totalBytes > maxBytes) {
        await reader.cancel().catch(() => undefined);
        return { ok: false, reason: "too-large" };
      }
      chunks.push(value);
    }
  } catch {
    await reader.cancel().catch(() => undefined);
    return { ok: false, reason: "read-error" };
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return { ok: true, bytes };
}


export type BoundedResponseJson =
  | { ok: true; value: unknown }
  | { ok: false; reason: "too-large" | "unavailable" | "read-error" | "invalid-json" };

/** Parse a provider JSON response only after enforcing an upstream byte limit. */
export async function readBoundedResponseJson(response: Response, maxBytes: number): Promise<BoundedResponseJson> {
  const bounded = await readBoundedResponseBytes(response, maxBytes);
  if (!bounded.ok) return bounded;
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(bounded.bytes);
    return { ok: true, value: JSON.parse(text) as unknown };
  } catch {
    return { ok: false, reason: "invalid-json" };
  }
}
