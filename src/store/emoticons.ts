import { create } from "zustand";

/**
 * 내 이모티콘: the user's own small images, kept on this computer. Synology Chat has no custom
 * stickers (SYNO.Chat.Sticker only lists the built-in set), so an emoticon is sent as an ordinary
 * image file named `emoticon-<name>.<ext>`. Every client shows it as a picture; this app recognises
 * the prefix and draws it small, without the attachment frame.
 */
/** 아이콘: the 64px picture as an emoticon. 원본: the image as it was added, as an ordinary photo. */
export type EmoticonSendMode = "icon" | "original";
/** `mode` is chosen once per emoticon; missing means "icon". */
export interface Emoticon { id: string; name: string; dataUrl: string; mode?: EmoticonSendMode }

export const EMOTICON_PREFIX = "emoticon-";
export const EMOTICON_SIZE = 64;
const KEY = "chatviewer.emoticons";
/** Animated GIFs are kept as they are (a canvas would freeze them), up to this size. */
const MAX_GIF_BYTES = 512 * 1024;

export const isEmoticonFile = (name?: string) => !!name && name.startsWith(EMOTICON_PREFIX) && /\.(png|gif|webp|jpe?g)$/i.test(name);

const load = (): Emoticon[] => { try { return JSON.parse(localStorage.getItem(KEY) ?? "[]"); } catch { return []; } };
const save = (items: Emoticon[]) => { try { localStorage.setItem(KEY, JSON.stringify(items)); } catch { /* quota */ } };

const readAsDataUrl = (f: Blob) => new Promise<string>((res, rej) => {
  const r = new FileReader();
  r.onload = () => res(String(r.result));
  r.onerror = () => rej(r.error);
  r.readAsDataURL(f);
});

/** Fits the image into EMOTICON_SIZE×EMOTICON_SIZE (never enlarges) and returns a PNG data URL. */
async function toEmoticonPng(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error("이미지를 읽지 못했어요")); i.src = url; });
    const scale = Math.min(1, EMOTICON_SIZE / Math.max(img.naturalWidth, img.naturalHeight));
    const w = Math.max(1, Math.round(img.naturalWidth * scale)), h = Math.max(1, Math.round(img.naturalHeight * scale));
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const ctx = c.getContext("2d")!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, 0, 0, w, h);
    return c.toDataURL("image/png");
  } finally { URL.revokeObjectURL(url); }
}

/* Originals can be megabytes, too big for localStorage (≈5 MB in all), so they live in IndexedDB by id. */
const DB = "chatviewer-emoticons", STORE = "originals";
function db(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}
async function idb<T>(mode: IDBTransactionMode, run: (s: IDBObjectStore) => IDBRequest): Promise<T> {
  const d = await db();
  return new Promise<T>((res, rej) => {
    const req = run(d.transaction(STORE, mode).objectStore(STORE));
    req.onsuccess = () => res(req.result as T);
    req.onerror = () => rej(req.error);
  });
}
interface Original { fileType: string; bytes: ArrayBuffer }
const putOriginal = (id: string, o: Original) => idb<void>("readwrite", (s) => s.put(o, id));
const getOriginal = (id: string) => idb<Original | undefined>("readonly", (s) => s.get(id));
const delOriginal = (id: string) => idb<void>("readwrite", (s) => s.delete(id)).catch(() => undefined);

const EXT: Record<string, string> = { "image/png": "png", "image/gif": "gif", "image/webp": "webp", "image/jpeg": "jpg" };

/** The image as it was added, named like an ordinary photo; null for emoticons added before originals were kept. */
export async function originalFile(e: Emoticon): Promise<{ fileName: string; bytes: Uint8Array } | null> {
  const o = await getOriginal(e.id).catch(() => undefined);
  if (!o) return null;
  return { fileName: `${e.name}.${EXT[o.fileType] ?? "png"}`, bytes: new Uint8Array(o.bytes) };
}

/** A name usable inside a file name: the original file name without extension and odd characters. */
const nameFrom = (fileName: string) => fileName.replace(/\.[^.]+$/, "").replace(/[\\/:*?"<>|\s]+/g, "_").replace(/^emoticon-/, "").slice(0, 40) || "emoticon";

export function emoticonFile(e: Emoticon): { fileName: string; bytes: Uint8Array } {
  const [head, b64] = e.dataUrl.split(",", 2);
  const ext = /image\/gif/.test(head) ? "gif" : "png";
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return { fileName: `${EMOTICON_PREFIX}${e.name}.${ext}`, bytes };
}

interface EmoticonState {
  items: Emoticon[];
  setMode: (id: string, mode: EmoticonSendMode) => void;
  add: (files: File[]) => Promise<void>;
  remove: (id: string) => void;
}

export const useEmoticons = create<EmoticonState>((set, get) => ({
  items: load(),
  setMode: (id, mode) => {
    const items = get().items.map((e) => (e.id === id ? { ...e, mode } : e));
    set({ items });
    save(items);
  },
  add: async (files) => {
    const added: Emoticon[] = [];
    for (const f of files) {
      if (!f.type.startsWith("image/")) continue;
      const dataUrl = f.type === "image/gif" && f.size <= MAX_GIF_BYTES ? await readAsDataUrl(f) : await toEmoticonPng(f);
      let name = nameFrom(f.name);
      const taken = new Set([...get().items, ...added].map((e) => e.name));
      for (let n = 2; taken.has(name); n++) name = `${nameFrom(f.name)}_${n}`;
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      await putOriginal(id, { fileType: f.type, bytes: await f.arrayBuffer() }).catch(() => undefined);
      added.push({ id, name, dataUrl });
    }
    if (!added.length) return;
    const items = [...get().items, ...added];
    set({ items });
    save(items);
  },
  remove: (id) => {
    void delOriginal(id);
    const items = get().items.filter((e) => e.id !== id);
    set({ items });
    save(items);
  },
}));

// Other windows (floating chats) share localStorage: pick up their additions and removals.
window.addEventListener("storage", (e) => { if (e.key === KEY) useEmoticons.setState({ items: load() }); });
