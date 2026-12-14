// Keeps this device's board in step with board.json in the owner's private GitHub data repo.
// Rules: never overwrite unsynced work without asking; the copy that loses a conflict is backed up first.
import type { Board } from '../board/types';
import { validateBoard } from '../board/storage';
import { boardToMarkdown } from '../board/markdown';
import { decide, hashText, isSeedLike, parseRepo } from '../board/sync';
import { GitHubError, type RemoteFile, type RepoClient } from './github';

export const SYNC_KEY = 'tna.sync';
export const TOKEN_KEY = 'tna.sync.token';

const BOARD_FILE = 'board.json';
const STATE_FILE = 'state.md';
const QUIET_MS = 15_000; // push after this long without changes
const MAX_WAIT_MS = 60_000; // push at least this often while changing
const POLL_MS = 60_000; // look for the other device's edits this often while visible
const BUSY_RETRY_MS = 3_000;

export type SyncPhase = 'off' | 'idle' | 'checking' | 'saving' | 'offline' | 'error' | 'conflict';

export interface SyncState {
  phase: SyncPhase;
  repo: string | null;
  lastSyncAt: number | null;
  message: string | null;
}

export interface Saved {
  repo: string;
  sha: string | null;
  baseHash: string | null;
  stateSha: string | null;
  lastSyncAt: number | null;
}

export interface SyncStore {
  load(): Saved | null;
  save(s: Saved | null): void;
  loadToken(): string | null;
  saveToken(t: string | null): void;
}

export interface SyncHost {
  getBoard(): Board;
  /** Replaces the board with the GitHub copy (and clears undo, which no longer applies). */
  applyRemote(board: Board): void;
  /** True while something is held, being edited or typed in. A pull waits. */
  isBusy(): boolean;
  isVisible(): boolean;
  device(): string;
  onState(s: SyncState): void;
}

export interface SyncController {
  connect(repo: string, token: string): Promise<string | null>;
  forget(): void;
  syncNow(): Promise<void>;
  /** The board changed: push soon. */
  changed(): void;
  /** The page is being hidden: push now if needed. */
  flush(): void;
  resolve(keep: 'theirs' | 'mine'): Promise<void>;
  start(): void;
  dispose(): void;
  state(): SyncState;
}

export function localStore(): SyncStore {
  return {
    load() {
      try {
        const raw = localStorage.getItem(SYNC_KEY);
        if (!raw) return null;
        const p = JSON.parse(raw) as Partial<Saved>;
        if (typeof p.repo !== 'string') return null;
        return {
          repo: p.repo,
          sha: typeof p.sha === 'string' ? p.sha : null,
          baseHash: typeof p.baseHash === 'string' ? p.baseHash : null,
          stateSha: typeof p.stateSha === 'string' ? p.stateSha : null,
          lastSyncAt: typeof p.lastSyncAt === 'number' ? p.lastSyncAt : null,
        };
      } catch {
        return null;
      }
    },
    save(s) {
      try {
        if (s) localStorage.setItem(SYNC_KEY, JSON.stringify(s));
        else localStorage.removeItem(SYNC_KEY);
      } catch {
        // Storage full or blocked: sync still works for this session.
      }
    },
    loadToken() {
      try {
        return localStorage.getItem(TOKEN_KEY);
      } catch {
        return null;
      }
    },
    saveToken(t) {
      try {
        if (t) localStorage.setItem(TOKEN_KEY, t);
        else localStorage.removeItem(TOKEN_KEY);
      } catch {
        // See above.
      }
    },
  };
}

function messageFor(err: unknown): { phase: SyncPhase; message: string } {
  if (err instanceof GitHubError) {
    switch (err.kind) {
      case 'network':
        return { phase: 'offline', message: 'Offline. Changes are kept on this device and sync when back online.' };
      case 'auth':
        return { phase: 'error', message: 'GitHub did not accept the token. It may have expired or lack write access. Enter a new one.' };
      case 'missing':
        return { phase: 'error', message: 'Cannot reach the data repo. Check the name, and that the token is allowed to use it.' };
      case 'rate':
        return { phase: 'error', message: 'GitHub asked for a pause. Sync tries again in a minute.' };
      default:
        return { phase: 'error', message: `GitHub answered with error ${err.status}. Sync tries again in a minute.` };
    }
  }
  return { phase: 'error', message: 'Sync failed unexpectedly. It tries again in a minute.' };
}

export function createSyncController(opts: {
  host: SyncHost;
  store: SyncStore;
  makeClient: (owner: string, name: string, token: string) => RepoClient;
  now?: () => number;
}): SyncController {
  const { host, store, makeClient } = opts;
  const now = opts.now ?? Date.now;

  let saved = store.load();
  let client: RepoClient | null = null;
  let current: SyncState = { phase: 'off', repo: null, lastSyncAt: null, message: null };
  let pending: RemoteFile | null = null; // the GitHub copy while a conflict waits for the owner
  let running: Promise<void> | null = null;
  let again = false;
  let quietTimer: ReturnType<typeof setTimeout> | undefined;
  let firstChangeAt: number | null = null;
  let pollTimer: ReturnType<typeof setInterval> | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;

  function set(patch: Partial<SyncState>): void {
    current = { ...current, repo: saved?.repo ?? null, lastSyncAt: saved?.lastSyncAt ?? null, ...patch };
    host.onState(current);
  }

  function persist(): void {
    store.save(saved);
  }

  function openClient(): boolean {
    const token = store.loadToken();
    const repo = saved ? parseRepo(saved.repo) : null;
    client = token && repo ? makeClient(repo.owner, repo.name, token) : null;
    return client !== null;
  }

  async function writeState(json: string): Promise<void> {
    if (!client || !saved) return;
    const md = boardToMarkdown(JSON.parse(json) as Board);
    const msg = `state.md from ${host.device()}`;
    try {
      saved.stateSha = await client.write(STATE_FILE, md, saved.stateSha, msg);
    } catch (err) {
      if (!(err instanceof GitHubError) || err.kind !== 'conflict') throw err;
      const live = await client.read(STATE_FILE);
      saved.stateSha = await client.write(STATE_FILE, md, live?.sha ?? null, msg);
    }
    persist();
  }

  async function push(json: string, hash: string, sha: string | null): Promise<'done' | 'stale'> {
    if (!client || !saved) return 'done';
    set({ phase: 'saving', message: null });
    try {
      saved.sha = await client.write(BOARD_FILE, json, sha, `Board from ${host.device()}`);
    } catch (err) {
      if (err instanceof GitHubError && err.kind === 'conflict') return 'stale';
      throw err;
    }
    saved.baseHash = hash;
    saved.lastSyncAt = now();
    persist();
    await writeState(json);
    return 'done';
  }

  function applyPull(remote: RemoteFile): boolean {
    if (!saved) return false;
    let parsed: unknown;
    try {
      parsed = JSON.parse(remote.text);
    } catch {
      parsed = null;
    }
    const board = validateBoard(parsed);
    if (!board) {
      set({ phase: 'error', message: 'The board on GitHub could not be read. Nothing was changed here.' });
      return false;
    }
    host.applyRemote(board);
    saved.sha = remote.sha;
    saved.baseHash = hashText(JSON.stringify(host.getBoard()));
    saved.lastSyncAt = now();
    persist();
    return true;
  }

  async function cycle(): Promise<void> {
    if (!client || !saved || pending) return;
    for (let attempt = 0; attempt < 2; attempt++) {
      if (current.phase !== 'saving') set({ phase: 'checking', message: null });
      const remote = await client.read(BOARD_FILE);
      const local = host.getBoard();
      const json = JSON.stringify(local);
      const hash = hashText(json);
      const action = decide({
        knownSha: saved.sha,
        remoteSha: remote?.sha ?? null,
        dirty: hash !== saved.baseHash,
        localIsSeed: isSeedLike(local),
      });
      if (action === 'noop') {
        saved.lastSyncAt = now();
        persist();
        set({ phase: 'idle', message: null });
        return;
      }
      if (action === 'push') {
        // Someone wrote between our read and write: look again once.
        if ((await push(json, hash, remote?.sha ?? null)) === 'stale') continue;
        set({ phase: 'idle', message: null });
        return;
      }
      if (action === 'pull' && remote) {
        if (host.isBusy()) {
          clearTimeout(retryTimer);
          retryTimer = setTimeout(() => void run(), BUSY_RETRY_MS);
          set({ phase: 'idle', message: null });
          return;
        }
        if (applyPull(remote)) set({ phase: 'idle', message: null });
        return;
      }
      if (action === 'conflict' && remote) {
        pending = remote;
        set({ phase: 'conflict', message: 'The board was changed on another device while this one had unsynced changes.' });
        return;
      }
    }
    set({ phase: 'error', message: 'The board kept changing on GitHub. Sync tries again in a minute.' });
  }

  /** Runs one sync cycle at a time; a request during a run queues one more. */
  function run(): Promise<void> {
    if (!client) return Promise.resolve();
    if (running) {
      again = true;
      return running;
    }
    running = (async () => {
      do {
        again = false;
        try {
          await cycle();
        } catch (err) {
          set(messageFor(err));
        }
      } while (again);
      running = null;
    })();
    return running;
  }

  function stamp(): string {
    return new Date(now()).toISOString().replace(/[:.]/g, '-');
  }

  if (saved && openClient()) set({ phase: 'idle', message: null });
  else set({ phase: 'off', message: null });

  return {
    async connect(repoText, token) {
      const repo = parseRepo(repoText);
      if (!repo) return 'Enter the data repo as owner/name, for example yourname/TrentNotesData.';
      const t = token.trim();
      if (!t) return 'Paste a GitHub token that can read and write the data repo.';
      const probe = makeClient(repo.owner, repo.name, t);
      try {
        const info = await probe.check();
        if (!info.private) return 'That repo is public. Use a private repo so your notes stay private.';
      } catch (err) {
        return messageFor(err).message;
      }
      const name = `${repo.owner}/${repo.name}`;
      if (!saved || saved.repo.toLowerCase() !== name.toLowerCase()) {
        saved = { repo: name, sha: null, baseHash: null, stateSha: null, lastSyncAt: null };
      }
      persist();
      store.saveToken(t);
      pending = null;
      openClient();
      set({ phase: 'idle', message: null });
      await run();
      return null;
    },

    forget() {
      store.saveToken(null);
      saved = null;
      persist();
      client = null;
      pending = null;
      clearTimeout(quietTimer);
      set({ phase: 'off', message: null });
    },

    syncNow: () => run(),

    changed() {
      if (!client) return;
      const t = now();
      if (firstChangeAt === null) firstChangeAt = t;
      clearTimeout(quietTimer);
      const wait = Math.max(0, Math.min(QUIET_MS, firstChangeAt + MAX_WAIT_MS - t));
      quietTimer = setTimeout(() => {
        firstChangeAt = null;
        void run();
      }, wait);
    },

    flush() {
      if (!client || firstChangeAt === null) return;
      clearTimeout(quietTimer);
      firstChangeAt = null;
      void run();
    },

    async resolve(keep) {
      if (!client || !saved || !pending) return;
      const remote = pending;
      const local = host.getBoard();
      const json = JSON.stringify(local);
      set({ phase: 'saving', message: null });
      try {
        if (keep === 'theirs') {
          // Back up this device's board, then take the GitHub copy.
          await client.write(`conflicts/board-${stamp()}-${host.device()}.json`, json, null, 'Backup before sync');
          pending = null;
          if (applyPull(remote)) set({ phase: 'idle', message: null });
        } else {
          // Back up the GitHub copy, then write this device's board over it.
          await client.write(`conflicts/board-${stamp()}-other.json`, remote.text, null, 'Backup before sync');
          pending = null;
          if ((await push(json, hashText(json), remote.sha)) === 'stale') await run();
          else set({ phase: 'idle', message: null });
        }
      } catch (err) {
        pending = remote;
        const m = messageFor(err);
        set({ phase: 'conflict', message: `${m.message} Nothing was changed.` });
      }
    },

    start() {
      clearInterval(pollTimer);
      pollTimer = setInterval(() => {
        if (host.isVisible() && firstChangeAt === null) void run();
      }, POLL_MS);
      void run();
    },

    dispose() {
      clearInterval(pollTimer);
      clearTimeout(quietTimer);
      clearTimeout(retryTimer);
    },

    state: () => current,
  };
}
