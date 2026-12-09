import { emit } from "@tauri-apps/api/event";
import { getCurrentWebviewWindow } from "@tauri-apps/api/webviewWindow";
import type { Post } from "../api/types";

/**
 * All windows share the one socket connection, and the server does not echo a post back to the connection that sent
 * it (the calls carry its `conn_id`). So a post created, edited or deleted in one window reaches the other windows
 * (floating windows, the 새 창 window, the main window) through this app-local event instead.
 */
export const LOCAL_POST = "chat://local-post";

export type LocalPostEvent =
  | { from: string; kind: "create"; channelId: number; post: Post }
  | { from: string; kind: "update"; post: Post }
  | { from: string; kind: "delete"; postId: number };

type Payload = LocalPostEvent extends infer E ? (E extends LocalPostEvent ? Omit<E, "from"> : never) : never;

export function windowLabel(): string {
  try { return getCurrentWebviewWindow().label; } catch { return ""; }
}

export function shareLocalPost(e: Payload): void {
  void emit(LOCAL_POST, { ...e, from: windowLabel() }).catch(() => undefined);
}
