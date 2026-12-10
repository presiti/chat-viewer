import { useEffect } from "react";
import { createPortal } from "react-dom";
import clsx from "clsx";
import { Check } from "lucide-react";
import { useChat } from "../store/chat";
import { useUi } from "../store/ui";
import { isMobileOS } from "../lib/platform";
import { openChannelFloating } from "../lib/moveToWindow";

export interface TabBarMenuState { x: number; y: number; /** The tab that was right-clicked, if any. */ tab: number | null }

/**
 * Right-click menu shared by the tab bar and the sidebar: closing tabs, reopening one, sidebar auto-hide and the tab
 * bar switch. Items about tabs appear only while the tab bar is on; the ones about a single tab only on a tab.
 */
export function TabBarMenu({ menu, onClose }: { menu: TabBarMenuState; onClose: () => void }) {
  const tabs = useUi((s) => s.channelTabs);
  const autoHide = useUi((s) => s.sidebarAutoHide);
  const setAutoHide = useUi((s) => s.setSidebarAutoHide);
  const setTabsEnabled = useUi((s) => s.setChannelTabsEnabled);
  const reopen = useUi((s) => s.reopenClosedTab);
  const closeTab = useUi((s) => s.closeTab);
  const closeTabs = useUi((s) => s.closeTabs);
  const canReopen = useUi((s) => s.closedTabs.length > 0);
  const activeId = useChat((s) => s.activeChannelId);

  useEffect(() => {
    document.addEventListener("mousedown", onClose);
    document.addEventListener("keydown", onClose);
    window.addEventListener("blur", onClose);
    return () => { document.removeEventListener("mousedown", onClose); document.removeEventListener("keydown", onClose); window.removeEventListener("blur", onClose); };
  }, [onClose]);

  const show = (id: number) => { useUi.getState().setView("channel"); void useChat.getState().selectChannel(id); };
  const closeOne = (id: number) => {
    const open = tabs.open;
    const i = open.indexOf(id);
    closeTab(id);
    // Closing the shown tab moves to its neighbour, like a browser.
    if (id === activeId) { const next = open[i + 1] ?? open[i - 1]; if (next) show(next); }
  };
  const item = "flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-[var(--hover)] disabled:opacity-40 disabled:hover:bg-transparent";
  const done = (fn: () => void) => () => { onClose(); fn(); };
  const onTab = tabs.enabled && menu.tab != null;
  return createPortal(
    <div className="popover fixed z-50 py-1 w-[220px] text-[13px]" style={{ left: Math.min(menu.x, window.innerWidth - 228), top: Math.min(menu.y, window.innerHeight - 262) }} onMouseDown={(e) => e.stopPropagation()}>
      {onTab && (
        <>
          {!isMobileOS && <button className={item} onClick={done(() => openChannelFloating(menu.tab!))}>새 창에서 열기</button>}
          <button className={item} onClick={done(() => closeOne(menu.tab!))}>탭 닫기</button>
          {tabs.open.length > 1 && <button className={item} onClick={done(() => { closeTabs(menu.tab!); show(menu.tab!); })}>다른 탭 모두 닫기</button>}
          <div className="my-1 h-px bg-[var(--border)]" />
        </>
      )}
      {tabs.enabled && (
        <>
          <button className={item} disabled={!canReopen} onClick={done(() => { const id = reopen(); if (id != null) show(id); })}>닫은 탭 다시 열기</button>
          {tabs.open.length > 0 && <button className={item} onClick={done(() => closeTabs())}>모든 탭 닫기</button>}
          <div className="my-1 h-px bg-[var(--border)]" />
        </>
      )}
      <button className={item} onClick={done(() => setAutoHide(!autoHide))}><Check className={clsx("w-3.5 h-3.5", autoHide ? "opacity-100" : "opacity-0")} />사이드바 자동 숨김</button>
      <button className={item} onClick={done(() => setTabsEnabled(!tabs.enabled))}><Check className={clsx("w-3.5 h-3.5", tabs.enabled ? "opacity-100" : "opacity-0")} />탭 바 표시</button>
    </div>,
    document.body,
  );
}
