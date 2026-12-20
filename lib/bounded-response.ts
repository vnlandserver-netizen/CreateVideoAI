export type BoundedResponseBytes =
  | { ok: true; bytes: Uint8Array }
  | { ok: false; reason: "too-large" | "unavailable" | "read-error" };

/**
 * Read an upstream response body without ever buffering more than maxBytes.
 * Content-Length is only an early-rejection hint; streamed bytes are always
 * counted because upstream servers may omit or misstate the header.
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
