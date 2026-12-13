import { describe, expect, it } from 'vitest';
import { atRest, REST, springStep } from '../src/board/spring';
import { seedBoard } from '../src/board/seed';

describe('spring', () => {
  it('reaches its target and stops', () => {
    let pos = 0;
    let vel = 0;
    for (let i = 0; i < 600; i++) [pos, vel] = springStep(pos, vel, 100, REST, 1 / 60);
    expect(atRest(pos, vel, 100)).toBe(true);
  });

  it('overshoots a little', () => {
    let pos = 0;
    let vel = 0;
    let max = 0;
    for (let i = 0; i < 300; i++) {
      [pos, vel] = springStep(pos, vel, 100, REST, 1 / 60);
      max = Math.max(max, pos);
    }
    expect(max).toBeGreaterThan(100);
    expect(max).toBeLessThan(115);
  });

  it('clamps a huge dt', () => {
    const [pos] = springStep(0, 0, 100, REST, 5);
    expect(Number.isFinite(pos)).toBe(true);
    expect(pos).toBeLessThan(100);
  });
});

describe('board', () => {
  it('seed board survives a JSON round trip', () => {
    const b = seedBoard();
    expect(JSON.parse(JSON.stringify(b))).toEqual(b);
  });
});
