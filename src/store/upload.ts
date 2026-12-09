import { create } from "zustand";
import { listen } from "@tauri-apps/api/event";
import { chat, describeSendError, files, isTransientApiError } from "../api/client";
import { useChat } from "./chat";
import { useSession } from "./session";
import { useToast } from "./toast";
import { usePendingFiles } from "./pending";
import type { Post } from "../api/types";

export interface UploadSource { path?: string; bytes?: Uint8Array; fileName: string; message?: string; threadId?: number | null }

export interface UploadItem {
  id: string;
  channelId: number;
  /** Set for a file sent as a reply to this message. */
  threadId?: number | null;
  fileName: string;
  sent: number;
  total: number;
  status: "queued" | "uploading" | "done";
  /** A file being saved to disk instead of sent. */
  download?: boolean;
  /** Smoothed transfer speed in bytes per second (0 until two progress events have arrived). */
  speed?: number;
  lastAt?: number;
  lastSent?: number;
}

/** A finished (or failed) transfer, kept in the transfer history until it is cleared or 30 days pass. */
export interface TransferRecord {
  id: string;
  download: boolean;
  fileName: string;
  channelId: number;
  threadId?: number | null;
  size: number;
  ok: boolean;
  error?: string;
  at: number;
  /** Where a download was saved. */
  path?: string;
  /** Kept so a failed download can be started again from the list. */
  post?: Post;
}

interface UploadState {
  items: Record<string, UploadItem>;
  history: TransferRecord[];
  clearHistory: (id?: string) => void;
  start: (channelId: number, src: UploadSource) => Promise<void>;
  dismiss: (id: string) => void;
  /** Saves a posted file to `path`, with a progress bar and a message when it is done or fails. */
  download: (post: Post, path: string) => Promise<void>;
}

const HISTORY_KEEP_MS = 30 * 24 * 60 * 60 * 1000;
const HISTORY_MAX = 300;
const HISTORY_KEY = "chatviewer.transfers";
/** The transfer history survives restarts; the Post kept for "다시 받기" is memory-only. */
function loadHistory(): TransferRecord[] {
  try {
    const now = Date.now();
    return (JSON.parse(localStorage.getItem(HISTORY_KEY) ?? "[]") as TransferRecord[]).filter((h) => now - h.at < HISTORY_KEEP_MS).slice(0, HISTORY_MAX);
  } catch { return []; }
}
const MAX_PARALLEL_DOWNLOADS = 3;

/** Applies a progress event and updates the smoothed speed. */
function progress(id: string, sent: number, total: number) {
  const now = Date.now();
  useUploads.setState((s) => {
    const it = s.items[id];
    if (!it) return {};
    let speed = it.speed ?? 0;
    if (it.lastAt != null && it.lastSent != null && now > it.lastAt && sent >= it.lastSent) {
      const inst = ((sent - it.lastSent) * 1000) / (now - it.lastAt);
      speed = speed ? speed * 0.8 + inst * 0.2 : inst;
    }
    return { items: { ...s.items, [id]: { ...it, sent, total: total || it.total, speed, lastAt: now, lastSent: sent } } };
  });
}

function record(r: Omit<TransferRecord, "at">) {
  const now = Date.now();
  useUploads.setState((s) => ({ history: [{ ...r, at: now }, ...s.history.filter((h) => h.id !== r.id && now - h.at < HISTORY_KEEP_MS)].slice(0, HISTORY_MAX) }));
}

let listening = false;
async function ensureListener() {
  if (listening) return;
  listening = true;
  await listen<{ id: string; sent: number; total: number }>("chat://upload-progress", (e) => progress(e.payload.id, e.payload.sent, e.payload.total));
  await listen<{ id: string; sent: number; total: number }>("chat://download-progress", (e) => progress(e.payload.id, e.payload.sent, e.payload.total));
  // The file post usually reaches the list through the socket before the upload call returns.
  // Settle the matching bar in the same tick so the bar vanishes exactly when the message appears.
  window.addEventListener("chat:post-created", (ev) => {
    const { channelId, post } = (ev as CustomEvent<{ channelId: number; post: Post }>).detail;
    const name = post.file_props?.name;
    const me = useSession.getState().info?.user_id;
    if (!name || post.creator_id !== me) return;
    const hit = Object.values(useUploads.getState().items).find((u) => u.channelId === channelId && u.status === "uploading" && !u.download && u.fileName === name);
    if (hit) useUploads.getState().dismiss(hit.id);
  });
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The NAS answered "busy" (117 and friends) but may still have stored the file: look for it before sending again. */
async function uploadResilient(id: string, channelId: number, src: UploadSource): Promise<Post> {
  const me = useSession.getState().info?.user_id ?? 0;
  const startedAt = useSession.getState().serverNow() - 5000;
  const threadId = src.threadId ?? undefined;
  let lastError: unknown;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt > 0) {
      await sleep(2000 * attempt);
      const recent = await chat.listPosts(channelId, { prevCount: 20, threadId }).catch(() => null);
      if (recent === null) continue;
      const landed = recent.find((p) => p.creator_id === me && p.file_props?.name === src.fileName && p.create_at >= startedAt);
      if (landed) return landed;
    }
    try {
      return await files.upload({
        channelId,
        path: src.path,
        bytes: src.bytes ? Array.from(src.bytes) : undefined,
        fileName: src.fileName,
        message: src.message,
        threadId: src.threadId ?? null,
        uploadId: id,
      });
    } catch (e) {
      if (!isTransientApiError(e)) throw e;
      lastError = e;
    }
  }
  throw lastError;
}

/** A failed send goes back where it came from, as it was: the files wait in the input again and the text is refilled. */
function restoreFailed(channelId: number, src: UploadSource, e: unknown) {
  const isImage = /\.(png|jpe?g|gif|webp|bmp)$/i.test(src.fileName);
  const previewUrl = src.bytes && isImage ? URL.createObjectURL(new Blob([src.bytes as BlobPart])) : undefined;
  // A file that no longer exists would only fail again, so it is not put back in the input (the text still is).
  const missing = /os error 2\)/.test(String((e as { message?: string })?.message ?? e));
  if (!missing) usePendingFiles.getState().add(channelId, { threadId: src.threadId ?? undefined, fileName: src.fileName, path: src.path, bytes: src.bytes, size: src.bytes?.length ?? 0, previewUrl });
  window.dispatchEvent(new CustomEvent("chat:upload-failed", { detail: { channelId, threadId: src.threadId ?? undefined, message: src.message } }));
  useToast.getState().push("error", `전송하지 못했어요: ${describeSendError(e)}`);
}

async function run(id: string, channelId: number, src: UploadSource, set: (fn: (s: UploadState) => Partial<UploadState>) => void) {
  try {
    const post = await uploadResilient(id, channelId, src);
    record({ id, download: false, fileName: src.fileName, channelId, threadId: src.threadId, size: useUploads.getState().items[id]?.total || src.bytes?.length || 0, ok: true });
    // Inserting the post fires chat:post-created, which dismisses this bar; the socket may already have done so.
    if (post?.post_id) useChat.getState().onPostCreate(channelId, { ...post, channel_id: channelId, ...(src.threadId ? { thread_id: src.threadId } : {}) });
    if (useUploads.getState().items[id]) {
      set((s) => (s.items[id] ? { items: { ...s.items, [id]: { ...s.items[id], status: "done", sent: s.items[id].total } } } : {}));
      setTimeout(() => useUploads.getState().dismiss(id), 800);
    }
  } catch (e) {
    const size = useUploads.getState().items[id]?.total || src.bytes?.length || 0;
    useUploads.getState().dismiss(id);
    record({ id, download: false, fileName: src.fileName, channelId, threadId: src.threadId, size, ok: false, error: describeSendError(e) });
    restoreFailed(channelId, src, e);
  }
}

export const useUploads = create<UploadState>((set) => ({
  items: {},
  history: loadHistory(),
  clearHistory: (id) => set((s) => ({ history: id ? s.history.filter((h) => h.id !== id) : [] })),
  start: async (channelId, src) => {
    await ensureListener();
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const total = src.bytes ? src.bytes.length : 0;
    set((s) => ({ items: { ...s.items, [id]: { id, channelId, threadId: src.threadId, fileName: src.fileName, sent: 0, total, status: "uploading" } } }));
    await run(id, channelId, src, set);
  },
  download: async (post, path) => {
    await ensureListener();
    const id = `dl:${post.post_id}`;
    if (useUploads.getState().items[id]) return; // already being saved
    const isReply = !!post.thread_id && post.thread_id !== post.post_id;
    const name = post.file_props?.name ?? `file-${post.post_id}`;
    const size = post.file_props?.size ?? 0;
    const base = { id, channelId: post.channel_id, threadId: isReply ? post.thread_id : undefined, fileName: name, sent: 0, total: size, download: true as const };
    const waiting = () => Object.values(useUploads.getState().items).filter((i) => i.download && i.status === "uploading").length >= MAX_PARALLEL_DOWNLOADS;
    set((s) => ({ items: { ...s.items, [id]: { ...base, status: waiting() ? "queued" : "uploading" } }, history: s.history.filter((h) => h.id !== id) }));
    while (waiting() && useUploads.getState().items[id]?.status === "queued") await sleep(500);
    set((s) => (s.items[id] ? { items: { ...s.items, [id]: { ...s.items[id], status: "uploading" } } } : {}));
    try {
      await files.download(post.post_id, path);
      set((s) => (s.items[id] ? { items: { ...s.items, [id]: { ...s.items[id], status: "done", sent: s.items[id].total } } } : {}));
      setTimeout(() => useUploads.getState().dismiss(id), 800);
      record({ id, download: true, fileName: name, channelId: post.channel_id, threadId: base.threadId, size, ok: true, path });
      useToast.getState().push("info", `저장했어요: ${path.split(/[\\/]/).pop() ?? name}`);
    } catch (e) {
      useUploads.getState().dismiss(id);
      record({ id, download: true, fileName: name, channelId: post.channel_id, threadId: base.threadId, size, ok: false, error: describeSendError(e), path, post });
      useToast.getState().push("error", `내려받지 못했어요: ${describeSendError(e)}`);
    }
  },
  dismiss: (id) => set((s) => { const items = { ...s.items }; delete items[id]; return { items }; }),
}));

let savedHistory = useUploads.getState().history;
useUploads.subscribe((s) => {
  if (s.history === savedHistory) return;
  savedHistory = s.history;
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(s.history.map(({ post: _post, ...r }) => r))); } catch { /* ignore */ }
});
