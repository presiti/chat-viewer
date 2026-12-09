import { useMemo, useState } from "react";
import clsx from "clsx";
import { Check, Loader2, Search } from "lucide-react";
import { join, tempDir } from "@tauri-apps/api/path";
import type { Post } from "../../api/types";
import { chat, files } from "../../api/client";
import { channelLabel, useChat } from "../../store/chat";
import { useSession } from "../../store/session";
import { useToast } from "../../store/toast";
import { useUi } from "../../store/ui";
import { localIndex } from "../../store/index";
import { isPopout } from "../../lib/platform";
import { ChannelIcon } from "../ChannelIcon";
import { Dialog, fieldClass, ghostBtn, primaryBtn } from "../Dialog";
import { safeFileName } from "../ImageViewer";

type Mode = "all" | "image";

/**
 * Puts the forwarded copy into the target chat right away. The request carries this app's socket id, so waiting for
 * the socket is not enough, and a chat that was opened earlier keeps showing its cached page.
 */
function showForwarded(channelId: number, sent: Post | undefined) {
  if (!sent?.post_id) return;
  const store = useChat.getState();
  // Defaults first: a bare answer must still count as my own message (no unread mark, right avatar and time).
  const session = useSession.getState();
  const post = { creator_id: session.info?.user_id ?? 0, create_at: session.serverNow(), message: "", comment_count: 0, thread_id: 0, ...(sent as Partial<Post>), channel_id: channelId } as Post;
  store.onPostCreate(channelId, post);
  // The upload answer can be bare (no type or file details): fetch the full post.
  if (post.type === undefined || (post.type === "file" && !post.file_props)) void store.refreshPost(channelId, post.post_id);
  else void localIndex.upsert([post]);
}

/** Opens the chat the message was forwarded to, scrolled to the copy. */
async function goToForwarded(channelId: number, postId: number | undefined) {
  const ui = useUi.getState();
  ui.setView("channel");
  ui.openTab(channelId);
  const store = useChat.getState();
  if (postId) await store.jumpToPost(channelId, postId);
  else await store.selectChannel(channelId);
  await useChat.getState().markViewed(channelId);
}

/** Pick a chat and send this message there: the whole message (text and file), or just the image. */
export function ForwardDialog({ post, onClose }: { post: Post; onClose: () => void }) {
  const channels = useChat((s) => s.channels);
  const users = useChat((s) => s.users);
  const me = useSession((s) => s.info?.user_id);
  const fp = post.file_props;
  const isFile = post.type === "file" && !!fp;
  const isImage = isFile && !!fp.is_image;
  const [mode, setMode] = useState<Mode>("all");
  const [q, setQ] = useState("");
  const [target, setTarget] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);

  const list = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return Object.values(channels)
      .filter((c) => c.is_joined)
      .map((c) => ({ c, label: channelLabel(c, users, me) }))
      .filter((x) => !needle || x.label.toLowerCase().includes(needle))
      .sort((a, b) => b.c.last_post_at - a.c.last_post_at)
      .slice(0, 80);
  }, [channels, users, me, q]);

  const send = async () => {
    if (target == null) return;
    setBusy(true);
    try {
      let sent: Post | undefined;
      if (!isFile) {
        sent = await chat.createPost(target, post.message);
      } else {
        // A file is copied, not referenced: fetch it to a temp file, then upload that to the other chat.
        const tmp = await join(await tempDir(), `fwd-${Date.now()}-${safeFileName(fp.name)}`);
        const path = await files.download(post.post_id, tmp);
        sent = await files.upload({
          channelId: target, path, fileName: fp.name,
          message: mode === "all" && post.message ? post.message : undefined,
          uploadId: `fwd-${post.post_id}-${Date.now()}`,
        });
      }
      showForwarded(target, sent);
      const t = channels[target];
      const to = target, postId = sent?.post_id;
      // No link when the copy went to the chat on screen, or from a pop-out window (it holds one chat only).
      const here = useChat.getState().activeChannelId === to && useUi.getState().view === "channel";
      useToast.getState().push("info", `${t ? channelLabel(t, users, me) : "채널"}에 전달했어요`, isPopout || here ? undefined : { label: "대화방으로 이동", run: () => void goToForwarded(to, postId).catch(() => useToast.getState().push("error", "대화방을 열지 못했어요")) });
      onClose();
    } catch (e) {
      useToast.getState().push("error", `전달하지 못했어요: ${String((e as Error)?.message ?? e)}`);
      setBusy(false);
    }
  };

  const modeBtn = (m: Mode, label: string, sub: string, disabled = false) => (
    <button type="button" disabled={disabled} onClick={() => setMode(m)} className={clsx("flex-1 rounded-md border px-3 py-2 text-left disabled:opacity-40", mode === m ? "border-[var(--accent)] bg-[var(--accent)]/10" : "border-[var(--border)] hover:bg-[var(--hover)]")}>
      <div className="text-[13px] font-medium">{label}</div>
      <div className="text-[11.5px] text-[var(--fg-muted)]">{sub}</div>
    </button>
  );

  return (
    <Dialog title="메시지 전달" onClose={onClose} width={420} footer={<><button className={ghostBtn} onClick={onClose}>취소</button><button className={primaryBtn} disabled={target == null || busy} onClick={() => void send()}>{busy ? <Loader2 className="inline h-3.5 w-3.5 animate-spin" /> : "전달"}</button></>}>
      <div className="space-y-3">
        {isFile && (
          <div className="flex gap-2">
            {modeBtn("all", "메시지 전체", post.message ? "파일과 메시지 글" : "파일")}
            {modeBtn("image", "이미지만", isImage ? "글 없이 이미지만" : "이미지가 아니에요", !isImage)}
          </div>
        )}
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--fg-muted)]" />
          <input autoFocus className={clsx(fieldClass, "pl-8")} placeholder="전달할 채널·사람 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {busy && isFile && <div className="text-[12px] text-[var(--fg-muted)]">파일을 전송 중입니다</div>}
        <div className="max-h-[260px] overflow-y-auto rounded-md border border-[var(--border)]">
          {list.length === 0 && <div className="px-3 py-6 text-center text-[13px] text-[var(--fg-muted)]">찾는 채널이 없어요</div>}
          {list.map(({ c, label }) => (
            <button key={c.channel_id} type="button" onClick={() => setTarget(c.channel_id)} className={clsx("flex w-full items-center gap-2.5 px-3 py-2 text-left text-[13.5px] hover:bg-[var(--hover)]", target === c.channel_id && "bg-[var(--accent)]/10")}>
              <span className="flex w-5 justify-center"><ChannelIcon ch={c} me={me} /></span>
              <span className="min-w-0 flex-1 truncate">{label}</span>
              {target === c.channel_id && <Check className="h-4 w-4 text-[var(--accent)]" />}
            </button>
          ))}
        </div>
      </div>
    </Dialog>
  );
}
