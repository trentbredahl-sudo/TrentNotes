import { describe, expect, it } from 'vitest';
import { noteText } from '../src/board/markdown';
import type { Item } from '../src/board/types';

const base = { id: 'n', kind: 'note', parent: null, x: 0, y: 0, w: 100, h: 40 } as const;

describe('noteText', () => {
  it('copies a pad as typed, blank lines kept', () => {
    const pad = { ...base, mode: 'pad', title: 'Top\r\n\r\n[x] Done thing\nLast' } as Item;
    expect(noteText(pad)).toBe('Top\n\n[x] Done thing\nLast');
  });

  it('copies a portal title, then its notepad', () => {
    const note = {
      ...base,
      title: 'Plan',
      doc: [
        { type: 'text', text: 'First line' },
        { type: 'check', text: 'Buy milk', done: false },
      ],
    } as Item;
    expect(noteText(note)).toBe('Plan\n\nFirst line\n- [ ] Buy milk');
  });

  it('copies a bare title when the notepad is empty', () => {
    expect(noteText({ ...base, title: 'Just this' } as Item)).toBe('Just this');
  });
});
