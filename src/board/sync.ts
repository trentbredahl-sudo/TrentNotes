import type { Board } from './types';

/** What one sync check should do. */
export type SyncAction = 'noop' | 'pull' | 'push' | 'conflict';

export interface SyncInput {
  /** sha of board.json when this device last synced, or null if it never has. */
  knownSha: string | null;
  /** sha of board.json on GitHub now, or null if the file does not exist yet. */
  remoteSha: string | null;
  /** The local board differs from what was last synced. */
  dirty: boolean;
  /** The local board is still the untouched starter board. */
  localIsSeed: boolean;
}

/**
 * Decides one sync step. Never chooses to overwrite unsynced local work:
 * when both sides changed, the answer is `conflict` and the owner picks.
 */
export function decide({ knownSha, remoteSha, dirty, localIsSeed }: SyncInput): SyncAction {
  if (remoteSha === null) return 'push';
  if (remoteSha === knownSha) return dirty ? 'push' : 'noop';
  if (knownSha === null) return localIsSeed ? 'pull' : 'conflict';
  return dirty ? 'conflict' : 'pull';
}

/** True when the board only holds the three starter hint notes. Moving them is not work worth keeping. */
export function isSeedLike(board: Board): boolean {
  const ids = Object.keys(board.items).sort();
  if (ids.join(',') !== 'n1,n2,n3') return false;
  const titles = [['Drag me'], ['One finger or middle drag to pan', 'Drag empty space to pan'], ['Wheel or pinch to zoom']];
  if (!ids.every((id, i) => titles[i].includes(board.items[id].title))) return false;
  return board.trash.length === 0 && board.links.length === 0;
}

/** A fast 53-bit string hash (cyrb53), as hex. Used to tell whether the board changed since the last sync. */
export function hashText(text: string, seed = 0): string {
  let h1 = 0xdeadbeef ^ seed;
  let h2 = 0x41c6ce57 ^ seed;
  for (let i = 0; i < text.length; i++) {
    const ch = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(16);
}

/** UTF-8 text to base64 (the GitHub contents API format). Safe for emoji and accents. */
export function encodeText(text: string): string {
  return encodeBytes(new TextEncoder().encode(text));
}

export function encodeBytes(bytes: Uint8Array): string {
  let bin = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) {
    bin += String.fromCharCode(...bytes.subarray(i, i + step));
  }
  return btoa(bin);
}

/** base64 (GitHub may wrap it with newlines) to UTF-8 text. */
export function decodeText(b64: string): string {
  return new TextDecoder().decode(decodeBytes(b64));
}

export function decodeBytes(b64: string): Uint8Array {
  const bin = atob(b64.replace(/\s+/g, ''));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/** Parses "owner/name" (also accepts a pasted github.com URL). Returns null when it is not a repo. */
export function parseRepo(input: string): { owner: string; name: string } | null {
  const cleaned = input
    .trim()
    .replace(/^https?:\/\/github\.com\//i, '')
    .replace(/\.git$/i, '')
    .replace(/\/+$/, '');
  const m = /^([A-Za-z0-9](?:[A-Za-z0-9-]{0,38}))\/([A-Za-z0-9._-]{1,100})$/.exec(cleaned);
  if (!m || m[2] === '.' || m[2] === '..') return null;
  return { owner: m[1], name: m[2] };
}
