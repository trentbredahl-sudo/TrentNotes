// Picture files on this device. They live in IndexedDB (localStorage is far too small) under the
// hash of their contents, and are never changed after they are added.
import type { Pic } from './board/types';
import { MAX_PIC_BYTES, PIC_TYPES } from './board/pics';

const DB = 'tna-pictures';
const STORE = 'files';

let opening: Promise<IDBDatabase> | null = null;

function db(): Promise<IDBDatabase> {
  opening ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }).catch((err) => {
    opening = null; // try again next time
    throw err;
  });
  return opening;
}

async function run<T>(mode: IDBTransactionMode, work: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const d = await db();
  return new Promise<T>((resolve, reject) => {
    const tx = d.transaction(STORE, mode);
    const req = work(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

const urls = new Map<string, string>();
const waiting = new Map<string, Set<() => void>>();

export async function readPicture(id: string): Promise<Uint8Array | null> {
  const blob = await run<Blob | undefined>('readonly', (s) => s.get(id) as IDBRequest<Blob | undefined>);
  return blob ? new Uint8Array(await blob.arrayBuffer()) : null;
}

export async function hasPicture(id: string): Promise<boolean> {
  return (await run<number>('readonly', (s) => s.count(id))) > 0;
}

export async function storePicture(id: string, type: Pic['type'], bytes: Uint8Array | Blob): Promise<void> {
  const blob = new Blob([bytes as BlobPart], { type: `image/${type}` });
  await run('readwrite', (s) => s.put(blob, id));
  for (const tell of waiting.get(id) ?? []) tell();
  waiting.delete(id);
}

/** A URL to show a picture, or null while this device does not have the file. */
export async function pictureUrl(id: string): Promise<string | null> {
  const have = urls.get(id);
  if (have) return have;
  const blob = await run<Blob | undefined>('readonly', (s) => s.get(id) as IDBRequest<Blob | undefined>);
  if (!blob) return null;
  const again = urls.get(id);
  if (again) return again;
  const url = URL.createObjectURL(blob);
  urls.set(id, url);
  return url;
}

/** Calls back once when a missing picture arrives. */
export function whenPictureArrives(id: string, tell: () => void): void {
  const set = waiting.get(id) ?? new Set();
  set.add(tell);
  waiting.set(id, set);
}

/** Stores an image file and describes it. Throws a message for the owner when it cannot be used. */
export async function addPicture(file: Blob): Promise<Pic> {
  const type = file.type.replace(/^image\//, '') as Pic['type'];
  if (!PIC_TYPES.includes(type)) throw new Error('That file is not a picture this app can show. Use PNG, JPG, WebP or GIF.');
  if (file.size > MAX_PIC_BYTES) throw new Error('That picture is over 20 MB. Use a smaller one.');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error('That picture could not be read. The file may be damaged.');
  }
  const { width: w, height: h } = bitmap;
  bitmap.close();
  const bytes = await file.arrayBuffer();
  const id = await hash(bytes);
  try {
    await storePicture(id, type, file);
  } catch {
    throw new Error('Could not save the picture. Browser storage is full or blocked.');
  }
  return { id, type, w, h };
}

/** SHA-256 as hex. Plain http (the dev server on a phone) has no crypto.subtle, so it gets a random name. */
async function hash(bytes: ArrayBuffer): Promise<string> {
  const raw = crypto.subtle
    ? new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))
    : crypto.getRandomValues(new Uint8Array(32));
  return [...raw.subarray(0, 20)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
