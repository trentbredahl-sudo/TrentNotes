#!/usr/bin/env node
// Board writer for agents: reads and changes the Trent Notes boards in the private data repo,
// using the app's own board code so every saved file stays valid. Node built-ins only.
//
//   node tools/board.mjs list
//   node tools/board.mjs show <board>
//   node tools/board.mjs add <board> <bucket> <title> [--detail "line"]...
//   node tools/board.mjs move <board> <card> [<bucket>]        (no bucket: one step along the arrow)
//   node tools/board.mjs note <board> <card> <line> [<line>]...  (adds lines to the card's notepad)
//   node tools/board.mjs state <board> --goal "..." --left "..." --next "..." --wait "..."
//   node tools/board.mjs drop <text>                            (Home board's Drop box)
//   node tools/board.mjs transfer <fromBoard> <card> <toBoard> <bucket>
//   node tools/board.mjs new <name>                              (a new project board)
//   node tools/board.mjs tidy <board>|--all                      (text 4, medium grid, matching columns and rows)
//
// <board> is a board id or name. <card> is a card title (exact, else a unique part of it).
// Options: --data <dir> (default C:/GeneralProjects/TrentNotesData), --no-push (save and commit only),
// --no-pull (skip pulling before list/show), --user-approved (needed to move a card into Done or Fixed:
// only the owner signs work off).
// Reads pull first (warning and falling back to local if offline); every write pulls, commits and pushes one commit.

import { registerHooks } from 'node:module';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// The app's modules import without file extensions; let Node find the .ts files.
registerHooks({
  resolve(spec, ctx, next) {
    try {
      return next(spec, ctx);
    } catch (err) {
      if (spec.startsWith('.') && !/\.[a-z]+$/i.test(spec)) return next(`${spec}.ts`, ctx);
      throw err;
    }
  },
});

const project = await import('../src/board/project.ts');
const { boardToMarkdown } = await import('../src/board/markdown.ts');
const { validateBoard, emptyBoard } = await import('../src/board/storage.ts');
const { boardFile, stateFile, MAIN_ID, newBoardId, validateIndex, liveBoards } = await import('../src/board/boards.ts');

const SIGN_OFF = ['done', 'fixed'];
const GIT_ID = [
  '-c',
  'core.autocrlf=false',
  '-c',
  'user.name=trentbredahl-sudo',
  '-c',
  'user.email=255630351+trentbredahl-sudo@users.noreply.github.com',
];

function parseArgs(argv) {
  const pos = [];
  const opts = { detail: [], left: [], next: [], wait: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--no-push') opts.noPush = true;
    else if (a === '--no-pull') opts.noPull = true;
    else if (a === '--user-approved') opts.approved = true;
    else if (a === '--all') opts.all = true;
    else if (a === '--data') opts.data = argv[++i];
    else if (a === '--goal') opts.goal = argv[++i];
    else if (a === '--date') opts.date = argv[++i];
    else if (a === '--detail' || a === '--left' || a === '--next' || a === '--wait') opts[a.slice(2)].push(argv[++i]);
    else pos.push(a);
  }
  return { pos, opts };
}

function fail(msg) {
  console.error(msg);
  process.exit(1);
}

const { pos, opts } = parseArgs(process.argv.slice(2));
const dir = opts.data ?? 'C:/GeneralProjects/TrentNotesData';
if (!existsSync(join(dir, '.git'))) fail(`No data repo at ${dir}. Clone trentbredahl-sudo/TrentNotesData there.`);

const git = (...args) => execFileSync('git', ['-C', dir, ...GIT_ID, ...args], { encoding: 'utf8' }).trim();

let n = 0;
const stamp = Date.now().toString(36);
const makeId = () => `a${stamp}${n++}`;
const today = () => new Date().toISOString().slice(0, 10);

function readIndex() {
  const file = join(dir, 'boards.json');
  const list = existsSync(file) ? validateIndex(JSON.parse(readFileSync(file, 'utf8'))) : null;
  return list ?? validateIndex([]);
}

function boardId(nameOrId) {
  const want = nameOrId.trim().toLowerCase();
  const live = liveBoards(readIndex());
  const hit = live.find((m) => m.id === want) ?? live.find((m) => m.name.toLowerCase() === want);
  if (!hit) fail(`No board "${nameOrId}". Boards: ${live.map((m) => `${m.id} (${m.name})`).join(', ')}`);
  return hit.id;
}

function readBoard(id) {
  const file = join(dir, boardFile(id));
  if (!existsSync(file)) return emptyBoard();
  const board = validateBoard(JSON.parse(readFileSync(file, 'utf8')));
  if (!board) fail(`${boardFile(id)} could not be read. Nothing was changed.`);
  return board;
}

function writeBoard(id, board) {
  mkdirSync(join(dir, 'boards'), { recursive: true });
  writeFileSync(join(dir, boardFile(id)), JSON.stringify(board));
  writeFileSync(join(dir, stateFile(id)), boardToMarkdown(board));
}

function findCardOrFail(board, query) {
  const card = project.findCard(board, query);
  if (!card) fail(`No single card matches "${query}". Use more of its title.`);
  return card;
}

function checkSignOff(bucketName) {
  if (SIGN_OFF.includes(bucketName.trim().toLowerCase()) && !opts.approved) {
    fail(`Only the owner moves cards into ${bucketName}. Pass --user-approved if they said so.`);
  }
}

function pull() {
  git('pull', '--ff-only', '-q');
}

function pullSoft() {
  if (opts.noPull) return;
  try {
    pull();
  } catch {
    console.error('Warning: could not pull TrentNotesData (offline?); showing local copy.');
  }
}

function save(message) {
  git('add', '-A');
  if (git('status', '--porcelain') === '') {
    console.log('Nothing changed.');
    return;
  }
  git('commit', '-q', '-m', message);
  if (opts.noPush) console.log(`Committed: ${message}`);
  else {
    git('push', '-q');
    console.log(`Saved and pushed: ${message}`);
  }
}

const [cmd, ...rest] = pos;
switch (cmd) {
  case 'list': {
    pullSoft();
    for (const m of liveBoards(readIndex())) console.log(`${m.id}\t${m.name}`);
    break;
  }
  case 'show': {
    if (rest.length < 1) fail('show <board>');
    pullSoft();
    process.stdout.write(boardToMarkdown(readBoard(boardId(rest[0]))));
    break;
  }
  case 'add': {
    if (rest.length < 3) fail('add <board> <bucket> <title> [--detail "line"]...');
    checkSignOff(rest[1]);
    pull();
    const id = boardId(rest[0]);
    const board = readBoard(id);
    if (!project.addCard(board, rest[1], rest[2], opts.detail, makeId)) fail(`No bucket "${rest[1]}" on that board.`);
    writeBoard(id, board);
    save(`Add "${rest[2]}" to ${rest[1]}`);
    break;
  }
  case 'move': {
    if (rest.length < 2) fail('move <board> <card> [<bucket>]');
    pull();
    const id = boardId(rest[0]);
    const board = readBoard(id);
    const card = findCardOrFail(board, rest[1]);
    let to = rest[2];
    if (!to) {
      const { nextInFlow } = await import('../src/board/links.ts');
      const next = nextInFlow(board, card.parent);
      if (!next) fail(`"${card.title}" has no next step.`);
      to = board.items[next].title;
    }
    checkSignOff(to);
    if (!project.moveCardTo(board, card.id, to)) fail(`Could not move "${card.title}" to "${to}".`);
    writeBoard(id, board);
    save(`Move "${card.title}" to ${to}`);
    break;
  }
  case 'note': {
    if (rest.length < 3) fail('note <board> <card> <line> [<line>]...');
    pull();
    const id = boardId(rest[0]);
    const board = readBoard(id);
    const card = findCardOrFail(board, rest[1]);
    card.doc = [...(card.doc ?? []), ...project.detailDoc(rest.slice(2), makeId)];
    writeBoard(id, board);
    save(`Add notes to "${card.title}"`);
    break;
  }
  case 'state': {
    if (rest.length < 1 || !opts.goal) fail('state <board> --goal "..." [--left "..."]... [--next "..."]... [--wait "..."]...');
    pull();
    const id = boardId(rest[0]);
    const board = readBoard(id);
    const text = project.stateText({
      goal: opts.goal,
      date: opts.date ?? today(),
      leftOff: opts.left,
      next: opts.next,
      waiting: opts.wait,
    });
    project.setState(board, text, makeId);
    writeBoard(id, board);
    save(`Update the ${rest[0]} State pad`);
    break;
  }
  case 'drop': {
    if (rest.length < 1) fail('drop <text>');
    pull();
    const board = readBoard(MAIN_ID);
    project.addToDropBox(board, rest.join(' '), makeId);
    writeBoard(MAIN_ID, board);
    save('Add a note to the Drop box');
    break;
  }
  case 'transfer': {
    if (rest.length < 4) fail('transfer <fromBoard> <card> <toBoard> <bucket>');
    checkSignOff(rest[3]);
    pull();
    const fromId = boardId(rest[0]);
    const toId = boardId(rest[2]);
    if (fromId === toId) fail('Same board: use move.');
    const from = readBoard(fromId);
    const to = readBoard(toId);
    const card = findCardOrFail(from, rest[1]);
    if (card.kind !== 'note') fail('Only cards can be transferred.');
    const addedId = project.addCard(to, rest[3], card.title, [], makeId);
    if (!addedId) fail(`No bucket "${rest[3]}" on ${rest[2]}.`);
    if (card.doc) to.items[addedId].doc = card.doc; // keep the notepad as it was
    const { removeItem } = await import('../src/board/model.ts');
    removeItem(from, card.id);
    const { pruneLinks } = await import('../src/board/links.ts');
    pruneLinks(from);
    writeBoard(fromId, from);
    writeBoard(toId, to);
    save(`Move "${card.title}" from ${rest[0]} to ${rest[2]} ${rest[3]}`);
    break;
  }
  case 'new': {
    if (rest.length < 1) fail('new <name>');
    pull();
    const name = rest.join(' ');
    const index = readIndex();
    if (liveBoards(index).some((m) => m.name.toLowerCase() === name.toLowerCase())) fail(`A board named "${name}" exists.`);
    const id = newBoardId(name, index);
    const board = emptyBoard();
    const text = project.stateText({ goal: opts.goal ?? 'Write the goal here', date: today(), leftOff: ['Board created'], next: [], waiting: [] });
    project.addProjectLayout(board, makeId, text);
    writeBoard(id, board);
    const list = [...index, { id, name, updated: Date.now() }];
    writeFileSync(join(dir, 'boards.json'), JSON.stringify({ boards: list }, null, 2));
    save(`New project board ${name}`);
    console.log(id);
    break;
  }
  case 'tidy': {
    if (!opts.all && rest.length < 1) fail('tidy <board>, or tidy --all');
    pull();
    const { tidyBoard } = await import('../src/board/tidy.ts');
    const ids = opts.all ? liveBoards(readIndex()).map((m) => m.id) : [boardId(rest[0])];
    for (const id of ids) {
      const board = readBoard(id);
      tidyBoard(board);
      writeBoard(id, board);
    }
    save(opts.all ? 'Tidy every board' : `Tidy ${rest[0]}`);
    break;
  }
  default:
    fail('Commands: list, show, add, move, note, state, drop, transfer, new, tidy. See the top of tools/board.mjs.');
}
