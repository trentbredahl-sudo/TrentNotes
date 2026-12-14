import type { Tint } from './types';

export const TINTS: { key: Tint; name: string }[] = [
  { key: 'slate', name: 'Slate' },
  { key: 'sage', name: 'Sage' },
  { key: 'moss', name: 'Moss' },
  { key: 'sand', name: 'Sand' },
  { key: 'clay', name: 'Clay' },
  { key: 'rose', name: 'Rose' },
  { key: 'plum', name: 'Plum' },
  { key: 'dusk', name: 'Dusk' },
];

const TINT_SET = new Set<string>(TINTS.map((t) => t.key));

export function isTint(v: unknown): v is Tint {
  return typeof v === 'string' && TINT_SET.has(v);
}
