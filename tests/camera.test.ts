import { describe, expect, it } from 'vitest';
import { clampZoom, screenToWorld, worldToScreen, zoomAt } from '../src/board/camera';

const cam = { x: 120, y: -40, zoom: 1.7 };

describe('camera', () => {
  it('screen to world and back returns the same point', () => {
    const w = screenToWorld(cam, 333, 217);
    const s = worldToScreen(cam, w.x, w.y);
    expect(s.x).toBeCloseTo(333);
    expect(s.y).toBeCloseTo(217);
  });

  it('zooming at a point keeps that point fixed on screen', () => {
    const before = screenToWorld(cam, 400, 300);
    const next = zoomAt(cam, 400, 300, 3);
    const after = worldToScreen(next, before.x, before.y);
    expect(after.x).toBeCloseTo(400);
    expect(after.y).toBeCloseTo(300);
    expect(next.zoom).toBe(3);
  });

  it('clamps zoom to 0.1..4', () => {
    expect(clampZoom(50)).toBe(4);
    expect(clampZoom(0.001)).toBe(0.1);
  });
});
