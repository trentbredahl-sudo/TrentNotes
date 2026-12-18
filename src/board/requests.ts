// Agent requests on a card: the owner asks for work, a scheduled agent run does it on a branch and replies.
// The owner can reply to keep it going, or remove the request to make it a normal card again. Pure.
import type { AgentRequest, Board, Item, RequestTurn, RunUsage } from './types';

/** True when an agent should pick the request up: it has text and the last word is the owner's. */
export function needsRun(r: AgentRequest | undefined): boolean {
  if (!r || !r.text.trim()) return false;
  const last = r.turns[r.turns.length - 1];
  return !last || last.from === 'owner';
}

/** What a card's marker shows: null when there is no request. */
export function requestState(item: Pick<Item, 'request'>): 'waiting' | 'replied' | null {
  const r = item.request;
  if (!r || !r.text.trim()) return null;
  return needsRun(r) ? 'waiting' : 'replied';
}

/** The latest agent turn, or null. */
export function lastAgentTurn(r: AgentRequest): RequestTurn | null {
  for (let i = r.turns.length - 1; i >= 0; i--) if (r.turns[i].from === 'agent') return r.turns[i];
  return null;
}

/** Tokens and weekly percent used across every agent run on the request. */
export function totalUsage(r: AgentRequest): { tokens: number; weekPct: number | null; runs: number } {
  let tokens = 0;
  let weekPct: number | null = null;
  let runs = 0;
  for (const t of r.turns) {
    if (t.from !== 'agent' || !t.usage) continue;
    runs++;
    tokens += t.usage.tokens;
    if (t.usage.week) weekPct = (weekPct ?? 0) + Math.max(0, t.usage.week[1] - t.usage.week[0]);
  }
  return { tokens, weekPct, runs };
}

/** 2911085 -> "2.9M", 41000 -> "41K". */
export function shortTokens(n: number): string {
  if (n >= 1e6) return `${(n / 1e6).toFixed(1).replace(/\.0$/, '')}M`;
  if (n >= 1e3) return `${Math.round(n / 1e3)}K`;
  return String(n);
}

/** One plain line for a run's usage, for the panel and the board's Markdown. */
export function usageLine(u: RunUsage): string {
  const parts: string[] = [];
  if (u.week) parts.push(`week +${u.week[1] - u.week[0]}% (${u.week[0]} to ${u.week[1]})`);
  if (u.session) parts.push(`session +${u.session[1] - u.session[0]}%`);
  parts.push(`${shortTokens(u.tokens)} tokens`);
  if (u.minutes !== undefined) parts.push(`${u.minutes} min`);
  if (u.model) parts.push(u.model);
  return parts.join(', ');
}

/** Adds the owner's reply. */
export function addOwnerTurn(r: AgentRequest, text: string, now = new Date()): AgentRequest {
  return { ...r, turns: [...r.turns, { from: 'owner', text: text.trim(), at: now.toISOString() }] };
}

/** Adds an agent run's report. */
export function addAgentTurn(
  r: AgentRequest,
  text: string,
  outcome: NonNullable<RequestTurn['outcome']>,
  usage?: RunUsage,
  branch?: string,
  now = new Date(),
): AgentRequest {
  const turn: RequestTurn = { from: 'agent', text: text.trim(), at: now.toISOString(), outcome };
  if (usage) turn.usage = usage;
  return { ...r, ...(branch ? { branch } : {}), turns: [...r.turns, turn] };
}

export interface FoundRequest {
  item: Item;
  request: AgentRequest;
}

/** Every request on a board that is waiting for an agent run, oldest first. */
export function findOpenRequests(board: Board): FoundRequest[] {
  return Object.values(board.items)
    .filter((item) => item.kind === 'note' && needsRun(item.request))
    .map((item) => ({ item, request: item.request! }))
    .sort((a, b) => a.request.at.localeCompare(b.request.at));
}

const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const pair = (v: unknown): [number, number] | undefined =>
  Array.isArray(v) && v.length === 2 && num(v[0]) && num(v[1]) ? [v[0], v[1]] : undefined;

function sanitizeUsage(raw: unknown): RunUsage | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  if (!num(r.tokens)) return undefined;
  const u: RunUsage = { tokens: Math.max(0, Math.round(r.tokens)) };
  if (num(r.minutes)) u.minutes = r.minutes;
  if (typeof r.model === 'string' && r.model) u.model = r.model;
  const s = pair(r.session);
  if (s) u.session = s;
  const w = pair(r.week);
  if (w) u.week = w;
  return u;
}

/** Reads a saved request. Undefined when it is missing or broken. */
export function sanitizeRequest(raw: unknown): AgentRequest | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const r = raw as Record<string, unknown>;
  if (typeof r.text !== 'string') return undefined;
  const turns: RequestTurn[] = [];
  if (Array.isArray(r.turns)) {
    for (const e of r.turns) {
      if (!e || typeof e !== 'object') continue;
      const t = e as Record<string, unknown>;
      if ((t.from !== 'owner' && t.from !== 'agent') || typeof t.text !== 'string') continue;
      const turn: RequestTurn = { from: t.from, text: t.text, at: typeof t.at === 'string' ? t.at : '' };
      if (t.from === 'agent') {
        if (t.outcome === 'done' || t.outcome === 'stopped' || t.outcome === 'failed') turn.outcome = t.outcome;
        const u = sanitizeUsage(t.usage);
        if (u) turn.usage = u;
      }
      turns.push(turn);
    }
  }
  const out: AgentRequest = { text: r.text, at: typeof r.at === 'string' ? r.at : '', turns };
  if (typeof r.branch === 'string' && r.branch) out.branch = r.branch;
  return out;
}
