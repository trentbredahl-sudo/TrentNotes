// Keeps this device's boards in step with the owner's private GitHub data repo.
// Files: boards.json (the board list), board.json (the first board), boards/<id>.json (the others),
// plus a readable state.md / boards/<id>.md next to each.
// Rules: never overwrite unsynced work without asking; the copy that loses a conflict is backed up first.
import type { Board, Pic } from '../board/types';
import { validateBoard } from '../board/storage';
import { boardToMarkdown } from '../board/markdown';
import { decide, hashText, isSeedLike, parseRepo } from '../board/sync';
import { boardFile, MAIN_ID, mergeIndex, sameIndex, stateFile, validateIndex, type BoardMeta } from '../board/boards';
import { picFile, picsOf } from '../board/pics';
import { GitHubError, type RemoteFile, type RepoClient } from './github';

export const SYNC_KEY = 'tna.sync';
export const TOKEN_KEY = 'tna.sync.token';

const INDEX_FILE = 'boards.json';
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

export interface BoardSync {
  sha: string | null;
  baseHash: string | null;
  stateSha: string | null;
}

export interface Saved {
  repo: string;
  boards: Record<string, BoardSync>;
  indexSha: string | null;
  lastSyncAt: number | null;
  /** Ids of pictures known to be in the repo. */
  pictures?: string[];
}

export interface SyncStore {
  load(): Saved | null;
  save(s: Saved | null): void;
  loadToken(): string | null;
  saveToken(t: string | null): void;
}

export interface SyncHost {
  getIndex(): BoardMeta[];
  setIndex(list: BoardMeta[]): void;
  /** The board shown on screen. Only it can be busy. */
  openId(): string;
  /** This device's copy of a board, or null when it has none. */
  getBoard(id: string): Board | null;
  /** This device's picture files. Left out where pictures are not supported. */
  pictures?: {
    has(id: string): Promise<boolean>;
    read(id: string): Promise<Uint8Array | null>;
    store(id: string, type: Pic['type'], bytes: Uint8Array): Promise<void>;
  };
  /** Replaces a board with the GitHub copy (the open one also loses its undo steps). */
  applyRemote(id: string, board: Board): void;
  /** True while something on the open board is held, being edited or typed in. A pull to it waits. */
  isBusy(): boolean;
  isVisible(): boolean;
  device(): string;
  onState(s: SyncState): void;
}

export interface SyncController {
  connect(repo: string, token: string): Promise<string | null>;
  forget(): void;
  syncNow(): Promise<void>;
  /** A board or the board list changed: push soon. */
  changed(): void;
  /** The page is being hidden: push now if needed. */
  flush(): void;
  resolve(keep: 'theirs' | 'mine'): Promise<void>;
  start(): void;
  dispose(): void;
  state(): SyncState;
}

const emptySync = (): BoardSync => ({ sha: null, baseHash: null, stateSha: null });
const str = (v: unknown): string | null => (typeof v === 'string' ? v : null);

/** Reads saved sync state, including the single-board shape used before boards existed. */
export function readSaved(raw: unknown): Saved | null {
  if (!raw || typeof raw !== 'object') return null;
  const p = raw as Record<string, unknown>;
  if (typeof p.repo !== 'string') return null;
  const boards: Record<string, BoardSync> = {};
  if (p.boards && typeof p.boards === 'object') {
    for (const [id, v] of Object.entries(p.boards as Record<string, unknown>)) {
      const b = (v ?? {}) as Record<string, unknown>;
      boards[id] = { sha: str(b.sha), baseHash: str(b.baseHash), stateSha: str(b.stateSha) };
    }
  } else if ('sha' in p) {
    boards[MAIN_ID] = { sha: str(p.sha), baseHash: str(p.baseHash), stateSha: str(p.stateSha) };
  }
  return {
    repo: p.repo,
    boards,
    indexSha: str(p.indexSha),
    lastSyncAt: typeof p.lastSyncAt === 'number' ? p.lastSyncAt : null,
    pictures: Array.isArray(p.pictures) ? p.pictures.filter((v): v is string => typeof v === 'string') : [],
  };
}

export function localStore(): SyncStore {
  return {
    load() {
      try {
        const raw = localStorage.getItem(SYNC_KEY);
        return raw ? readSaved(JSON.parse(raw)) : null;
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

/** Thrown inside a cycle when GitHub kept changing under us. */
class Stale extends Error {}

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
  let pending: { id: string; remote: RemoteFile } | null = null; // waits for the owner to pick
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

  function slot(id: string): BoardSync {
    if (!saved) return emptySync();
    return (saved.boards[id] ??= emptySync());
  }

  function nameOf(id: string): string {
    return host.getIndex().find((m) => m.id === id)?.name ?? 'Untitled board';
  }

  async function writeState(id: string, json: string): Promise<void> {
    if (!client || !saved) return;
    const s = slot(id);
    const md = boardToMarkdown(JSON.parse(json) as Board);
    const msg = `${stateFile(id)} from ${host.device()}`;
    try {
      s.stateSha = await client.write(stateFile(id), md, s.stateSha, msg);
    } catch (err) {
      if (!(err instanceof GitHubError) || err.kind !== 'conflict') throw err;
      const live = await client.read(stateFile(id));
      s.stateSha = await client.write(stateFile(id), md, live?.sha ?? null, msg);
    }
    persist();
  }

  async function push(id: string, json: string, hash: string, sha: string | null): Promise<'done' | 'stale'> {
    if (!client || !saved) return 'done';
    set({ phase: 'saving', message: null });
    const s = slot(id);
    try {
      s.sha = await client.write(boardFile(id), json, sha, `${nameOf(id)} from ${host.device()}`);
    } catch (err) {
      if (err instanceof GitHubError && err.kind === 'conflict') return 'stale';
      throw err;
    }
    s.baseHash = hash;
    saved.lastSyncAt = now();
    persist();
    await writeState(id, json);
    return 'done';
  }

  /** Returns false when the open board is busy and the pull must wait. */
  function applyPull(id: string, remote: RemoteFile): boolean {
    if (!saved) return true;
    let parsed: unknown;
    try {
      parsed = JSON.parse(remote.text);
    } catch {
      parsed = null;
    }
    const board = validateBoard(parsed);
    if (!board) {
      throw new Error(`unreadable:${id}`);
    }
    if (id === host.openId() && host.isBusy()) return false;
    host.applyRemote(id, board);
    const s = slot(id);
    s.sha = remote.sha;
    s.baseHash = hashText(JSON.stringify(host.getBoard(id)));
    saved.lastSyncAt = now();
    persist();
    return true;
  }

  async function syncIndex(): Promise<void> {
    if (!client || !saved) return;
    for (let attempt = 0; attempt < 2; attempt++) {
      const remote = await client.read(INDEX_FILE);
      let remoteList: BoardMeta[] | null = null;
      try {
        remoteList = remote ? validateIndex(JSON.parse(remote.text)) : null;
      } catch {
        remoteList = null;
      }
      const local = host.getIndex();
      const merged = mergeIndex(local, remoteList ?? []);
      if (!sameIndex(merged, local)) host.setIndex(merged);
      if (remote && remoteList && sameIndex(merged, remoteList)) {
        saved.indexSha = remote.sha;
        persist();
        return;
      }
      try {
        saved.indexSha = await client.write(
          INDEX_FILE,
          JSON.stringify({ boards: merged }, null, 2),
          remote?.sha ?? null,
          `Board list from ${host.device()}`,
        );
        persist();
        return;
      } catch (err) {
        if (!(err instanceof GitHubError) || err.kind !== 'conflict') throw err;
      }
    }
    throw new Stale();
  }

  /** One board. Returns 'conflict' when the owner must choose, 'wait' when the open board is busy. */
  async function syncBoard(id: string): Promise<'ok' | 'conflict' | 'wait'> {
    if (!client || !saved) return 'ok';
    for (let attempt = 0; attempt < 2; attempt++) {
      const remote = await client.read(boardFile(id));
      const local = host.getBoard(id);
      if (!local) {
        if (!remote) return 'ok';
        return applyPull(id, remote) ? 'ok' : 'wait';
      }
      const json = JSON.stringify(local);
      const hash = hashText(json);
      const s = slot(id);
      if (remote && remote.text === json) {
        // Already the same on both sides (for example after reconnecting).
        s.sha = remote.sha;
        s.baseHash = hash;
        persist();
        return 'ok';
      }
      const action = decide({
        knownSha: s.sha,
        remoteSha: remote?.sha ?? null,
        dirty: hash !== s.baseHash,
        localIsSeed: id === MAIN_ID ? isSeedLike(local) : Object.keys(local.items).length === 0,
      });
      if (action === 'noop') return 'ok';
      if (action === 'push') {
        // Someone wrote between our read and write: look again once.
        if ((await push(id, json, hash, remote?.sha ?? null)) === 'stale') continue;
        return 'ok';
      }
      if (action === 'pull' && remote) return applyPull(id, remote) ? 'ok' : 'wait';
      if (action === 'conflict' && remote) {
        pending = { id, remote };
        return 'conflict';
      }
    }
    throw new Stale();
  }

  /**
   * Sends pictures the repo lacks and fetches ones this device lacks. Files never change, so there is
   * nothing to merge. One still missing on both sides is looked for again next time.
   */
  async function syncPictures(ids: string[]): Promise<void> {
    const files = host.pictures;
    if (!files || !client || !saved) return;
    const sent = new Set(saved.pictures ?? []);
    const seen = new Set<string>();
    for (const id of ids) {
      const board = host.getBoard(id);
      if (!board) continue;
      for (const pic of picsOf(board)) {
        if (seen.has(pic.id)) continue;
        seen.add(pic.id);
        const here = await files.has(pic.id);
        if (here && sent.has(pic.id)) continue;
        if (here) {
          const bytes = await files.read(pic.id);
          if (!bytes) continue;
          set({ phase: 'saving', message: null });
          await client.addBytes(picFile(pic), bytes, `Picture from ${host.device()}`);
        } else {
          const bytes = await client.readBytes(picFile(pic));
          if (!bytes) continue;
          await files.store(pic.id, pic.type, bytes);
        }
        sent.add(pic.id);
        saved.pictures = [...sent];
        persist();
      }
    }
  }

  async function cycle(): Promise<void> {
    if (!client || !saved || pending) return;
    if (current.phase !== 'saving') set({ phase: 'checking', message: null });
    await syncIndex();
    // The open board first, then the rest (boards in the bin too, so a restore has them).
    const open = host.openId();
    const ids = [open, ...host.getIndex().map((m) => m.id).filter((id) => id !== open)];
    let waiting = false;
    for (const id of ids) {
      const r = await syncBoard(id);
      if (r === 'conflict') {
        set({
          phase: 'conflict',
          message: `The board "${nameOf(id)}" was changed on another device while this one had unsynced changes.`,
        });
        return;
      }
      if (r === 'wait') waiting = true;
    }
    if (waiting) {
      clearTimeout(retryTimer);
      retryTimer = setTimeout(() => void run(), BUSY_RETRY_MS);
    }
    await syncPictures(ids);
    saved.lastSyncAt = now();
    persist();
    set({ phase: 'idle', message: null });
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
          if (err instanceof Stale) {
            set({ phase: 'error', message: 'The boards kept changing on GitHub. Sync tries again in a minute.' });
          } else if (err instanceof Error && err.message.startsWith('unreadable:')) {
            const id = err.message.slice('unreadable:'.length);
            set({ phase: 'error', message: `The board "${nameOf(id)}" on GitHub could not be read. Nothing was changed here.` });
          } else {
            set(messageFor(err));
          }
        }
      } while (again);
      running = null;
    })();
    return running;
  }

  function stamp(): string {
    return new Date(now()).toISOString().replace(/[:.]/g, '-');
  }

  function backupName(id: string, who: string): string {
    return `conflicts/${id === MAIN_ID ? 'board' : id}-${stamp()}-${who}.json`;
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
        saved = { repo: name, boards: {}, indexSha: null, lastSyncAt: null };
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
      const { id, remote } = pending;
      const local = host.getBoard(id);
      const json = JSON.stringify(local);
      set({ phase: 'saving', message: null });
      try {
        if (keep === 'theirs') {
          // Back up this device's board, then take the GitHub copy.
          await client.write(backupName(id, host.device()), json, null, 'Backup before sync');
          pending = null;
          applyPull(id, remote);
        } else {
          // Back up the GitHub copy, then write this device's board over it.
          await client.write(backupName(id, 'other'), remote.text, null, 'Backup before sync');
          pending = null;
          await push(id, json, hashText(json), remote.sha);
        }
        // Carry on with any other boards (and any stale write) in a normal cycle.
        await run();
      } catch (err) {
        pending = { id, remote };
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
