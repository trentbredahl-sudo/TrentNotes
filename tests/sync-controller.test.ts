import { describe, expect, it } from 'vitest';
import type { Board } from '../src/board/types';
import { seedBoard } from '../src/board/seed';
import { createSyncController, type Saved, type SyncState, type SyncStore } from '../src/sync/controller';
import { GitHubError, type RepoClient } from '../src/sync/github';

/** An in-memory stand-in for one GitHub repo. */
function fakeRepo(opts: { private?: boolean } = {}) {
  const files = new Map<string, { sha: string; text: string }>();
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
    async check() {
      if (offline) throw new GitHubError('network', 0);
      return { private: opts.private ?? true };
    },
  };
  return { files, client, setOffline: (v: boolean) => (offline = v) };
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

/** One pretend device: a board, a store and a controller. */
function device(repo: ReturnType<typeof fakeRepo>, name: string, start: Board) {
  const d = { board: start, state: null as SyncState | null, busy: false };
  const ctl = createSyncController({
    host: {
      getBoard: () => d.board,
      applyRemote: (b) => (d.board = b),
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
});
