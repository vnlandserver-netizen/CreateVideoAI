/**
 * Resolve the film frame that should be rendered for an elapsed export time.
 * The last frame is always rendered even when the browser clock reaches the
 * nominal end before the main-thread loop gets another turn. This avoids
 * ending the capture with a stale penultimate frame after a temporary stall.
 */
export function getDueExportFrame(elapsedMs: number, frameDurationMs: number, filmFrames: number): number {
  if (!Number.isFinite(elapsedMs)) throw new RangeError("elapsedMs must be finite.");
  if (!Number.isFinite(frameDurationMs) || frameDurationMs <= 0) throw new RangeError("frameDurationMs must be positive and finite.");
  if (!Number.isSafeInteger(filmFrames) || filmFrames < 1) throw new RangeError("filmFrames must be a positive safe integer.");
  return Math.max(0, Math.min(filmFrames - 1, Math.floor(elapsedMs / frameDurationMs)));
}
