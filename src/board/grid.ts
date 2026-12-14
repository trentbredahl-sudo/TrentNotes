/** The grid that snapping, pushes and Fit to text land on. Dots are drawn every two grid squares. */
export const GRID_SIZES = [7, 14, 28] as const;
export type GridSize = (typeof GRID_SIZES)[number];
export const DEFAULT_GRID: GridSize = 14;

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
