import { describe, expect, it } from 'vitest';
import {
  applyPrefix,
  backspaceEmpty,
  checkCount,
  insertLineAfter,
  toggleCheck,
  toggleDone,
} from '../src/board/lines';

describe('lines', () => {
  it('Enter carries the checkbox setting to the new line', () => {
    const start = [{ text: 'Task 1', check: true, done: true }];
    const res = insertLineAfter(start, 0);
    expect(res.focus).toBe(1);
    expect(res.lines).toEqual([
      { text: 'Task 1', check: true, done: true },
      { text: '', check: true, done: false },
    ]);

    const plain = insertLineAfter([{ text: 'Plain', check: false, done: false }], 0);
    expect(plain.lines[1].check).toBe(false);
  });

  it('Backspace removes an empty line but never the last one', () => {
    const two = [
      { text: 'First', check: false, done: false },
      { text: '', check: true, done: false },
    ];
    const r1 = backspaceEmpty(two, 1);
    expect(r1.focus).toBe(0);
    expect(r1.lines).toEqual([{ text: 'First', check: false, done: false }]);

    const r2 = backspaceEmpty([{ text: '', check: true, done: false }], 0);
    expect(r2.focus).toBe(0);
    expect(r2.lines).toEqual([{ text: '', check: false, done: false }]);
  });

  it('converts both typed prefixes to a checkbox line', () => {
    const base = { text: '', check: false, done: false };
    expect(applyPrefix(base, '[] Buy milk')).toEqual({ text: 'Buy milk', check: true, done: false });
    expect(applyPrefix(base, '- [ ] Test deck')).toEqual({ text: 'Test deck', check: true, done: false });
    expect(applyPrefix(base, 'Regular text')).toEqual({ text: 'Regular text', check: false, done: false });
  });

  it('toggles checkbox and done, and computes checkCount', () => {
    let lines = [{ text: 'Item', check: false, done: false }];
    lines = toggleCheck(lines, 0);
    expect(lines[0]).toEqual({ text: 'Item', check: true, done: false });
    lines = toggleDone(lines, 0);
    expect(lines[0]).toEqual({ text: 'Item', check: true, done: true });
    expect(checkCount(lines)).toEqual({ done: 1, total: 1 });
  });
});
