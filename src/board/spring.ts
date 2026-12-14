export const MAX_DT = 1 / 30;

export interface SpringParams {
  stiffness: number;
  damping: number;
}

// Damping near 2 * sqrt(stiffness) settles without overshoot: calm, no bounce off a snap.
// Stiffer than before so a moved note arrives sooner and the stretch lasts less.
export const REST: SpringParams = { stiffness: 280, damping: 34 };
export const HELD: SpringParams = { stiffness: 420, damping: 41 };

/** One semi-implicit Euler step. Returns [pos, vel]. */
export function springStep(
  pos: number,
  vel: number,
  target: number,
  p: SpringParams,
  dt: number,
): [number, number] {
  const d = Math.min(dt, MAX_DT);
  const v = vel + (p.stiffness * (target - pos) - p.damping * vel) * d;
  return [pos + v * d, v];
}

export function atRest(pos: number, vel: number, target: number): boolean {
  return Math.abs(target - pos) < 0.05 && Math.abs(vel) < 0.5;
}
