import { channelLabel, useChat } from "../store/chat";
import { useSession } from "../store/session";
import { useToast } from "../store/toast";
import { useUi } from "../store/ui";
import { isCompactNow, MAX_FLOATING, openFloatingWindow } from "./platform";

/** With the tab bar on, a chat sent to its own window leaves the bar and the neighbouring tab takes over, like dragging a browser tab out. */
export function moveTabToWindow(channelId: number, compact: boolean) {
  const ui = useUi.getState();
  const { enabled, open } = ui.channelTabs;
  if (!enabled || !open.includes(channelId)) return;
  const i = open.indexOf(channelId);
  const next = open[i + 1] ?? open[i - 1];
  ui.closeTab(channelId);
  if (next && !compact) void useChat.getState().selectChannel(next);
}

/** After a chat gets its own window (floating), the main window lets go of it: closes its tab and, if it was showing, moves on. */
export function releaseChannelToWindow(channelId: number) {
  const ui = useUi.getState();
  const compact = isCompactNow();
  if (useChat.getState().activeChannelId === channelId) {
    ui.setRightPanel("none");
    if (compact) ui.setMobileScreen("list");
    useChat.setState({ activeChannelId: null });
  }
  moveTabToWindow(channelId, compact);
}

/** "플로팅 창으로 열기": opens the chat in its own always-on-top window, then the main window lets go of it. Shared by the sidebar and tab bar menus. */
export function openChannelFloating(channelId: number) {
  const chat = useChat.getState();
  const ch = chat.channels[channelId];
  const title = ch ? channelLabel(ch, chat.users, useSession.getState().info?.user_id) : "Chat Viewer";
  void openFloatingWindow(channelId, title).then((ok) => {
    if (ok) releaseChannelToWindow(channelId);
    else useToast.getState().push("info", `플로팅 창은 최대 ${MAX_FLOATING}개까지 열 수 있습니다. 하나를 닫고 다시 시도하세요.`);
  });
}
