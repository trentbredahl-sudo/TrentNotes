<script lang="ts">
  import type { SyncState } from './sync/controller';

  interface Props {
    status: SyncState;
    onConnect: (repo: string, token: string) => Promise<string | null>;
    onSyncNow: () => void;
    onForget: () => void;
  }

  let { status, onConnect, onSyncNow, onForget }: Props = $props();

  let repo = $state('');
  let token = $state('');
  let busy = $state(false);
  let error = $state<string | null>(null);
  let editing = $state(false);

  const connected = $derived(status.phase !== 'off');
  const showForm = $derived(!connected || editing);

  function timeOf(t: number | null): string {
    return t === null ? '' : new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }

  const statusText = $derived.by(() => {
    switch (status.phase) {
      case 'off':
        return 'Not set up. Boards are saved on this device only.';
      case 'checking':
        return 'Checking GitHub...';
      case 'saving':
        return 'Saving to GitHub...';
      case 'idle':
        return status.lastSyncAt ? `Synced at ${timeOf(status.lastSyncAt)}.` : 'Connected. Waiting for the first sync.';
      default:
        return status.message ?? '';
    }
  });

  async function connect(e: SubmitEvent) {
    e.preventDefault();
    if (busy) return;
    busy = true;
    error = null;
    const r = repo || status.repo || '';
    const result = await onConnect(r, token);
    busy = false;
    if (result) {
      error = result;
      return;
    }
    token = '';
    editing = false;
  }
</script>

<section class="sync-card" aria-labelledby="sync-title">
  <h3 id="sync-title">Sync</h3>
  <p class="status" class:warn={status.phase === 'error' || status.phase === 'conflict'} role="status">{statusText}</p>
  {#if connected && status.repo}
    <p class="repo">Data repo: {status.repo}</p>
  {/if}

  {#if showForm}
    <form class="sync-form" onsubmit={connect}>
      <label for="sync-repo">Private data repo</label>
      <input
        id="sync-repo"
        type="text"
        placeholder="yourname/TrentNotesData"
        autocomplete="off"
        autocapitalize="off"
        spellcheck="false"
        value={repo || status.repo || ''}
        oninput={(e) => (repo = e.currentTarget.value)}
      />
      <label for="sync-token">GitHub token</label>
      <input
        id="sync-token"
        type="password"
        autocomplete="off"
        spellcheck="false"
        placeholder="Paste the token for the data repo"
        bind:value={token}
      />
      <p class="hint">
        Use a fine-grained token limited to the data repo, with Contents set to Read and write. It stays on this device.
      </p>
      {#if error}
        <p class="error" role="alert">{error}</p>
      {/if}
      <div class="actions">
        <button type="submit" disabled={busy}>{busy ? 'Connecting...' : 'Connect'}</button>
        {#if editing}
          <button type="button" onclick={() => { editing = false; error = null; token = ''; }}>Cancel</button>
        {/if}
      </div>
    </form>
  {:else}
    <div class="actions">
      <button type="button" onclick={onSyncNow} disabled={status.phase === 'saving' || status.phase === 'checking'}>Sync now</button>
      <button type="button" onclick={() => (editing = true)}>Change token</button>
    </div>
    <button type="button" class="forget" onclick={onForget}>Forget on this device</button>
    <p class="hint">Forget removes the token from this device. The board here and on GitHub stays.</p>
  {/if}
</section>

<style>
  .sync-card {
    flex: none;
    padding: 8px;
    background: var(--bg);
    border: 1px solid var(--bar-border);
    border-radius: var(--radius);
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  h3 {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
  }

  p {
    margin: 0;
    font-size: 13px;
  }

  .status {
    color: var(--text);
  }

  /* Same warning red as the app's Delete buttons. */
  .status.warn,
  .error {
    color: #ff9b9b;
  }

  .repo,
  .hint {
    color: var(--text-dim);
  }

  .sync-form {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }

  label {
    font-size: 13px;
    color: var(--text-dim);
    margin-top: 4px;
  }

  input {
    min-height: 44px;
    padding: 0 8px;
    background: var(--bar);
    color: var(--text);
    border: 1px solid var(--bar-border);
    border-radius: var(--radius);
    font: inherit;
    min-width: 0;
  }

  input:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }

  .actions {
    display: flex;
    gap: 6px;
    margin-top: 4px;
  }

  button {
    flex: 1;
    min-height: 44px;
    padding: 0 10px;
    background: var(--btn-face);
    color: var(--btn-text);
    border: 1px solid;
    border-color: var(--bevel);
    border-radius: var(--btn-radius);
    font: inherit;
    cursor: pointer;
    white-space: nowrap;
    transition: var(--btn-ease);
  }

  button:hover:not(:disabled) {
    background: var(--btn-face-hover);
  }

  button:active:not(:disabled) {
    border-color: var(--bevel-pressed);
  }

  button:disabled {
    opacity: 0.45;
    cursor: default;
  }

  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }

  .forget {
    flex: none;
    color: var(--btn-danger);
    border-color: var(--btn-danger);
  }

  .forget:hover:not(:disabled) {
    background: var(--btn-danger);
    color: var(--btn-danger-text);
  }
</style>
