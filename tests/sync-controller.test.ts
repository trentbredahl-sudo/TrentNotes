import { describe, expect, it } from 'vitest';
import type { Board } from '../src/board/types';
import { seedBoard } from '../src/board/seed';
import { createSyncController, readSaved, type Saved, type SyncState, type SyncStore } from '../src/sync/controller';
import { defaultIndex, type BoardMeta } from '../src/board/boards';
import { GitHubError, type RepoClient } from '../src/sync/github';

/** An in-memory stand-in for one GitHub repo. */
function fakeRepo(opts: { private?: boolean } = {}) {
  const files = new Map<string, { sha: string; text: string }>();
  const pictures = new Map<string, Uint8Array>();
  let adds = 0;
  let n = 0;
  let offline = false;
  const client: RepoClient = {
    async read(path) {
      if (offline) throw new GitHubError('network', 0);
      return files.get(path) ?? null;
    },
    async write(path, text, sha) {
      if (offline) throw new GitHubError('network', 0);
      const cur = files.get(path);
      if ((cur?.sha ?? null) !== sha) throw new GitHubError('conflict', 409);
      const next = `sha${++n}`;
      files.set(path, { sha: next, text });
      return next;
    },
    async readBytes(path) {
      if (offline) throw new GitHubError('network', 0);
      return pictures.get(path) ?? null;
    },
    async addBytes(path, bytes) {
      if (offline) throw new GitHubError('network', 0);
      adds++;
      if (!pictures.has(path)) pictures.set(path, bytes);
    },
    async check() {
      if (offline) throw new GitHubError('network', 0);
      return { private: opts.private ?? true };
    },
  };
  return { files, pictures, adds: () => adds, client, setOffline: (v: boolean) => (offline = v) };
}

function memStore(): SyncStore {
  let saved: Saved | null = null;
  let token: string | null = null;
  return {
    load: () => (saved ? { ...saved } : null),
    save: (s) => (saved = s ? { ...s } : null),
    loadToken: () => token,
    saveToken: (t) => (token = t),
  };
}

function note(id: string, title: string): Board['items'][string] {
  return { id, kind: 'note', title, parent: null, x: 0, y: 0, w: 84, h: 42 };
}

/** One pretend device: a board list, boards, a store and a controller. `board` is the first board. */
function device(repo: ReturnType<typeof fakeRepo>, name: string, start: Board) {
  const d = {
    board: start,
    others: {} as Record<string, Board>,
    index: defaultIndex() as BoardMeta[],
    state: null as SyncState | null,
    busy: false,
    pics: new Map<string, Uint8Array>(),
  };
  const ctl = createSyncController({
    host: {
      getIndex: () => d.index,
      setIndex: (list) => (d.index = list),
      openId: () => 'main',
      getBoard: (id) => (id === 'main' ? d.board : (d.others[id] ?? null)),
      applyRemote: (id, b) => {
        if (id === 'main') d.board = b;
        else d.others[id] = b;
      },
      pictures: {
        has: async (id) => d.pics.has(id),
        read: async (id) => d.pics.get(id) ?? null,
        store: async (id, _type, bytes) => void d.pics.set(id, bytes),
      },
      isBusy: () => d.busy,
      isVisible: () => true,
      device: () => name,
      onState: (s) => (d.state = s),
    },
    store: memStore(),
    makeClient: () => repo.client,
  });
  return Object.assign(d, { ctl });
}

function realBoard(...titles: string[]): Board {
  const b: Board = { version: 3, items: {}, trash: [], links: [], lists: [] };
  titles.forEach((t, i) => (b.items[`k${i}`] = note(`k${i}`, t)));
  return b;
}

describe('sync controller', () => {
  it('first device uploads its board and state.md', async () => {
    const repo = fakeRepo();
    const pc = device(repo, 'PC', realBoard('Buy milk'));
    expect(await pc.ctl.connect('me/data', 'tok')).toBeNull();
    expect(JSON.parse(repo.files.get('board.json')!.text).items.k0.title).toBe('Buy milk');
    expect(repo.files.get('state.md')!.text).toContain('Buy milk');
    expect(pc.state?.phase).toBe('idle');
  });

  it('a new phone with only the starter board takes the PC board, then edits flow both ways', async () => {
    const repo = fakeRepo();
    const pc = device(repo, 'PC', realBoard('Buy milk'));
    await pc.ctl.connect('me/data', 'tok');
    const phone = device(repo, 'phone', seedBoard());
    await phone.ctl.connect('me/data', 'tok');
    expect(phone.board.items.k0.title).toBe('Buy milk');

    phone.board = { ...phone.board, items: { ...phone.board.items, k1: note('k1', 'Call mum') } };
    await phone.ctl.syncNow();
    await pc.ctl.syncNow();
    expect(pc.board.items.k1.title).toBe('Call mum');
  });

  it('when both changed it asks, and keeping mine backs up the other copy first', async () => {
    const repo = fakeRepo();
    const pc = device(repo, 'PC', realBoard('A'));
    await pc.ctl.connect('me/data', 'tok');
    const phone = device(repo, 'phone', seedBoard());
    await phone.ctl.connect('me/data', 'tok');

    pc.board = realBoard('A', 'from PC');
    await pc.ctl.syncNow();
    phone.board = realBoard('A', 'from phone');
    await phone.ctl.syncNow();
    expect(phone.state?.phase).toBe('conflict');
    expect(JSON.parse(repo.files.get('board.json')!.text).items.k1.title).toBe('from PC');

    await phone.ctl.resolve('mine');
    expect(JSON.parse(repo.files.get('board.json')!.text).items.k1.title).toBe('from phone');
    const backups = [...repo.files.keys()].filter((k) => k.startsWith('conflicts/'));
    expect(backups).toHaveLength(1);
    expect(repo.files.get(backups[0])!.text).toContain('from PC');

    await pc.ctl.syncNow();
    expect(pc.board.items.k1.title).toBe('from phone');
  });

  it('taking the other copy backs up this device first', async () => {
    const repo = fakeRepo();
    const pc = device(repo, 'PC', realBoard('A'));
    await pc.ctl.connect('me/data', 'tok');
    const phone = device(repo, 'phone', realBoard('my own notes'));
    await phone.ctl.connect('me/data', 'tok');
    expect(phone.state?.phase).toBe('conflict');
    await phone.ctl.resolve('theirs');
    expect(phone.board.items.k0.title).toBe('A');
    const backup = [...repo.files.entries()].find(([k]) => k.startsWith('conflicts/'));
    expect(backup?.[1].text).toContain('my own notes');
  });

  it('waits while something is being edited', async () => {
    const repo = fakeRepo();
    const pc = device(repo, 'PC', realBoard('A'));
    await pc.ctl.connect('me/data', 'tok');
    const phone = device(repo, 'phone', seedBoard());
    await phone.ctl.connect('me/data', 'tok');
    pc.board = realBoard('A', 'B');
    await pc.ctl.syncNow();

    phone.busy = true;
    await phone.ctl.syncNow();
    expect(phone.board.items.k1).toBeUndefined();

    phone.busy = false;
    await phone.ctl.syncNow();
    expect(phone.board.items.k1.title).toBe('B');
    pc.ctl.dispose();
    phone.ctl.dispose();
  });

  it('refuses a public repo and reports being offline', async () => {
    const pub = fakeRepo({ private: false });
    const pc = device(pub, 'PC', realBoard('A'));
    expect(await pc.ctl.connect('me/data', 'tok')).toContain('public');

    const repo = fakeRepo();
    const pc2 = device(repo, 'PC', realBoard('A'));
    await pc2.ctl.connect('me/data', 'tok');
    repo.setOffline(true);
    pc2.board = realBoard('A', 'B');
    await pc2.ctl.syncNow();
    expect(pc2.state?.phase).toBe('offline');
    repo.setOffline(false);
    await pc2.ctl.syncNow();
    expect(JSON.parse(repo.files.get('board.json')!.text).items.k1.title).toBe('B');
  });

  it('a board made on one device reaches the other, with its name', async () => {
    const repo = fakeRepo();
    const pc = device(repo, 'PC', realBoard('A'));
    await pc.ctl.connect('me/data', 'tok');
    const phone = device(repo, 'phone', seedBoard());
    await phone.ctl.connect('me/data', 'tok');

    pc.index = [...pc.index, { id: 'projects', name: 'Projects', updated: 5 }];
    pc.others.projects = realBoard('Fix bug');
    await pc.ctl.syncNow();
    expect(repo.files.has('boards/projects.json')).toBe(true);
    expect(repo.files.get('boards/projects.md')!.text).toContain('Fix bug');

    await phone.ctl.syncNow();
    expect(phone.index.map((m) => m.name)).toEqual(['My board', 'Projects']);
    expect(phone.others.projects.items.k0.title).toBe('Fix bug');

    // A rename on the phone and an edit on the PC both land.
    phone.index = phone.index.map((m) => (m.id === 'projects' ? { ...m, name: 'Work', updated: 9 } : m));
    await phone.ctl.syncNow();
    pc.others.projects = realBoard('Fix bug', 'Ship it');
    await pc.ctl.syncNow();
    await phone.ctl.syncNow();
    expect(pc.index[1].name).toBe('Work');
    expect(phone.others.projects.items.k1.title).toBe('Ship it');
  });

  it('a conflict on a second board names it and backs it up', async () => {
    const repo = fakeRepo();
    const pc = device(repo, 'PC', realBoard('A'));
    pc.index = [...pc.index, { id: 'trip', name: 'Trip', updated: 1 }];
    pc.others.trip = realBoard('Tickets');
    await pc.ctl.connect('me/data', 'tok');
    const phone = device(repo, 'phone', seedBoard());
    await phone.ctl.connect('me/data', 'tok');

    pc.others.trip = realBoard('Tickets', 'Hotel');
    await pc.ctl.syncNow();
    phone.others.trip = realBoard('Tickets', 'Car');
    await phone.ctl.syncNow();
    expect(phone.state?.phase).toBe('conflict');
    expect(phone.state?.message).toContain('"Trip"');

    await phone.ctl.resolve('theirs');
    expect(phone.others.trip.items.k1.title).toBe('Hotel');
    expect([...repo.files.keys()].some((k) => k.startsWith('conflicts/trip-'))).toBe(true);
    expect(phone.state?.phase).toBe('idle');
  });

  it('sends a picture once, and the other device fetches it', async () => {
    const id = 'ab'.repeat(20);
    const repo = fakeRepo();
    const start = realBoard('A');
    start.items.k0.pic = { id, type: 'jpeg', w: 10, h: 10 };
    const pc = device(repo, 'PC', start);
    pc.pics.set(id, new Uint8Array([1, 2, 255]));
    await pc.ctl.connect('me/data', 'tok');
    expect([...repo.pictures.keys()]).toEqual([`pictures/${id}.jpg`]);
    await pc.ctl.syncNow();
    expect(repo.adds()).toBe(1);

    const phone = device(repo, 'phone', seedBoard());
    await phone.ctl.connect('me/data', 'tok');
    expect([...phone.pics.get(id)!]).toEqual([1, 2, 255]);
    expect(repo.adds()).toBe(1); // fetched, so it is not sent back
  });

  it('a picture missing everywhere does not stop the sync', async () => {
    const repo = fakeRepo();
    const start = realBoard('A');
    start.items.k0.pic = { id: 'cd'.repeat(20), type: 'png', w: 10, h: 10 };
    const pc = device(repo, 'PC', start);
    await pc.ctl.connect('me/data', 'tok');
    expect(pc.state?.phase).toBe('idle');
  });

  it('reads sync state saved before boards existed', () => {
    const old = readSaved({ repo: 'me/data', sha: 's1', baseHash: 'h', stateSha: 's2', lastSyncAt: 3 });
    expect(old?.boards.main).toEqual({ sha: 's1', baseHash: 'h', stateSha: 's2' });
    expect(old?.indexSha).toBeNull();
  });
});
