/** The grid that snapping, pushes and Fit to text land on. Dots are drawn every two grid squares. */
export const GRID_SIZES = [7, 14, 28, 56, 112] as const;
export type GridSize = (typeof GRID_SIZES)[number];
export const DEFAULT_GRID: GridSize = 7;

/** Fit to text never rounds a note up by more than this, so a big grid does not make huge notes. */
export const FIT_GRID_MAX = 14;

let current: GridSize = DEFAULT_GRID;

export function gridSize(): GridSize {
  return current;
}

export function isGridSize(v: unknown): v is GridSize {
  return GRID_SIZES.includes(v as GridSize);
}

export function setGridSize(v: number): void {
  current = isGridSize(v) ? v : DEFAULT_GRID;
}
