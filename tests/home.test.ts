import { describe, expect, it } from 'vitest';
import { emptyBoard, validateBoard } from '../src/board/storage';
import { addCard, addProjectLayout, findBucket } from '../src/board/project';
import { LOG, LOG_DONE, logChange, syncUrgent, URGENT } from '../src/board/home';
import { addAsk, answerAsk, askState } from '../src/board/asks';
import { nextInFlow } from '../src/board/links';
import { boardToMarkdown } from '../src/board/markdown';

let n = 0;
const make = () => `h${n++}`;

function project() {
  const board = emptyBoard();
  addProjectLayout(board, make, 'STATE\nGoal: x');
  const id = addCard(board, 'Feature ideas', 'Tape labels', [], make)!;
  return { board, card: board.items[id] };
}

describe('priorities and questions', () => {
  it('survive saving, and bad values are dropped', () => {
    const { board, card } = project();
    card.priority = 'extreme';
    addAsk(card, { id: 'q1', from: 'owner', q: 'Which font?', a: '', urgent: true });
    const back = validateBoard(JSON.parse(JSON.stringify(board)))!;
    expect(back.items[card.id].priority).toBe('extreme');
    expect(back.items[card.id].asks).toEqual(card.asks);
    const raw = JSON.parse(JSON.stringify(board));
    raw.items[card.id].priority = 'legendary';
    raw.items[card.id].asks = [{ id: 'q1', from: 'someone', q: 'x' }, 5];
    const bad = validateBoard(raw)!;
    expect(bad.items[card.id].priority).toBeUndefined();
    expect(bad.items[card.id].asks).toBeUndefined();
  });

  it('count as waiting until answered, and show in the text copy', () => {
    const { board, card } = project();
    expect(askState(card)).toBeNull();
    card.priority = 'high';
    addAsk(card, { id: 'q1', from: 'owner', q: 'Which font?', a: '' });
    addAsk(card, { id: 'q2', from: 'agent', q: '', a: '' });
    expect(askState(card)).toEqual({ waiting: 1, answered: 0 });
    expect(boardToMarkdown(board)).toContain('### Tape labels [High]\n- Question for agents: Which font?\n  Answer: waiting');
    expect(answerAsk(card, 'q1', ' Inter ')).toBe(true);
    expect(answerAsk(card, 'nope', 'x')).toBe(false);
    expect(askState(card)).toEqual({ waiting: 0, answered: 1 });
    expect(boardToMarkdown(board)).toContain('Answer: Inter');
  });
});

describe('Home board', () => {
  it('logs changes newest first, with details inside and a flow to Done', () => {
    const home = emptyBoard();
    const a = logChange(home, { project: 'App', summary: 'First', detail: ['More'], date: '2026-12-15' }, make);
    const b = logChange(home, { project: 'App', summary: 'Second', detail: [], date: '2026-12-15' }, make);
    const log = findBucket(home, LOG)!;
    expect(home.items[b].y).toBeLessThan(home.items[a].y);
    expect(home.items[a]).toMatchObject({ title: 'App: First', parent: log.id, flow: true });
    expect(home.items[a].doc?.map((d) => 'text' in d && d.text)).toEqual(['2026-12-15', 'More']);
    expect(nextInFlow(home, log.id)).toBe(findBucket(home, LOG_DONE)!.id);
    expect(home.items[a].y).toBeGreaterThanOrEqual(home.items[b].y + home.items[b].h);
  });

  it('repeats urgent waiting questions, and carries an answer back', () => {
    const home = emptyBoard();
    const { board, card } = project();
    addAsk(card, { id: 'q1', from: 'agent', q: 'Ship it?', a: '', urgent: true });
    addAsk(card, { id: 'q2', from: 'agent', q: 'Not urgent', a: '' });
    const boards = [{ id: 'p', name: 'Tapes', board }];
    expect([...syncUrgent(home, boards, make)]).toEqual(['home']);
    const box = findBucket(home, URGENT)!;
    const kids = () => Object.values(home.items).filter((i) => i.parent === box.id);
    expect(kids().map((k) => [k.title, k.priority])).toEqual([['Tapes: Ship it?', 'urgent']]);
    expect(syncUrgent(home, boards, make).size).toBe(0); // steady

    kids()[0].asks![0].a = 'Yes';
    expect([...syncUrgent(home, boards, make)].sort()).toEqual(['home', 'p']);
    expect(card.asks![0].a).toBe('Yes');
    expect(kids()).toHaveLength(0);
    expect(home.trash).toHaveLength(1);
  });

  it('does not bring back a copy the owner threw away', () => {
    const home = emptyBoard();
    const { board, card } = project();
    addAsk(card, { id: 'q9', from: 'agent', q: 'Hm?', a: '', urgent: true });
    const boards = [{ id: 'p', name: 'Tapes', board }];
    syncUrgent(home, boards, make);
    const copy = home.items['uq-q9'];
    delete home.items['uq-q9'];
    home.trash.push({ item: copy, deletedAt: 1 });
    expect(syncUrgent(home, boards, make).size).toBe(0);
  });
});
