import { describe, expect, it } from 'vitest';
import { decide, decodeText, encodeText, hashText, isSeedLike, parseRepo } from '../src/board/sync';
import { seedBoard } from '../src/board/seed';

describe('decide', () => {
  it('pushes when GitHub has no board yet', () => {
    expect(decide({ knownSha: null, remoteSha: null, dirty: false, localIsSeed: false })).toBe('push');
  });

  it('does nothing when both sides match', () => {
    expect(decide({ knownSha: 'a', remoteSha: 'a', dirty: false, localIsSeed: false })).toBe('noop');
  });

  it('pushes local edits when GitHub has not moved', () => {
    expect(decide({ knownSha: 'a', remoteSha: 'a', dirty: true, localIsSeed: false })).toBe('push');
  });

  it('pulls when only GitHub moved', () => {
    expect(decide({ knownSha: 'a', remoteSha: 'b', dirty: false, localIsSeed: false })).toBe('pull');
  });

  it('asks when both sides moved', () => {
    expect(decide({ knownSha: 'a', remoteSha: 'b', dirty: true, localIsSeed: false })).toBe('conflict');
  });

  it('a new device with only the starter board takes the GitHub board', () => {
    expect(decide({ knownSha: null, remoteSha: 'b', dirty: true, localIsSeed: true })).toBe('pull');
  });

  it('a new device with its own notes asks first', () => {
    expect(decide({ knownSha: null, remoteSha: 'b', dirty: true, localIsSeed: false })).toBe('conflict');
  });
});

describe('isSeedLike', () => {
  it('knows the starter board, even moved', () => {
    const b = seedBoard();
    b.items.n1.x += 50;
    expect(isSeedLike(b)).toBe(true);
  });

  it('a board with a new note is real work', () => {
    const b = seedBoard();
    b.items.x = { ...b.items.n1, id: 'x', title: 'Buy milk' };
    expect(isSeedLike(b)).toBe(false);
  });
});

describe('text helpers', () => {
  it('base64 round-trips accents, emoji and newlines', () => {
    const text = 'Café ✓ 🙂\nline two\n';
    expect(decodeText(encodeText(text))).toBe(text);
  });

  it('decodes base64 wrapped with newlines', () => {
    const b64 = encodeText('hello world, a longer line of text');
    expect(decodeText(b64.slice(0, 10) + '\n' + b64.slice(10))).toBe('hello world, a longer line of text');
  });

  it('hash changes when text changes', () => {
    expect(hashText('abc')).toBe(hashText('abc'));
    expect(hashText('abc')).not.toBe(hashText('abd'));
  });

  it('parses repo names and pasted links', () => {
    expect(parseRepo('me/TrentNotesData')).toEqual({ owner: 'me', name: 'TrentNotesData' });
    expect(parseRepo(' https://github.com/me/notes.git ')).toEqual({ owner: 'me', name: 'notes' });
    expect(parseRepo('just-a-name')).toBeNull();
    expect(parseRepo('a/b/c')).toBeNull();
  });
});
