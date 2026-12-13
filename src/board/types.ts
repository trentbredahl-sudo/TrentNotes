export type Id = string;

export interface Line {
  text: string;
  check: boolean; // the line has a checkbox
  done: boolean; // the checkbox is ticked; the text shows struck through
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

export interface Face {
  shape: 'rect' | 'round';
  halign: 'left' | 'center' | 'right';
  valign: 'top' | 'middle' | 'bottom';
  size: number; // font size in world px, 10 to 48
  wrap: 'clip' | 'wrap';
}

export interface Link {
  id: Id;
  a: Id;
  b: Id;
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
  body?: Line[]; // notes only
}

export interface TrashEntry {
  item: Item;
  deletedAt: number;
}

export interface Board {
  version: 2;
  items: Record<Id, Item>;
  trash: TrashEntry[]; // newest first
  links: Link[];
}

// screen = world * zoom + (x, y)
export interface Camera {
  x: number;
  y: number;
  zoom: number;
}
