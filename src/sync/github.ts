// A tiny GitHub contents API client. Browser fetch only, no packages.
// The token is sent only to api.github.com and is never logged.
import { decodeBytes, decodeText, encodeBytes, encodeText } from '../board/sync';

export type GitHubErrorKind = 'auth' | 'missing' | 'conflict' | 'rate' | 'network' | 'other';

export class GitHubError extends Error {
  constructor(
    public kind: GitHubErrorKind,
    public status: number,
  ) {
    super(`GitHub ${kind} (${status})`);
  }
}

export interface RemoteFile {
  sha: string;
  text: string;
}

export interface RepoClient {
  /** The file and its sha, or null when it does not exist. */
  read(path: string): Promise<RemoteFile | null>;
  /** Writes the file. `sha` must be the current sha (null to create). Returns the new sha. Throws `conflict` when someone else wrote first. */
  write(path: string, text: string, sha: string | null, message: string): Promise<string>;
  /** A binary file's bytes, or null when it does not exist. */
  readBytes(path: string): Promise<Uint8Array | null>;
  /** Adds a binary file. A file already there is left as it is. */
  addBytes(path: string, bytes: Uint8Array, message: string): Promise<void>;
  /** Confirms the repo is reachable with this token. */
  check(): Promise<{ private: boolean }>;
}

const API = 'https://api.github.com';

export function githubClient(owner: string, name: string, token: string, fetchFn: typeof fetch = fetch): RepoClient {
  const base = `${API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`;
  const headers = {
    Accept: 'application/vnd.github+json',
    Authorization: `Bearer ${token}`,
    'X-GitHub-Api-Version': '2022-11-28',
  };
  const filePath = (path: string) => path.split('/').map(encodeURIComponent).join('/');

  async function call(url: string, init: RequestInit = {}): Promise<Response> {
    let res: Response;
    try {
      // no-store: GitHub's responses are cacheable for 60s, which would hide the other device's edits.
      res = await fetchFn(url, { ...init, headers: { ...headers, ...(init.headers ?? {}) }, cache: 'no-store' });
    } catch {
      throw new GitHubError('network', 0);
    }
    if (res.ok) return res;
    if (res.status === 401) throw new GitHubError('auth', 401);
    if (res.status === 403 || res.status === 429) {
      const out = res.headers.get('x-ratelimit-remaining') === '0' || res.status === 429;
      throw new GitHubError(out ? 'rate' : 'auth', res.status);
    }
    if (res.status === 404) throw new GitHubError('missing', 404);
    if (res.status === 409 || res.status === 422) throw new GitHubError('conflict', res.status);
    throw new GitHubError('other', res.status);
  }

  return {
    async read(path) {
      let res: Response;
      try {
        res = await call(`${base}/contents/${filePath(path)}`);
      } catch (err) {
        if (err instanceof GitHubError && err.kind === 'missing') return null;
        throw err;
      }
      const body = (await res.json()) as { sha: string; content?: string; encoding?: string };
      if (body.encoding === 'base64' && body.content) return { sha: body.sha, text: decodeText(body.content) };
      // Files over 1 MB come back without content: fetch the blob instead.
      const blob = await call(`${base}/git/blobs/${body.sha}`);
      const b = (await blob.json()) as { content: string };
      return { sha: body.sha, text: decodeText(b.content) };
    },

    async write(path, text, sha, message) {
      const res = await call(`${base}/contents/${filePath(path)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, content: encodeText(text), ...(sha ? { sha } : {}) }),
      });
      const body = (await res.json()) as { content: { sha: string } };
      return body.content.sha;
    },

    async readBytes(path) {
      let res: Response;
      try {
        res = await call(`${base}/contents/${filePath(path)}`);
      } catch (err) {
        if (err instanceof GitHubError && err.kind === 'missing') return null;
        throw err;
      }
      const body = (await res.json()) as { sha: string; content?: string; encoding?: string };
      if (body.encoding === 'base64' && body.content) return decodeBytes(body.content);
      const blob = await call(`${base}/git/blobs/${body.sha}`);
      return decodeBytes(((await blob.json()) as { content: string }).content);
    },

    async addBytes(path, bytes, message) {
      try {
        await call(`${base}/contents/${filePath(path)}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ message, content: encodeBytes(bytes) }),
        });
      } catch (err) {
        // 422: the file exists. Names come from the contents, so it is the same picture.
        // 409 is different: another write got in first, so it must be tried again.
        if (err instanceof GitHubError && err.status === 422) return;
        throw err;
      }
    },

    async check() {
      const res = await call(base);
      const body = (await res.json()) as { private?: boolean };
      return { private: Boolean(body.private) };
    },
  };
}
