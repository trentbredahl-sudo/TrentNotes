import { describe, expect, it } from 'vitest';
import { clampZoom, fitCamera, screenToWorld, worldToScreen, zoomAt } from '../src/board/camera';
import { rippleOffset } from '../src/board/dots';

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

  it('fitCamera puts the whole box inside the margins', () => {
    const m = { top: 90, right: 40, bottom: 100, left: 40 };
    const box = { x: -500, y: -300, w: 2000, h: 1200 };
    const c = fitCamera(box, 1000, 800, m);
    const tl = worldToScreen(c, box.x, box.y);
    const br = worldToScreen(c, box.x + box.w, box.y + box.h);
    expect(tl.x).toBeGreaterThanOrEqual(m.left - 0.01);
    expect(tl.y).toBeGreaterThanOrEqual(m.top - 0.01);
    expect(br.x).toBeLessThanOrEqual(1000 - m.right + 0.01);
    expect(br.y).toBeLessThanOrEqual(800 - m.bottom + 0.01);
  });

  it('ripple never shifts a dot more than 4px and ignores far dots', () => {
    const movers = [
      { x: 0, y: 0, speed: 5000 },
      { x: 5, y: 0, speed: 5000 },
    ];
    const near = rippleOffset(10, 0, movers);
    expect(Math.hypot(near.dx, near.dy)).toBeLessThanOrEqual(4.0001);
    expect(near.dx).toBeGreaterThan(0);
    const far = rippleOffset(400, 0, movers);
    expect(far).toEqual({ dx: 0, dy: 0 });
  });

  it('clamps zoom to 0.05..8', () => {
    expect(clampZoom(50)).toBe(8);
    expect(clampZoom(0.001)).toBe(0.05);
  });
});
