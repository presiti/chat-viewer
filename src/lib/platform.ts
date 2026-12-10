import { useSyncExternalStore } from "react";

/** Width at and below which the app switches to the single-column (list -> chat) layout. Keep in sync with `max-[720px]:` classes. */
export const COMPACT_MAX_WIDTH = 720;
const COMPACT_QUERY = `(max-width: ${COMPACT_MAX_WIDTH}px)`;
const TOUCH_QUERY = "(pointer: coarse)";

/** True inside the Android / iOS WebView (or a phone browser): no window chrome, no desktop-only Tauri calls. */
export const isMobileOS = typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);

const subscribe = (query: string) => (cb: () => void) => {
  const mq = window.matchMedia(query);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
};

/** Narrow window or phone: render the list screen and the chat screen one at a time. */
export function useCompact(): boolean {
  return useSyncExternalStore(subscribe(COMPACT_QUERY), () => window.matchMedia(COMPACT_QUERY).matches, () => false);
}
/** Non-React read of the same flag (store actions, event handlers). */
export const isCompactNow = () => window.matchMedia(COMPACT_QUERY).matches;

/** Sidebar (264) + info panel (380) + a usable conversation (480): below this the panel floats over the chat instead of squeezing it. */
export const PANEL_OVERLAY_MAX_WIDTH = 1124;
const PANEL_OVERLAY_QUERY = `(max-width: ${PANEL_OVERLAY_MAX_WIDTH - 1}px)`;
/** True when the window is too narrow to show the info panel beside the conversation (wide layout only). */
export function usePanelOverlay(): boolean {
  return useSyncExternalStore(subscribe(PANEL_OVERLAY_QUERY), () => window.matchMedia(PANEL_OVERLAY_QUERY).matches, () => false);
}

/** Finger as the primary pointer: Enter inserts a newline, the send button sends, hover-only controls need another path. */
export const isTouchNow = () => window.matchMedia(TOUCH_QUERY).matches;

/** macOS desktop: the Overlay title bar puts the traffic lights over the top-left of the web content. */
export const isMacDesktop = typeof navigator !== "undefined" && /Mac/i.test(navigator.platform) && !isMobileOS;

/** True in a chat window: one chat only, no list or tabs (opened with "새 창에서 열기"). */
export const isFloating: boolean = (() => {
  try { return new URLSearchParams(window.location.search).has("float"); } catch { return false; }
})();
/** Whether this chat window started on top of other windows (`top=0` in its address means it did not). */
export const floatStartsOnTop: boolean = (() => {
  try { return new URLSearchParams(window.location.search).get("top") !== "0"; } catch { return true; }
})();
/** Chat windows listen passively and leave notifications to the main window. */
export const isPopout: boolean = isFloating;
/** The channel this chat window was opened with. */
export const popoutChannelId: number | null = (() => {
  try { return Number(new URLSearchParams(window.location.search).get("float")) || null; } catch { return null; }
})();

/** Chat windows are labelled `chat-float-<channel>` ("chat-*" is the pattern the capability grants API access to). */
export const FLOAT_PREFIX = "chat-float-";
export const MAX_FLOATING = 6;

/**
 * Opens one chat in a small window (on top of other windows unless the 설정 says otherwise) with nothing but that chat. One window per chat (asking again brings
 * it forward), at most MAX_FLOATING at once. Returns false when the limit is reached.
 */
export async function openFloatingWindow(channelId: number, title: string): Promise<boolean> {
  const { WebviewWindow, getAllWebviewWindows } = await import("@tauri-apps/api/webviewWindow");
  const { usePopouts } = await import("../store/popout");
  const { useUi } = await import("../store/ui");
  const onTop = useUi.getState().floatingOnTop;
  const label = `${FLOAT_PREFIX}${channelId}`;
  const existing = await WebviewWindow.getByLabel(label);
  if (existing) { usePopouts.getState().add(channelId); await existing.unminimize().catch(() => undefined); await existing.setFocus().catch(() => undefined); return true; }
  const open = (await getAllWebviewWindows()).filter((w) => w.label.startsWith(FLOAT_PREFIX)).length;
  if (open >= MAX_FLOATING) return false;
  // Cascade from the top-right corner of the screen so new windows do not land exactly on top of each other.
  const width = 380, height = 560, step = 28;
  const x = Math.max(0, window.screen.availWidth - width - 24 - open * step);
  const y = 48 + open * step;
  const win = new WebviewWindow(label, {
    url: `index.html?float=${channelId}${onTop ? "" : "&top=0"}`, title, width, height, x, y, minWidth: 300, minHeight: 320,
    alwaysOnTop: onTop, titleBarStyle: "overlay", hiddenTitle: true,
  });
  usePopouts.getState().add(channelId);
  void win.once("tauri://destroyed", () => usePopouts.getState().remove(channelId));
  void win.once("tauri://error", () => usePopouts.getState().remove(channelId));
  return true;
}

/** Closes a chat's own window (to bring the chat back into the main window). */
export async function closeFloatingWindow(channelId: number): Promise<void> {
  const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
  const { usePopouts } = await import("../store/popout");
  await (await WebviewWindow.getByLabel(`${FLOAT_PREFIX}${channelId}`))?.close().catch(() => undefined);
  usePopouts.getState().remove(channelId);
}

/** The image this window was opened for (`index.html?image=<post>&channel=<channel>`), or null in the main window. */
export const imageWindowTarget: { postId: number; channelId: number } | null = (() => {
  try {
    const q = new URLSearchParams(window.location.search);
    const postId = Number(q.get("image")), channelId = Number(q.get("channel"));
    return postId && channelId ? { postId, channelId } : null;
  } catch { return null; }
})();

/** Opens one image in its own window (several may be open at once); asking again for the same image brings it forward. */
export async function openImageWindow(channelId: number, postId: number, title: string): Promise<void> {
  const { WebviewWindow } = await import("@tauri-apps/api/webviewWindow");
  // "chat-*" is the window pattern the capability grants API access to.
  const label = `chat-image-${postId}`;
  const existing = await WebviewWindow.getByLabel(label);
  if (existing) { await existing.unminimize().catch(() => undefined); await existing.setFocus().catch(() => undefined); return; }
  const width = Math.min(1100, Math.max(480, Math.round(window.screen.availWidth * 0.6)));
  const height = Math.min(820, Math.max(360, Math.round(window.screen.availHeight * 0.7)));
  new WebviewWindow(label, {
    url: `index.html?image=${postId}&channel=${channelId}`, title, width, height, minWidth: 320, minHeight: 240,
    titleBarStyle: "overlay", hiddenTitle: true,
  });
}
