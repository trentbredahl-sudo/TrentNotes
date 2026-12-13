export type Id = string;

export interface Line {
  text: string;
  check: boolean; // the line has a checkbox
  done: boolean; // the checkbox is ticked; the text shows struck through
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
  body?: Line[]; // notes only
}

export interface TrashEntry {
  item: Item;
  deletedAt: number;
}

export interface Board {
  version: 1;
  items: Record<Id, Item>;
  trash: TrashEntry[]; // newest first
}

// screen = world * zoom + (x, y)
export interface Camera {
  x: number;
  y: number;
  zoom: number;
}
