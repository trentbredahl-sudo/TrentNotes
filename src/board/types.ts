import type { Priority } from './priority';

export type Id = string;

export type Tint = 'slate' | 'sage' | 'moss' | 'sand' | 'clay' | 'rose' | 'plum' | 'dusk';

export interface Face {
  shape: 'rect' | 'round';
  halign: 'left' | 'center' | 'right';
  valign: 'top' | 'middle' | 'bottom';
  size: number; // font size in world px, 1 to 48
  wrap: 'clip' | 'wrap';
}

export interface Col {
  name: string;
  list?: Id;
}

export type Block =
  | { id: Id; type: 'text' | 'h1' | 'h2' | 'h3' | 'bullet'; text: string }
  | { id: Id; type: 'check'; text: string; done: boolean }
  | { id: Id; type: 'select'; text: string; list: Id; value: string }
  | { id: Id; type: 'table'; cols: Col[]; rows: string[][] };

export interface Link {
  id: Id;
  a: Id;
  b: Id;
  flow?: true; // bucket to bucket: drawn as an arrow from a to b, followed by flow cards
}

export interface OptionList {
  id: Id;
  name: string;
  options: string[];
}

/** A question on a note, and its answer ('' while it waits). */
export interface Ask {
  id: Id;
  from: 'owner' | 'agent';
  q: string;
  a: string;
  urgent?: true; // agents also list it on the Home board
}

/** How much of the plan one agent run used. Percents are whole numbers read before and after the run. */
export interface RunUsage {
  tokens: number;
  minutes?: number;
  model?: string; // the worker model
  session?: [number, number]; // session percent before, after
  week?: [number, number]; // weekly percent before, after
}

/** One message in an agent request: the owner's reply, or an agent run's report. */
export interface RequestTurn {
  from: 'owner' | 'agent';
  text: string;
  at: string; // ISO time
  outcome?: 'done' | 'stopped' | 'failed'; // agent turns only
  usage?: RunUsage; // agent turns only
}

/** Work the owner asks an agent to do on a card. Runs on a branch; the agent's reports land in turns. */
export interface AgentRequest {
  text: string;
  at: string; // ISO time it was made
  turns: RequestTurn[];
  branch?: string;
}

/** A picture on a note. The file itself never changes; a crop only says which part is shown. */
export interface Pic {
  id: string; // the file's name without its ending, made from its contents
  type: 'png' | 'jpeg' | 'webp' | 'gif';
  w: number; // the original's size in px
  h: number;
  crop?: { x: number; y: number; w: number; h: number }; // in px of the original
}

export interface Item {
  id: Id;
  kind: 'note' | 'bucket';
  title: string;
  parent: Id | null; // the bucket it belongs to, or null for the top level
  x: number; // top-left corner, world units, absolute
  y: number;
  w: number; // size in world units
  h: number;
  mode?: 'portal' | 'pad'; // notes only; missing means portal
  face?: Partial<Face>; // notes only; missing fields use the default
  sized?: boolean; // notes only; true once resized by hand
  doc?: Block[]; // notes only; shown for portals
  color?: Tint; // notes and buckets; missing means default colour
  clear?: true; // notes and buckets; present means see-through fill
  locked?: true; // notes and buckets; present means it cannot be moved or resized
  priority?: Priority; // notes only
  asks?: Ask[]; // notes only; questions between the owner and agents
  request?: AgentRequest; // notes only; work the owner asked an agent to do
  pic?: Pic; // notes only; present means the note shows a picture and its title is the description
  flow?: true; // notes only; present means it shows a Next button that moves it along its bucket's flow arrow
}

export interface TrashEntry {
  item: Item;
  deletedAt: number;
}

export interface Board {
  version: 3;
  items: Record<Id, Item>;
  trash: TrashEntry[]; // newest first
  links: Link[];
  lists: OptionList[];
}

// screen = world * zoom + (x, y)
export interface Camera {
  x: number;
  y: number;
  zoom: number;
}
