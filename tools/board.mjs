#!/usr/bin/env node
// Board writer for agents: reads and changes the Trent Notes boards in the private data repo,
// using the app's own board code so every saved file stays valid. Node built-ins only.
//
//   node tools/board.mjs list
//   node tools/board.mjs locked                                  (locked boards, one name per line: agents and git sweeps skip them)
//   node tools/board.mjs show <board>
//   node tools/board.mjs add <board> <bucket> <title> [--detail "line"]...
//   node tools/board.mjs move <board> <card> [<bucket>]        (no bucket: one step along the arrow)
//   node tools/board.mjs note <board> <card> <line> [<line>]...  (adds lines to the card's notepad)
//   node tools/board.mjs state <board> --goal "..." --left "..." --next "..." --wait "..."
//   node tools/board.mjs drop <text>                            (Home board's Drop box)
//   node tools/board.mjs drop-move <board> <bucket> <title> [--detail "line"]...  (moves every Drop box note onto one
//                        new card: the detail lines first, then the notes word for word under "Original notes:")
//   node tools/board.mjs transfer <fromBoard> <card> <toBoard> <bucket>
//   node tools/board.mjs new <name>                              (a new project board)
//   node tools/board.mjs tidy <board>|--all                      (text 4, medium grid, matching columns and rows)
//   node tools/board.mjs priority <board> <card> <extreme|urgent|high|medium|low|trivial|none>
//   node tools/board.mjs asks [<board>] [--answered]             (questions waiting, or the answered ones)
//   node tools/board.mjs ask <board> <card> <question> [--urgent] [--owner]  (asks the owner; urgent also shows on Home;
//                        --owner: a question from the owner to agents, for when the owner dictates one)
//   node tools/board.mjs answer <board> <card> <answer> [--ask <id>]  (answers the owner's question)
//   node tools/board.mjs log <project> <summary> [--detail "line"]...  (Home board's Agent changes)
//   node tools/board.mjs pad <board> <bucket> <text> | --file <path>   (replaces what the bucket holds with one pad)
//   node tools/board.mjs logline <board> <group bucket> <day card> <line> [<line>]...  (makes the bucket and card if missing)
//   node tools/board.mjs finish <board> <from bucket> <to bucket>     (moves cards whose boxes are all ticked)
//   node tools/board.mjs clear-ticked <board>|--all                   (drops ticked checkbox lines; skips Done and Fixed)
//   node tools/board.mjs clear-done <board>|--all --user-approved     (moves Done and Fixed cards to the recycle bin)
//   node tools/board.mjs request <board> <card> <text>                (the owner's request, or a reply to keep one going)
//   node tools/board.mjs requests [--json]                           (agent requests waiting for a run, oldest first)
//   node tools/board.mjs testing [--json]   (cards in testing columns with the project commit they were tested from;
//                                            every board write keeps testing.json current)
//   node tools/board.mjs testing-reset <board> <card>                (rechecked: compare from the current main commit)
//   node tools/board.mjs request-reply <board> <card> --file <path> --outcome done|stopped|failed
//                        [--branch <name>] [--usage <json>] [--move]   (adds the agent's report; --move: to the testing column)
//   node tools/board.mjs help
//
// <board> is a board id or name. <card> is a card title (exact, else a unique part of it).
// Options: --data <dir> (default C:/GeneralProjects/TrentNotesData), --no-push (save and commit only),
// --no-commit (save files only; commit yourself later), --no-pull (skip pulling before list/show),
// --user-approved (needed to move a card into Done or Fixed, or to clear them: only the owner signs work off).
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
const home = await import('../src/board/home.ts');
const asks = await import('../src/board/asks.ts');
const upkeep = await import('../src/board/upkeep.ts');
const requests = await import('../src/board/requests.ts');
const { boardToMarkdown, noteText } = await import('../src/board/markdown.ts');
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
    else if (a === '--no-commit') opts.noCommit = true;
    else if (a === '--file') opts.file = argv[++i];
    else if (a === '--json') opts.json = true;
    else if (a === '--owner') opts.owner = true;
    else if (a === '--move') opts.move = true;
    else if (a === '--outcome') opts.outcome = argv[++i];
    else if (a === '--branch') opts.branch = argv[++i];
    else if (a === '--usage') opts.usage = argv[++i];
    else if (a === '--no-pull') opts.noPull = true;
    else if (a === '--user-approved') opts.approved = true;
    else if (a === '--all') opts.all = true;
    else if (a === '--urgent') opts.urgent = true;
    else if (a === '--answered') opts.answered = true;
    else if (a === '--ask') opts.ask = argv[++i];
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
  syncTesting(id, board);
}

// ---------- Testing record (testing.json) ----------
// For each card in a testing column (Ready to test, Fix ready to test), the project's main commit when it got
// there. The Git tidy compares later commits against it to say when something under test may have changed.
const TESTING_STAGES = ['ready to test', 'fix ready to test'];
const testingFile = () => join(dir, 'testing.json');
function readTesting() {
  try {
    return JSON.parse(readFileSync(testingFile(), 'utf8'));
  } catch {
    return {};
  }
}
function projectMain(name) {
  const repo = join('C:/GeneralProjects', name);
  if (!existsSync(join(repo, '.git'))) return null;
  for (const b of ['main', 'master']) {
    try {
      return { repo, branch: b, commit: execFileSync('git', ['-C', repo, 'rev-parse', '-q', '--verify', `refs/heads/${b}`], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim() };
    } catch {
      /* try the next name */
    }
  }
  return null;
}
function testingCards(board) {
  const stages = new Set(
    Object.values(board.items)
      .filter((i) => i.kind === 'bucket' && i.parent === null && TESTING_STAGES.includes(i.title.trim().toLowerCase()))
      .map((i) => i.id),
  );
  return Object.values(board.items).filter((i) => i.kind === 'note' && stages.has(i.parent));
}
/** Records new testing cards on this board and forgets ones that left. Writes testing.json only on change. */
function syncTesting(id, board, all = readTesting()) {
  const name = liveBoards(readIndex()).find((m) => m.id === id)?.name;
  const cards = testingCards(board);
  const before = JSON.stringify(all[id] ?? {});
  const kept = {};
  let main;
  for (const c of cards) {
    if (all[id]?.[c.id]) {
      kept[c.id] = all[id][c.id];
      continue;
    }
    if (main === undefined) main = name ? projectMain(name) : null;
    if (!main) continue; // no git folder for this board: nothing to compare
    kept[c.id] = { commit: main.commit, branch: main.branch, at: new Date().toISOString() };
  }
  if (Object.keys(kept).length) all[id] = kept;
  else delete all[id];
  if (JSON.stringify(all[id] ?? {}) !== before) writeFileSync(testingFile(), JSON.stringify(all, null, 2) + '\n');
  return all;
}

function findCardOrFail(board, query) {
  if (query.startsWith('id:')) {
    const byId = board.items[query.slice(3)];
    if (!byId || byId.kind !== 'note') fail(`No card with id ${query.slice(3)}.`);
    return byId;
  }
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

/** Every live board, with urgent questions and answers given on Home carried across (in memory). */
function loadAll() {
  const all = liveBoards(readIndex()).map((m) => ({ id: m.id, name: m.name, board: readBoard(m.id) }));
  const main = all.find((b) => b.id === MAIN_ID);
  const changed = home.syncUrgent(main.board, all.filter((b) => b !== main), makeId);
  return { all, changed: new Set([...changed].map((id) => (id === 'home' ? MAIN_ID : id))) };
}

function save(message) {
  const { all, changed } = loadAll();
  for (const b of all) if (changed.has(b.id)) writeBoard(b.id, b.board);
  if (opts.noCommit) {
    console.log(`Saved, not committed: ${message}`);
    return;
  }
  git('add', '-A');
  if (git('status', '--porcelain') === '') {
    console.log('Nothing changed.');
    // Still send any commits an earlier --no-push call left behind.
    if (!opts.noPush) {
      try {
        git('push', '-q');
      } catch {
        console.error('Warning: could not push TrentNotesData.');
      }
    }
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
  case 'locked': {
    pullSoft();
    for (const m of liveBoards(readIndex())) if (m.locked) console.log(m.name);
    break;
  }
  case 'show': {
    if (rest.length < 1) fail('show <board>');
    pullSoft();
    const id = boardId(rest[0]);
    process.stdout.write(boardToMarkdown(loadAll().all.find((b) => b.id === id).board));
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
  case 'drop-move': {
    // Moves every Drop box note onto one new card (the agent's summary lines, then the notes word for word).
    if (rest.length < 3) fail('drop-move <board> <bucket> <title> [--detail "line"]...');
    checkSignOff(rest[1]);
    pull();
    const home = readBoard(MAIN_ID);
    const drop = project.findBucket(home, 'Drop box');
    const { childrenOf, removeItem } = await import('../src/board/model.ts');
    // Notes with an agent request or a question stay: the request runner and the owner still need them there.
    const notes = drop ? childrenOf(home, drop.id).filter((i) => i.kind === 'note' && !i.request && !i.asks?.length).sort((a, b) => a.y - b.y || a.x - b.x) : [];
    if (!notes.length) { console.log('No Drop box notes to move.'); break; }
    const { PRIORITIES, PRIORITY_NAMES } = await import('../src/board/priority.ts');
    const original = notes.flatMap((n) => {
      const [first, ...more] = noteText(n).split('\n').filter((l) => l.trim());
      const tag = n.priority ? ` [${PRIORITY_NAMES[n.priority]}]` : '';
      return [`- ${first}${tag}`, ...more.map((l) => `  ${l.trim()}`)];
    });
    const id = boardId(rest[0]);
    const target = id === MAIN_ID ? home : readBoard(id);
    const addedId = project.addCard(target, rest[1], rest[2], [...(opts.detail ?? []), 'Original notes:', ...original], makeId);
    if (!addedId) fail(`No bucket "${rest[1]}" on ${rest[0]}.`);
    const top = notes.map((n) => n.priority).filter(Boolean).sort((a, b) => PRIORITIES.indexOf(a) - PRIORITIES.indexOf(b))[0];
    if (top) target.items[addedId].priority = top;
    for (const n of notes) removeItem(home, n.id);
    const { pruneLinks } = await import('../src/board/links.ts');
    pruneLinks(home);
    writeBoard(MAIN_ID, home);
    if (id !== MAIN_ID) writeBoard(id, target);
    save(`Move ${notes.length} Drop box note(s) to ${rest[0]} ${rest[1]}`);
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
    // Keep the notepad, priority, questions, picture and colour as they were.
    for (const key of ['doc', 'priority', 'asks', 'request', 'pic', 'color']) if (card[key]) to.items[addedId][key] = card[key];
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
  case 'priority': {
    if (rest.length < 3) fail('priority <board> <card> <level|none>');
    const { isPriority, PRIORITIES } = await import('../src/board/priority.ts');
    const level = rest[2].trim().toLowerCase();
    if (level !== 'none' && !isPriority(level)) fail(`Priorities: ${PRIORITIES.join(', ')}, none.`);
    pull();
    const id = boardId(rest[0]);
    const board = readBoard(id);
    const card = findCardOrFail(board, rest[1]);
    if (level === 'none') delete card.priority;
    else card.priority = level;
    writeBoard(id, board);
    save(`Set "${home.shortLabel(card)}" priority to ${level}`);
    break;
  }
  case 'asks': {
    pullSoft();
    const only = rest[0] ? boardId(rest[0]) : null;
    let count = 0;
    for (const b of loadAll().all) {
      if (only ? b.id !== only : false) continue;
      for (const { item, ask } of asks.findAsks(b.board)) {
        // Home's copies are listed under the note that asked.
        if (item.id.startsWith('uq-') || asks.isWaiting(ask) === Boolean(opts.answered)) continue;
        count++;
        console.log(`${b.name} | ${home.shortLabel(item)} | ${ask.id}${ask.urgent ? ' | urgent' : ''}`);
        console.log(`  ${ask.from === 'owner' ? 'Owner asks agents' : 'Agent asks owner'}: ${ask.q.trim()}`);
        if (opts.answered) console.log(`  Answer: ${ask.a.trim()}`);
      }
    }
    if (!count) console.log(opts.answered ? 'No answered questions.' : 'No questions waiting.');
    break;
  }
  case 'ask': {
    if (rest.length < 3) fail('ask <board> <card> <question> [--urgent]');
    pull();
    const id = boardId(rest[0]);
    const board = readBoard(id);
    const card = findCardOrFail(board, rest[1]);
    asks.addAsk(card, { id: makeId(), from: opts.owner ? 'owner' : 'agent', q: rest[2].trim(), a: '', ...(opts.urgent ? { urgent: true } : {}) });
    writeBoard(id, board);
    save(`Ask the owner about "${home.shortLabel(card)}"`);
    break;
  }
  case 'answer': {
    if (rest.length < 3) fail('answer <board> <card> <answer> [--ask <id>]');
    pull();
    const id = boardId(rest[0]);
    const board = readBoard(id);
    const card = findCardOrFail(board, rest[1]);
    const open = (card.asks ?? []).filter((a) => a.from === 'owner' && asks.isReal(a) && asks.isWaiting(a));
    const hit = opts.ask ? open.find((a) => a.id === opts.ask) : open.length === 1 ? open[0] : null;
    if (!hit) fail(open.length ? `Pick one with --ask: ${open.map((a) => `${a.id} (${a.q.trim()})`).join(', ')}` : 'No waiting question from the owner on that card.');
    asks.answerAsk(card, hit.id, rest[2]);
    writeBoard(id, board);
    save(`Answer a question on "${home.shortLabel(card)}"`);
    break;
  }
  case 'log': {
    if (rest.length < 2) fail('log <project> <summary> [--detail "line"]...');
    pull();
    const board = readBoard(MAIN_ID);
    home.logChange(board, { project: rest[0], summary: rest[1], detail: opts.detail, date: opts.date ?? today() }, makeId);
    writeBoard(MAIN_ID, board);
    save(`Log: ${rest[0]}: ${rest[1]}`);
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
  case 'pad': {
    if (rest.length < 2 || (rest.length < 3 && !opts.file)) fail('pad <board> <bucket> <text> | --file <path>');
    const text = opts.file ? readFileSync(opts.file, 'utf8') : rest.slice(2).join(' ');
    if (!text.trim()) fail('The pad text is empty.');
    pull();
    const id = boardId(rest[0]);
    const board = readBoard(id);
    if (!upkeep.setPad(board, rest[1], text.replace(/\r\n/g, '\n'), makeId)) fail(`No bucket "${rest[1]}" on that board.`);
    writeBoard(id, board);
    save(`Replace the ${rest[1]} pad`);
    break;
  }
  case 'logline': {
    if (rest.length < 4) fail('logline <board> <group bucket> <day card> <line> [<line>]...');
    pull();
    const id = boardId(rest[0]);
    const board = readBoard(id);
    upkeep.addLogLines(board, rest[1], rest[2], rest.slice(3), makeId);
    writeBoard(id, board);
    save(`Log lines on ${rest[2]}`);
    break;
  }
  case 'finish': {
    if (rest.length < 3) fail('finish <board> <from bucket> <to bucket>');
    checkSignOff(rest[2]);
    pull();
    const id = boardId(rest[0]);
    const board = readBoard(id);
    const moved = upkeep.finishTicked(board, rest[1], rest[2]);
    for (const t of moved) console.log(`Moved "${t}" to ${rest[2]}`);
    if (!moved.length) {
      console.log(`No fully ticked cards in ${rest[1]}.`);
      break;
    }
    writeBoard(id, board);
    save(`Move ${moved.length} fully ticked card(s) to ${rest[2]}`);
    break;
  }
  case 'clear-ticked': {
    if (!opts.all && rest.length < 1) fail('clear-ticked <board>, or clear-ticked --all');
    pull();
    const ids = opts.all ? liveBoards(readIndex()).map((m) => m.id) : [boardId(rest[0])];
    let total = 0;
    for (const id of ids) {
      const board = readBoard(id);
      const n = upkeep.dropTickedOnBoard(board);
      if (!n) continue;
      total += n;
      console.log(`${id}: removed ${n} ticked line(s)`);
      writeBoard(id, board);
    }
    save(`Clear ${total} ticked line(s)`);
    break;
  }
  case 'clear-done': {
    if (!opts.all && rest.length < 1) fail('clear-done <board>, or clear-done --all');
    if (!opts.approved) fail('Clearing Done and Fixed is the owner\'s weekly job. Pass --user-approved if they set it up.');
    pull();
    const ids = opts.all ? liveBoards(readIndex()).map((m) => m.id) : [boardId(rest[0])];
    let total = 0;
    for (const id of ids) {
      const board = readBoard(id);
      let n = 0;
      for (const name of upkeep.CLEARED_STAGES) n += upkeep.clearBucket(board, name);
      if (!n) continue;
      total += n;
      console.log(`${id}: cleared ${n} card(s)`);
      writeBoard(id, board);
    }
    save(`Weekly clear: ${total} card(s) from Done and Fixed`);
    break;
  }
  case 'request': {
    if (rest.length < 3) fail('request <board> <card> <text>');
    pull();
    const id = boardId(rest[0]);
    const board = readBoard(id);
    const card = findCardOrFail(board, rest[1]);
    const text = rest.slice(2).join(' ').trim();
    // A new request, or the owner's reply on one an agent already answered.
    card.request = card.request?.text.trim()
      ? requests.addOwnerTurn(card.request, text)
      : { text, at: new Date().toISOString(), turns: [] };
    writeBoard(id, board);
    save(`Agent request on "${home.shortLabel(card)}"`);
    break;
  }
  case 'requests': {
    pullSoft();
    const open = [];
    for (const b of loadAll().all) {
      for (const { item, request } of requests.findOpenRequests(b.board)) {
        open.push({
          board: b.id,
          boardName: b.name,
          cardId: item.id,
          card: home.shortLabel(item),
          bucket: item.parent ? b.board.items[item.parent]?.title ?? null : null,
          request: request.text,
          at: request.at,
          branch: request.branch ?? null,
          turns: request.turns.map((t) => ({ from: t.from, text: t.text })),
        });
      }
    }
    open.sort((a, b) => a.at.localeCompare(b.at));
    if (opts.json) console.log(JSON.stringify(open));
    else if (!open.length) console.log('No agent requests waiting.');
    else for (const r of open) console.log(`${r.boardName} | ${r.card} | ${r.request.slice(0, 80)}`);
    break;
  }
  case 'testing': {
    // Syncs the record on every board (catches moves made in the app), saves, then lists the cards.
    pull();
    let all = readTesting();
    for (const m of liveBoards(readIndex())) all = syncTesting(m.id, readBoard(m.id), all);
    save('Update the testing record');
    const out = [];
    for (const m of liveBoards(readIndex())) {
      const board = readBoard(m.id);
      for (const c of testingCards(board)) {
        const rec = all[m.id]?.[c.id];
        if (!rec) continue;
        out.push({ board: m.id, boardName: m.name, cardId: c.id, card: home.shortLabel(c), stage: board.items[c.parent].title, ...rec, text: noteText(c) });
      }
    }
    if (opts.json) console.log(JSON.stringify(out));
    else for (const o of out) console.log(`${o.boardName}\t${o.stage}\t${o.card}\tfrom ${o.commit.slice(0, 7)} (${o.at.slice(0, 10)})`);
    break;
  }
  case 'testing-reset': {
    // The owner rechecked a card: compare from the project's current main commit from now on.
    if (rest.length < 2) fail('testing-reset <board> <card|id:ID>');
    pull();
    const id = boardId(rest[0]);
    const card = findCardOrFail(readBoard(id), rest[1]);
    const all = readTesting();
    const m = liveBoards(readIndex()).find((b) => b.id === id);
    const main = m ? projectMain(m.name) : null;
    if (!all[id]?.[card.id] || !main) fail('That card is not in a testing column of a git project.');
    all[id][card.id] = { commit: main.commit, branch: main.branch, at: new Date().toISOString() };
    writeFileSync(testingFile(), JSON.stringify(all, null, 2) + '\n');
    save(`Rechecked "${home.shortLabel(card)}"`);
    break;
  }
  case 'request-reply': {
    if (rest.length < 2 || !opts.file) fail('request-reply <board> <card> --file <path> --outcome done|stopped|failed [--branch x] [--usage json] [--move]');
    const outcome = opts.outcome ?? 'done';
    if (!['done', 'stopped', 'failed'].includes(outcome)) fail('--outcome is done, stopped or failed.');
    const text = readFileSync(opts.file, 'utf8').replace(/\r\n/g, '\n').trim();
    if (!text) fail('The reply file is empty.');
    let usage;
    if (opts.usage) {
      try {
        usage = JSON.parse(opts.usage);
      } catch {
        fail('--usage is not valid JSON.');
      }
    }
    pull();
    const id = boardId(rest[0]);
    const board = readBoard(id);
    // Card by id (id:<id>) or by title.
    const card = rest[1].startsWith('id:') ? board.items[rest[1].slice(3)] : findCardOrFail(board, rest[1]);
    if (!card?.request) fail('That card has no agent request.');
    card.request = requests.addAgentTurn(card.request, text, outcome, usage, opts.branch);
    let moved = '';
    if (opts.move && outcome === 'done') {
      // Bugs go to Fix ready to test, everything else to Ready to test, when the board has those columns.
      const from = card.parent ? board.items[card.parent]?.title.toLowerCase() : '';
      const to = from === 'bugs' || from === 'fix ready to test' ? 'Fix ready to test' : 'Ready to test';
      if (project.findBucket(board, to) && project.moveCardTo(board, card.id, to)) moved = ` and move it to ${to}`;
    }
    writeBoard(id, board);
    save(`Agent reply on "${home.shortLabel(card)}"${moved}`);
    break;
  }
  case 'help':
  case '--help':
  case '-h':
  case undefined: {
    const top = readFileSync(new URL(import.meta.url), 'utf8').split('\n');
    console.log(top.slice(1, top.findIndex((l) => l.startsWith('import'))).map((l) => l.replace(/^\/\/ ?/, '')).join('\n').trim());
    break;
  }
  default:
    fail(`Unknown command "${cmd}". Run: node tools/board.mjs help`);
}
