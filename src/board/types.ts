export type Id = string;

export interface Item {
  id: Id;
  kind: 'note' | 'bucket';
  title: string;
  parent: Id | null; // the bucket it belongs to, or null for the top level
  x: number; // top-left corner, world units, absolute
  y: number;
  w: number; // size in world units
  h: number;
}

export interface Board {
  items: Record<Id, Item>;
}

// screen = world * zoom + (x, y)
export interface Camera {
  x: number;
  y: number;
  zoom: number;
}
