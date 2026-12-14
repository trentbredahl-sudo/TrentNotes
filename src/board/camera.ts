import type { Camera } from './types';

// The board is drawn at a compact scale (small text), so zoom reaches further in and out.
export const MIN_ZOOM = 0.05;
export const MAX_ZOOM = 8;
/** Fit never zooms in past this, so one small note does not fill the screen. */
export const FIT_MAX_ZOOM = 3;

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

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Camera that shows `box` inside a window, leaving `margin` pixels on each side. */
export function fitCamera(
  box: Box,
  width: number,
  height: number,
  margin: { top: number; right: number; bottom: number; left: number },
): Camera {
  const availW = Math.max(1, width - margin.left - margin.right);
  const availH = Math.max(1, height - margin.top - margin.bottom);
  const zoom = clampZoom(Math.min(availW / Math.max(1, box.w), availH / Math.max(1, box.h), FIT_MAX_ZOOM));
  return {
    zoom,
    x: margin.left + (availW - box.w * zoom) / 2 - box.x * zoom,
    y: margin.top + (availH - box.h * zoom) / 2 - box.y * zoom,
  };
}

/** Camera with `zoom` that puts world point `w` under screen point `s`. */
export function cameraKeeping(w: Point, s: Point, zoom: number): Camera {
  const z = clampZoom(zoom);
  return { zoom: z, x: s.x - w.x * z, y: s.y - w.y * z };
}
