/**
 * Returns the horizontal direction a prop should travel when pushed/thrown
 * away from its acting character. Coordinates are in the 960x540 world space.
 */
export function getPropActionDirection(actorX: number, propCenterX: number): -1 | 1 {
  if (!Number.isFinite(actorX) || !Number.isFinite(propCenterX)) return 1;
  return actorX <= propCenterX ? 1 : -1;
}
