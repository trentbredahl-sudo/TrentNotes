import { describe, expect, it } from 'vitest';
import { addChecks, allChecked, hasChecks, parsePadLines, removeChecks, toggleCheckLine } from '../src/board/checks';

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

  it('adds a box to every line with text, keeping ticks and blank lines', () => {
    expect(addChecks('milk\n\n- eggs\n[x] bread\n  tea')).toBe('[ ] milk\n\n[ ] eggs\n[x] bread\n  [ ] tea');
    expect(addChecks('[ ] a\n[x] b')).toBe('[ ] a\n[x] b');
  });

  it('removes every box and keeps the text', () => {
    expect(removeChecks('[ ] milk\n\n- [x] eggs\nplain\n  [X] tea')).toBe('milk\n\neggs\nplain\n  tea');
  });

  it('knows when every line already has a box', () => {
    expect(allChecked('[ ] a\n\n[x] b')).toBe(true);
    expect(allChecked('[ ] a\nb')).toBe(false);
    expect(allChecked('plain')).toBe(false);
    expect(allChecked('')).toBe(false);
    expect(allChecked(removeChecks(addChecks('a\nb')))).toBe(false);
    expect(allChecked(addChecks('a\nb'))).toBe(true);
  });
});
