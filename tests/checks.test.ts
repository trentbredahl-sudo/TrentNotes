import { describe, expect, it } from 'vitest';
import { hasChecks, parsePadLines, toggleCheckLine } from '../src/board/checks';

describe('pad checkboxes', () => {
  it('reads plain, open and ticked lines', () => {
    expect(parsePadLines('Title\n[ ] open\n[x] done\n- [X] dash')).toEqual([
      { check: null, text: 'Title' },
      { check: false, text: 'open' },
      { check: true, text: 'done' },
      { check: true, text: 'dash' },
    ]);
  });

  it('needs a space or line end after the box', () => {
    expect(parsePadLines('[x]y')[0].check).toBeNull();
    expect(parsePadLines('[ ]')[0]).toEqual({ check: false, text: '' });
    expect(hasChecks('just text\nmore')).toBe(false);
    expect(hasChecks('a\n[ ] b')).toBe(true);
  });

  it('toggles one line and leaves the rest', () => {
    const text = 'Bugs\n[ ] one\n- [x] two';
    expect(toggleCheckLine(text, 1)).toBe('Bugs\n[x] one\n- [x] two');
    expect(toggleCheckLine(text, 2)).toBe('Bugs\n[ ] one\n- [ ] two');
    expect(toggleCheckLine(text, 0)).toBe(text);
    expect(toggleCheckLine(text, 9)).toBe(text);
  });
});
