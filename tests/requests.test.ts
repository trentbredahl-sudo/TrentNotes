import { describe, expect, it } from 'vitest';
import { emptyBoard, validateBoard } from '../src/board/storage';
import { boardToMarkdown } from '../src/board/markdown';
import {
  addAgentTurn,
  addOwnerTurn,
  findOpenRequests,
  needsRun,
  requestState,
  sanitizeRequest,
  shortTokens,
  totalUsage,
  usageLine,
} from '../src/board/requests';
import type { AgentRequest } from '../src/board/types';

const req = (text: string, at = '2026-12-18T10:00:00.000Z'): AgentRequest => ({ text, at, turns: [] });

describe('agent requests', () => {
  it('waits for an agent until it replies, and again after the owner replies', () => {
    let r = req('Restyle the buttons');
    expect(needsRun(r)).toBe(true);
    expect(requestState({ request: r })).toBe('waiting');
    r = addAgentTurn(r, 'Done: restyled', 'done', { tokens: 2911085, week: [3, 4], session: [15, 21], minutes: 4.7 }, 'agent/buttons');
    expect(needsRun(r)).toBe(false);
    expect(requestState({ request: r })).toBe('replied');
    expect(r.branch).toBe('agent/buttons');
    r = addOwnerTurn(r, 'Also the menus please');
    expect(needsRun(r)).toBe(true);
  });

  it('ignores an empty request', () => {
    expect(needsRun(req('  '))).toBe(false);
    expect(requestState({ request: req('') })).toBeNull();
    expect(requestState({})).toBeNull();
  });

  it('adds up usage across runs', () => {
    let r = addAgentTurn(req('x'), 'a', 'done', { tokens: 1000, week: [3, 4] });
    r = addOwnerTurn(r, 'more');
    r = addAgentTurn(r, 'b', 'stopped', { tokens: 2500, week: [4, 6] });
    expect(totalUsage(r)).toEqual({ tokens: 3500, weekPct: 3, runs: 2 });
    expect(shortTokens(2911085)).toBe('2.9M');
    expect(shortTokens(41000)).toBe('41K');
    expect(usageLine({ tokens: 2911085, week: [3, 4], session: [15, 21], minutes: 4.7, model: 'opus' })).toBe(
      'week +1% (3 to 4), session +6%, 2.9M tokens, 4.7 min, opus',
    );
  });

  it('survives saving and drops broken parts', () => {
    const board = emptyBoard();
    board.items.n = { id: 'n', kind: 'note', title: 'Card', parent: null, x: 0, y: 0, w: 100, h: 40 };
    board.items.n.request = addAgentTurn(req('Do it'), 'Done', 'done', { tokens: 5, week: [1, 2] });
    const raw = JSON.parse(JSON.stringify(board));
    raw.items.n.request.turns.push({ from: 'robot', text: 'x' });
    raw.items.n.request.turns[0].usage.week = 'bad';
    const back = validateBoard(raw)!;
    expect(back.items.n.request!.turns.length).toBe(1);
    expect(back.items.n.request!.turns[0].usage).toEqual({ tokens: 5 });
    expect(sanitizeRequest({ turns: [] })).toBeUndefined();
  });

  it('lists open requests oldest first and shows them in Markdown', () => {
    const board = emptyBoard();
    board.items.a = { id: 'a', kind: 'note', title: 'Newer', parent: null, x: 0, y: 0, w: 100, h: 40, request: req('two', '2026-12-18T12:00:00.000Z') };
    board.items.b = { id: 'b', kind: 'note', title: 'Older', parent: null, x: 0, y: 60, w: 100, h: 40, request: req('one', '2026-12-18T09:00:00.000Z') };
    board.items.c = { id: 'c', kind: 'note', title: 'Replied', parent: null, x: 0, y: 120, w: 100, h: 40, request: addAgentTurn(req('three'), 'ok', 'done') };
    expect(findOpenRequests(board).map((f) => f.item.id)).toEqual(['b', 'a']);
    const md = boardToMarkdown(board);
    expect(md).toContain('- Agent request: one');
    expect(md).toContain('Waiting for the next agent run');
    expect(md).toContain('Agent (done): ok');
  });
});
