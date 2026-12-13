import type { Camera } from './types';

export const MIN_ZOOM = 0.1;
export const MAX_ZOOM = 4;

export interface Point {
  x: number;
  y: number;
}

export function clampZoom(z: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));
}

export function screenToWorld(cam: Camera, sx: number, sy: number): Point {
  return { x: (sx - cam.x) / cam.zoom, y: (sy - cam.y) / cam.zoom };
}

export function worldToScreen(cam: Camera, wx: number, wy: number): Point {
  return { x: wx * cam.zoom + cam.x, y: wy * cam.zoom + cam.y };
}

/** Returns a new camera at `zoom`, keeping the world point under (sx, sy) fixed on screen. */
export function zoomAt(cam: Camera, sx: number, sy: number, zoom: number): Camera {
  const z = clampZoom(zoom);
  const w = screenToWorld(cam, sx, sy);
  return { zoom: z, x: sx - w.x * z, y: sy - w.y * z };
}

/** Camera with `zoom` that puts world point `w` under screen point `s`. */
export function cameraKeeping(w: Point, s: Point, zoom: number): Camera {
  const z = clampZoom(zoom);
  return { zoom: z, x: s.x - w.x * z, y: s.y - w.y * z };
}
