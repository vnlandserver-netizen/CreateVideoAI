export interface SpriteCellRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
  row: number;
  column: number;
}

/**
 * Return a pixel-exact cell rectangle for a row-major sprite grid.
 * Remainder pixels are distributed across the last cells rather than dropped.
 */
export function getSpriteCellRect(
  imageWidth: number,
  imageHeight: number,
  rows: number,
  columns: number,
  index: number
): SpriteCellRect {
  if (!Number.isSafeInteger(imageWidth) || imageWidth <= 0 ||
      !Number.isSafeInteger(imageHeight) || imageHeight <= 0) {
    throw new Error("Image dimensions must be positive safe integers.");
  }
  if (!Number.isSafeInteger(rows) || rows < 1 || rows > 32 ||
      !Number.isSafeInteger(columns) || columns < 1 || columns > 32 ||
      rows * columns > 256) {
    throw new Error("Sprite grid must contain 1–32 rows/columns and no more than 256 cells.");
  }
  if (imageWidth < columns || imageHeight < rows) {
    throw new Error("Image is too small for the selected sprite grid.");
  }
  const cellCount = rows * columns;
  if (!Number.isSafeInteger(index) || index < 0 || index >= cellCount) {
    throw new Error("Selected sprite frame is outside the grid.");
  }

  const row = Math.floor(index / columns);
  const column = index % columns;
  const sx = Math.floor((column * imageWidth) / columns);
  const sy = Math.floor((row * imageHeight) / rows);
  const right = Math.floor(((column + 1) * imageWidth) / columns);
  const bottom = Math.floor(((row + 1) * imageHeight) / rows);
  const sw = right - sx;
  const sh = bottom - sy;
  if (sw <= 0 || sh <= 0) throw new Error("Selected sprite frame has no pixels.");

  return { sx, sy, sw, sh, row, column };
}
