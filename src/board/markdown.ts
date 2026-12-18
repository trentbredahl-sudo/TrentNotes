import type { Block, Board, Id, Item } from './types';
import { childrenOf, labelOf, pathOf } from './model';
import { isEmptyDoc } from './doc';
import { liveLinks } from './links';
import { parsePadLines } from './checks';
import { findState } from './project';
import { PRIORITY_NAMES } from './priority';
import { isReal } from './asks';
import { needsRun, usageLine } from './requests';

const tagOf = (n: Item) => (n.priority ? ` [${PRIORITY_NAMES[n.priority]}]` : '');

function askLines(n: Item): string[] {
  return (n.asks ?? []).filter(isReal).flatMap((a) => {
    const one = (s: string) => s.trim().replace(/\s*\n\s*/g, ' ');
    const who = `${a.from === 'owner' ? 'Question for agents' : 'Question for the owner'}${a.urgent ? ' (urgent)' : ''}`;
    return [`- ${who}: ${one(a.q)}`, `  Answer: ${a.a.trim() ? one(a.a) : 'waiting'}`];
  });
}

function requestLines(n: Item): string[] {
  const r = n.request;
  if (!r || !r.text.trim()) return [];
  const one = (s: string) => s.trim().replace(/\s*\n\s*/g, ' ');
  const out = [`- Agent request: ${one(r.text)}${r.branch ? ` (branch ${r.branch})` : ''}`];
  for (const t of r.turns) {
    if (t.from === 'owner') out.push(`  You: ${one(t.text)}`);
    else out.push(`  Agent (${t.outcome ?? 'done'}${t.usage ? `; ${usageLine(t.usage)}` : ''}): ${one(t.text)}`);
  }
  if (needsRun(r)) out.push('  Waiting for the next agent run');
  return out;
}

const byName = (a: Item, b: Item) =>
  labelOf(a).localeCompare(labelOf(b), undefined, { sensitivity: 'base' });

function padLines(n: Item): string[] {
  return parsePadLines(n.title.replace(/\r\n/g, '\n'))
    .map((l) => (l.check === null ? l.text.trim() : `- [${l.check ? 'x' : ' '}] ${l.text.trim()}`))
    .filter((l) => l.length > 0);
}

function simpleLine(n: Item): string {
  if (n.mode === 'pad') {
    const only = padLines(n)[0] ?? '';
    if (only.startsWith('- [')) return only + tagOf(n);
  }
  return `- ${labelOf(n)}${tagOf(n)}`;
}

function isSimpleNote(n: Item): boolean {
  if (n.asks?.some(isReal)) return false;
  if (n.request?.text.trim()) return false;
  if (n.mode === 'pad') return padLines(n).length <= 1;
  return isEmptyDoc(n.doc);
}

function escapeCell(s: string): string {
  return s.replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
}

function cleanBlankLines(lines: string[]): string[] {
  const out: string[] = [];
  for (const line of lines) {
    if (line === '' && (out.length === 0 || out[out.length - 1] === '')) continue;
    out.push(line);
  }
  while (out.length > 0 && out[out.length - 1] === '') out.pop();
  return out;
}

function renderBlockLines(doc: Block[]): string[] {
  const raw: string[] = [];
  for (const b of doc) {
    if (b.type === 'text') {
      raw.push(b.text.trim() === '' ? '' : b.text);
    } else if (b.type === 'h1') {
      raw.push(`#### ${b.text}`);
    } else if (b.type === 'h2') {
      raw.push(`##### ${b.text}`);
    } else if (b.type === 'h3') {
      raw.push(`###### ${b.text}`);
    } else if (b.type === 'bullet') {
      raw.push(`- ${b.text}`);
    } else if (b.type === 'check') {
      raw.push(b.done ? `- [x] ~~${b.text}~~` : `- [ ] ${b.text}`);
    } else if (b.type === 'select') {
      const label = b.text.trim();
      const val = b.value.trim();
      if (label && val) raw.push(`${label}: ${val}`);
      else if (label) raw.push(`${label}: None`);
      else if (val) raw.push(val);
      else raw.push('None');
    } else if (b.type === 'table') {
      raw.push('');
      raw.push(`| ${b.cols.map((c) => escapeCell(c.name)).join(' | ')} |`);
      raw.push(`| ${b.cols.map(() => '---').join(' | ')} |`);
      for (const row of b.rows) {
        const cells = b.cols.map((_, ci) => escapeCell(row[ci] ?? ''));
        raw.push(`| ${cells.join(' | ')} |`);
      }
      raw.push('');
    }
  }
  return cleanBlankLines(raw);
}

/** A note's whole text for the clipboard: a pad's text as typed; otherwise the title, then its notepad. */
export function noteText(n: Item): string {
  if (n.mode === 'pad') return n.title.replace(/\r\n/g, '\n');
  const body = renderBlockLines(n.doc ?? []);
  return [n.title.trim(), ...(body.length ? ['', ...body] : [])].join('\n');
}

function renderBucketNotes(notes: Item[], out: string[]): void {
  const sorted = [...notes].sort(byName);
  const simple = sorted.filter(isSimpleNote);
  const detailed = sorted.filter((n) => !isSimpleNote(n));

  for (const n of simple) {
    out.push(simpleLine(n));
  }

  for (const n of detailed) {
    const body = n.mode === 'pad' ? padLines(n).slice(1) : renderBlockLines(n.doc ?? []);
    out.push('', `### ${labelOf(n)}${tagOf(n)}`);
    for (const line of [...body, ...askLines(n), ...requestLines(n)]) out.push(line);
  }
}

function noteRef(board: Board, id: Id): string {
  const item = board.items[id];
  const label = item ? labelOf(item) : 'Untitled';
  const path = pathOf(board, id);
  return path.length ? `${path.join(' > ')} > ${label}` : label;
}

/** Sibling buckets in flow order: each chain of arrows from its start, then the rest by name. */
function flowOrder(board: Board, buckets: Item[]): Item[] {
  const ids = new Set(buckets.map((b) => b.id));
  const flows = liveLinks(board).filter((l) => l.flow && ids.has(l.a) && ids.has(l.b));
  const hasIn = new Set(flows.map((l) => l.b));
  const out: Item[] = [];
  const seen = new Set<Id>();
  const visit = (b: Item) => {
    if (seen.has(b.id)) return;
    seen.add(b.id);
    out.push(b);
    for (const l of flows) if (l.a === b.id) visit(board.items[l.b]);
  };
  const sorted = [...buckets].sort(byName);
  for (const b of sorted) if (!hasIn.has(b.id) && flows.some((l) => l.a === b.id)) visit(b);
  for (const b of sorted) visit(b);
  return out;
}

/** One-way Markdown export of the board (excludes recycle bin). */
export function boardToMarkdown(board: Board): string {
  const out: string[] = ['# Trent Notes'];

  // The State pad comes first, in full.
  const state = findState(board);
  if (state) {
    out.push('', '## State');
    for (const line of padLines(state).slice(1)) out.push(line);
  }

  const topNotes = childrenOf(board, null).filter((i) => i.kind === 'note' && i.id !== state?.id);
  if (topNotes.length) {
    out.push('', '## Top level');
    renderBucketNotes(topNotes, out);
  }

  const walkBuckets = (parent: Id | null, prefix: string[]): void => {
    const buckets = flowOrder(
      board,
      childrenOf(board, parent).filter((i) => i.kind === 'bucket'),
    );
    for (const b of buckets) {
      const path = [...prefix, b.title];
      out.push('', `## ${path.join(' > ')}`);
      const notes = childrenOf(board, b.id).filter((i) => i.kind === 'note');
      renderBucketNotes(notes, out);
      walkBuckets(b.id, path);
    }
  };
  walkBuckets(null, []);

  const links = liveLinks(board);
  if (links.length) {
    const linkLines = links
      .map((l) => `${noteRef(board, l.a)} ${l.flow ? '->' : '<->'} ${noteRef(board, l.b)}`)
      .sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base' }));
    out.push('', '## Links');
    for (const line of linkLines) {
      out.push(`- ${line}`);
    }
  }

  return cleanBlankLines(out).join('\n') + '\n';
}
